import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { and, asc, desc, eq, ilike, lt, or, SQL, sql } from 'drizzle-orm';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Perfis, UsuarioAtual } from '../common/decorators';
import { UsuarioAutenticado } from '../common/tipos';
import { Db, ehViolacaoUnica, InjectDb } from '../db/db.module';
import { ativoHistorico, ativos, chamados, estoqueMovimentacoes, interacoes, itensEstoque, usuarios } from '../db/schema';
import { NotificacoesService } from '../notificacoes/notificacoes.module';

// ---------- DTOs ----------

const Limpavel = () => ValidateIf((_, v) => v !== null && v !== undefined);

class ItemDto {
  @IsString() @MinLength(2) @MaxLength(120) nome: string;
  @IsOptional() @Limpavel() @IsString() @MaxLength(60) categoria?: string | null;
  @IsOptional() @IsString() @MaxLength(10) unidade?: string;
  @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000) estoqueMinimo: number;
  @IsOptional() @Limpavel() @IsString() @MaxLength(120) localizacao?: string | null;
  /** Só na criação: saldo inicial (vira uma entrada no histórico). */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000) quantidadeInicial?: number;
  @IsOptional() @IsBoolean() ativo?: boolean;
}

class MovimentarDto {
  @IsIn(['ENTRADA', 'SAIDA', 'AJUSTE']) tipo: 'ENTRADA' | 'SAIDA' | 'AJUSTE';
  /** Entrada/saída: quantas unidades. Ajuste: o saldo contado no inventário. */
  @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000) quantidade: number;
  @IsOptional() @IsString() @MaxLength(500) motivo?: string;
  @IsOptional() @IsUUID() chamadoId?: string;
  @IsOptional() @IsUUID() ativoId?: string;
  /** Quem levou o material (se não for quem está registrando). */
  @IsOptional() @IsUUID() retiradoPorId?: string;
  @IsOptional() @Limpavel() @Matches(/^\d{1,10}(\.\d{1,2})?$/, { message: 'Custo inválido (use 12.50)' }) custoUnitario?: string | null;
  @IsOptional() @IsString() @MaxLength(120) fornecedor?: string;
  @IsOptional() @IsString() @MaxLength(60) notaFiscal?: string;
}

// ---------- Serviço ----------

@Injectable()
export class EstoqueService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly notificacoes: NotificacoesService,
    private readonly auditoria: AuditoriaService,
  ) {}

  listar(f: { busca?: string; categoria?: string; abaixoMinimo?: boolean; inativos?: boolean }) {
    const c: (SQL | undefined)[] = [];
    if (!f.inativos) c.push(eq(itensEstoque.ativo, true));
    if (f.categoria) c.push(eq(itensEstoque.categoria, f.categoria));
    if (f.abaixoMinimo) c.push(lt(itensEstoque.quantidade, itensEstoque.estoqueMinimo));
    if (f.busca?.trim()) {
      const t = `%${f.busca.trim()}%`;
      c.push(or(ilike(itensEstoque.nome, t), ilike(itensEstoque.categoria, t), ilike(itensEstoque.localizacao, t)));
    }
    return this.db.query.itensEstoque.findMany({
      where: and(...c),
      // quem está abaixo do mínimo aparece primeiro
      orderBy: [desc(sql`${itensEstoque.quantidade} < ${itensEstoque.estoqueMinimo}`), asc(itensEstoque.nome)],
    });
  }

  async categorias() {
    const r = await this.db.selectDistinct({ c: itensEstoque.categoria }).from(itensEstoque).orderBy(asc(itensEstoque.categoria));
    return r.map((x) => x.c).filter(Boolean);
  }

  async resumo() {
    const [r] = await this.db
      .select({
        itens: sql<number>`count(*) filter (where ${itensEstoque.ativo})`.mapWith(Number),
        abaixoMinimo: sql<number>`count(*) filter (where ${itensEstoque.ativo} and ${itensEstoque.quantidade} < ${itensEstoque.estoqueMinimo})`.mapWith(Number),
        zerados: sql<number>`count(*) filter (where ${itensEstoque.ativo} and ${itensEstoque.quantidade} = 0)`.mapWith(Number),
      })
      .from(itensEstoque);
    return r;
  }

  async detalhar(id: string) {
    const item = await this.db.query.itensEstoque.findFirst({
      where: eq(itensEstoque.id, id),
      with: {
        movimentacoes: {
          orderBy: desc(estoqueMovimentacoes.criadoEm),
          limit: 200,
          with: {
            usuario: { columns: { id: true, nome: true } },
            retiradoPor: { columns: { id: true, nome: true } },
            chamado: { columns: { id: true, numero: true, titulo: true } },
            ativo: { columns: { id: true, codigo: true, tipo: true } },
          },
        },
      },
    });
    if (!item) throw new NotFoundException('Item não encontrado');
    return item;
  }

  async criar(dto: ItemDto, u: UsuarioAutenticado) {
    try {
      const item = await this.db.transaction(async (tx) => {
        const inicial = dto.quantidadeInicial ?? 0;
        const [novo] = await tx
          .insert(itensEstoque)
          .values({
            nome: dto.nome.trim(),
            categoria: dto.categoria?.trim() || null,
            unidade: dto.unidade?.trim() || 'un',
            estoqueMinimo: dto.estoqueMinimo,
            localizacao: dto.localizacao?.trim() || null,
            quantidade: inicial,
          })
          .returning();
        if (inicial > 0) {
          await tx.insert(estoqueMovimentacoes).values({
            itemId: novo.id,
            tipo: 'ENTRADA',
            quantidade: inicial,
            saldoApos: inicial,
            motivo: 'Saldo inicial',
            usuarioId: u.id,
          });
        }
        return novo;
      });
      await this.auditoria.registrar({ usuarioId: u.id, acao: 'CRIAR', entidade: 'ItemEstoque', entidadeId: item.id, descricao: `Cadastrou "${item.nome}" no estoque` });
      return this.detalhar(item.id);
    } catch (e) {
      if (ehViolacaoUnica(e)) throw new ConflictException('Já existe um item com esse nome');
      throw e;
    }
  }

  async atualizar(id: string, dto: ItemDto, u: UsuarioAutenticado) {
    try {
      const [item] = await this.db
        .update(itensEstoque)
        .set({
          nome: dto.nome.trim(),
          categoria: dto.categoria?.trim() || null,
          unidade: dto.unidade?.trim() || undefined,
          estoqueMinimo: dto.estoqueMinimo,
          localizacao: dto.localizacao?.trim() || null,
          ativo: dto.ativo,
        })
        .where(eq(itensEstoque.id, id))
        .returning();
      if (!item) throw new NotFoundException('Item não encontrado');
      await this.auditoria.registrar({ usuarioId: u.id, acao: 'ATUALIZAR', entidade: 'ItemEstoque', entidadeId: id, descricao: `Atualizou "${item.nome}" no estoque` });
      return this.detalhar(id);
    } catch (e) {
      if (ehViolacaoUnica(e)) throw new ConflictException('Já existe um item com esse nome');
      throw e;
    }
  }

  /**
   * Entrada, saída ou ajuste de inventário.
   * A saída usa "UPDATE ... WHERE quantidade >= n": duas retiradas ao mesmo tempo
   * nunca deixam o saldo negativo.
   */
  async movimentar(itemId: string, dto: MovimentarDto, u: UsuarioAutenticado) {
    if (dto.tipo === 'AJUSTE' && u.perfil !== 'ADMIN' && u.perfil !== 'GESTOR_TI') {
      throw new ForbiddenException('Ajuste de inventário é feito por administradores ou gestores de TI');
    }
    if (dto.tipo === 'AJUSTE' && !dto.motivo?.trim()) throw new BadRequestException('Informe o motivo do ajuste');
    if (dto.tipo !== 'AJUSTE' && dto.quantidade < 1) throw new BadRequestException('A quantidade precisa ser pelo menos 1');

    const item = await this.db.query.itensEstoque.findFirst({ where: eq(itensEstoque.id, itemId) });
    if (!item) throw new NotFoundException('Item não encontrado');
    if (!item.ativo) throw new BadRequestException('Este item está desativado');

    const chamado = dto.chamadoId ? await this.db.query.chamados.findFirst({ where: eq(chamados.id, dto.chamadoId) }) : null;
    if (dto.chamadoId && !chamado) throw new NotFoundException('Chamado não encontrado');
    if (chamado && (chamado.status === 'FECHADO' || chamado.status === 'CANCELADO')) {
      throw new BadRequestException('Este chamado já foi encerrado');
    }
    const ativoId = dto.ativoId ?? chamado?.ativoId ?? null;
    const ativo = ativoId ? await this.db.query.ativos.findFirst({ where: eq(ativos.id, ativoId) }) : null;
    if (ativoId && !ativo) throw new NotFoundException('Equipamento não encontrado');
    if (dto.retiradoPorId) {
      const r = await this.db.query.usuarios.findFirst({ where: eq(usuarios.id, dto.retiradoPorId) });
      if (!r?.ativo) throw new BadRequestException('Pessoa que retirou não encontrada');
    }

    const resultado = await this.db.transaction(async (tx) => {
      let atualizado: typeof itensEstoque.$inferSelect | undefined;
      let variacao: number;
      if (dto.tipo === 'ENTRADA') {
        [atualizado] = await tx
          .update(itensEstoque)
          .set({ quantidade: sql`${itensEstoque.quantidade} + ${dto.quantidade}` })
          .where(eq(itensEstoque.id, itemId))
          .returning();
        variacao = dto.quantidade;
      } else if (dto.tipo === 'SAIDA') {
        [atualizado] = await tx
          .update(itensEstoque)
          .set({ quantidade: sql`${itensEstoque.quantidade} - ${dto.quantidade}` })
          .where(and(eq(itensEstoque.id, itemId), sql`${itensEstoque.quantidade} >= ${dto.quantidade}`))
          .returning();
        if (!atualizado) {
          const atual = await tx.query.itensEstoque.findFirst({ where: eq(itensEstoque.id, itemId) });
          throw new BadRequestException(`Saldo insuficiente: há ${atual?.quantidade ?? 0} ${item.unidade} de "${item.nome}"`);
        }
        variacao = -dto.quantidade;
      } else {
        const [antes] = await tx.select().from(itensEstoque).where(eq(itensEstoque.id, itemId)).for('update');
        [atualizado] = await tx.update(itensEstoque).set({ quantidade: dto.quantidade }).where(eq(itensEstoque.id, itemId)).returning();
        variacao = dto.quantidade - antes.quantidade;
      }

      const [mov] = await tx
        .insert(estoqueMovimentacoes)
        .values({
          itemId,
          tipo: dto.tipo,
          quantidade: variacao,
          saldoApos: atualizado.quantidade,
          motivo: dto.motivo?.trim() || null,
          chamadoId: dto.chamadoId ?? null,
          ativoId,
          retiradoPorId: dto.retiradoPorId ?? null,
          usuarioId: u.id,
          custoUnitario: dto.custoUnitario ?? null,
          fornecedor: dto.fornecedor?.trim() || null,
          notaFiscal: dto.notaFiscal?.trim() || null,
        })
        .returning();

      // Integração: o chamado e o equipamento registram a peça usada
      if (dto.tipo === 'SAIDA') {
        const peca = `${dto.quantidade} ${item.unidade} de "${item.nome}"`;
        if (chamado) {
          await tx.insert(interacoes).values({
            chamadoId: chamado.id,
            autorId: u.id,
            tipo: 'SISTEMA',
            texto: `${u.nome} usou ${peca} do estoque`,
            dados: { movimentacaoId: mov.id },
          });
        }
        if (ativo) {
          await tx.insert(ativoHistorico).values({
            ativoId: ativo.id,
            tipo: 'MANUTENCAO',
            texto: `Peça do estoque: ${peca}${chamado ? ` (chamado #${chamado.numero})` : ''}`,
            autorId: u.id,
            chamadoId: chamado?.id ?? null,
            dados: { movimentacaoId: mov.id },
          });
        }
      }
      return { atualizado, mov, saldoAntes: atualizado.quantidade - variacao };
    });

    // Avisa só quando cruza o mínimo (não a cada retirada)
    const { atualizado, saldoAntes } = resultado;
    if (atualizado.quantidade < atualizado.estoqueMinimo && saldoAntes >= atualizado.estoqueMinimo) {
      const gestores = await this.db
        .select({ id: usuarios.id })
        .from(usuarios)
        .where(and(or(eq(usuarios.perfil, 'GESTOR_TI'), eq(usuarios.perfil, 'ADMIN')), eq(usuarios.ativo, true)));
      await this.notificacoes.notificar(gestores.map((g) => g.id), {
        titulo: `Estoque baixo: ${atualizado.nome}`,
        texto: `Restam ${atualizado.quantidade} ${atualizado.unidade} (mínimo ${atualizado.estoqueMinimo}).`,
        link: `/estoque/${atualizado.id}`,
      });
    }

    const verbo = { ENTRADA: 'Entrada de', SAIDA: 'Saída de', AJUSTE: 'Ajuste de inventário em' }[dto.tipo];
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: `ESTOQUE_${dto.tipo}`,
      entidade: 'ItemEstoque',
      entidadeId: itemId,
      descricao: `${verbo} ${dto.tipo === 'AJUSTE' ? `"${item.nome}" (${saldoAntes} → ${atualizado.quantidade})` : `${dto.quantidade} ${item.unidade} de "${item.nome}"`}${chamado ? ` no chamado #${chamado.numero}` : ''}`,
    });
    return this.detalhar(itemId);
  }

  /** Peças usadas num chamado (aparece no detalhe do chamado). */
  pecasDoChamado(chamadoId: string) {
    return this.db.query.estoqueMovimentacoes.findMany({
      where: and(eq(estoqueMovimentacoes.chamadoId, chamadoId), eq(estoqueMovimentacoes.tipo, 'SAIDA')),
      orderBy: asc(estoqueMovimentacoes.criadoEm),
      with: { item: { columns: { id: true, nome: true, unidade: true } }, usuario: { columns: { nome: true } } },
    });
  }
}

// ---------- Rotas (equipe de TI) ----------

const TI = ['ADMIN', 'GESTOR_TI', 'TECNICO'] as const;

@Controller('estoque')
@Perfis(...TI)
export class EstoqueController {
  constructor(private readonly estoque: EstoqueService) {}

  @Get()
  listar(
    @Query('busca') busca?: string,
    @Query('categoria') categoria?: string,
    @Query('abaixoMinimo') abaixoMinimo?: string,
    @Query('inativos') inativos?: string,
  ) {
    return this.estoque.listar({ busca, categoria: categoria || undefined, abaixoMinimo: abaixoMinimo === 'true', inativos: inativos === 'true' });
  }

  @Get('categorias')
  categorias() {
    return this.estoque.categorias();
  }

  @Get('resumo')
  resumo() {
    return this.estoque.resumo();
  }

  @Get('chamado/:chamadoId')
  pecasDoChamado(@Param('chamadoId', ParseUUIDPipe) chamadoId: string) {
    return this.estoque.pecasDoChamado(chamadoId);
  }

  @Get(':id')
  detalhar(@Param('id', ParseUUIDPipe) id: string) {
    return this.estoque.detalhar(id);
  }

  @Post()
  criar(@Body() dto: ItemDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.estoque.criar(dto, u);
  }

  @Patch(':id')
  atualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ItemDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.estoque.atualizar(id, dto, u);
  }

  @Post(':id/movimentar')
  movimentar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MovimentarDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.estoque.movimentar(id, dto, u);
  }
}

@Module({
  controllers: [EstoqueController],
  providers: [EstoqueService],
})
export class EstoqueModule {}

