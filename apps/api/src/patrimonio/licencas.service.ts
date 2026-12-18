import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, count, desc, eq, sql } from 'drizzle-orm';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { cifrar, decifrar } from '../common/cripto';
import { UsuarioAutenticado } from '../common/tipos';
import { Db, ehViolacaoUnica, InjectDb } from '../db/db.module';
import { licencaAtivos, licencas } from '../db/schema';
import { codigoAtivo, PatrimonioService } from './patrimonio.service';
import { LicencaDto } from './patrimonio.dto';

@Injectable()
export class LicencasService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly patrimonio: PatrimonioService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async listar(u: UsuarioAutenticado) {
    this.patrimonio.exigirTi(u);
    const lista = await this.db
      .select({
        id: licencas.id,
        nome: licencas.nome,
        fabricante: licencas.fabricante,
        tipo: licencas.tipo,
        quantidade: licencas.quantidade,
        validade: licencas.validade,
        fornecedor: licencas.fornecedor,
        custo: licencas.custo,
        observacoes: licencas.observacoes,
        ativo: licencas.ativo,
        temChave: sql<boolean>`${licencas.chaveCifrada} is not null`,
        emUso: sql<number>`(select count(*) from ${licencaAtivos} where ${licencaAtivos.licencaId} = ${licencas.id})`.mapWith(Number),
      })
      .from(licencas)
      .orderBy(desc(licencas.ativo), asc(licencas.validade), asc(licencas.nome));
    return lista;
  }

  async detalhar(id: string, u: UsuarioAutenticado) {
    this.patrimonio.exigirTi(u);
    const l = await this.db.query.licencas.findFirst({
      where: eq(licencas.id, id),
      columns: { chaveCifrada: false },
      with: {
        ativos: {
          with: { ativo: { columns: { id: true, codigo: true, tipo: true, marca: true, modelo: true, hostname: true } } },
          orderBy: desc(licencaAtivos.criadoEm),
        },
      },
    });
    if (!l) throw new NotFoundException('Licença não encontrada');
    return l;
  }

  async salvar(id: string | null, dto: LicencaDto, u: UsuarioAutenticado) {
    this.exigirGestao(u);
    const valores = {
      nome: dto.nome.trim(),
      fabricante: dto.fabricante?.trim() || null,
      tipo: dto.tipo,
      quantidade: dto.quantidade,
      validade: dto.validade ?? null,
      fornecedor: dto.fornecedor?.trim() || null,
      custo: dto.custo ?? null,
      observacoes: dto.observacoes?.trim() || null,
      ...(dto.ativo !== undefined && { ativo: dto.ativo }),
      ...(dto.chave !== undefined && { chaveCifrada: dto.chave.trim() ? cifrar(dto.chave.trim()) : null }),
    };
    if (id) {
      const [{ emUso }] = await this.db.select({ emUso: count() }).from(licencaAtivos).where(eq(licencaAtivos.licencaId, id));
      if (dto.quantidade < emUso) throw new BadRequestException(`Já existem ${emUso} instalações; a quantidade não pode ser menor`);
    }
    const [l] = id
      ? await this.db.update(licencas).set(valores).where(eq(licencas.id, id)).returning({ id: licencas.id, nome: licencas.nome })
      : await this.db.insert(licencas).values(valores).returning({ id: licencas.id, nome: licencas.nome });
    if (!l) throw new NotFoundException('Licença não encontrada');
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: id ? 'ATUALIZAR' : 'CRIAR',
      entidade: 'Licenca',
      entidadeId: l.id,
      descricao: `${id ? 'Atualizou' : 'Cadastrou'} a licença "${l.nome}"${dto.chave !== undefined ? ' (chave alterada)' : ''}`,
    });
    return this.detalhar(l.id, u);
  }

  /** Mostra a chave. Fica registrado na auditoria quem viu. */
  async revelarChave(id: string, u: UsuarioAutenticado) {
    this.exigirGestao(u);
    const l = await this.db.query.licencas.findFirst({ where: eq(licencas.id, id) });
    if (!l) throw new NotFoundException('Licença não encontrada');
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: 'VER_CHAVE',
      entidade: 'Licenca',
      entidadeId: id,
      descricao: `Visualizou a chave da licença "${l.nome}"`,
    });
    return { chave: decifrar(l.chaveCifrada) };
  }

  async vincular(id: string, ativoId: string, u: UsuarioAutenticado) {
    this.patrimonio.exigirTi(u);
    const l = await this.db.query.licencas.findFirst({ where: eq(licencas.id, id) });
    if (!l) throw new NotFoundException('Licença não encontrada');
    const ativo = await this.patrimonio.buscar(ativoId);
    try {
      await this.db.transaction(async (tx) => {
        // trava a licença para duas pessoas não usarem a última vaga ao mesmo tempo
        await tx.select({ id: licencas.id }).from(licencas).where(eq(licencas.id, id)).for('update');
        const [{ emUso }] = await tx.select({ emUso: count() }).from(licencaAtivos).where(eq(licencaAtivos.licencaId, id));
        if (emUso >= l.quantidade) throw new BadRequestException(`Todas as ${l.quantidade} licenças de "${l.nome}" já estão em uso`);
        await tx.insert(licencaAtivos).values({ licencaId: id, ativoId });
        await this.patrimonio.historico(tx, ativoId, 'LICENCA', `Licença instalada: ${l.nome}`, u.id);
      });
    } catch (e) {
      if (ehViolacaoUnica(e)) throw new BadRequestException(`${codigoAtivo(ativo.codigo)} já tem essa licença`);
      throw e;
    }
    return this.detalhar(id, u);
  }

  async desvincular(id: string, ativoId: string, u: UsuarioAutenticado) {
    this.patrimonio.exigirTi(u);
    const l = await this.db.query.licencas.findFirst({ where: eq(licencas.id, id) });
    const [removido] = await this.db
      .delete(licencaAtivos)
      .where(and(eq(licencaAtivos.licencaId, id), eq(licencaAtivos.ativoId, ativoId)))
      .returning();
    if (removido && l) await this.patrimonio.historico(this.db, ativoId, 'LICENCA', `Licença removida: ${l.nome}`, u.id);
    return this.detalhar(id, u);
  }

  private exigirGestao(u: UsuarioAutenticado) {
    if (u.perfil !== 'ADMIN' && u.perfil !== 'GESTOR_TI') throw new ForbiddenException('Ação de administradores e gestores de TI');
  }
}

