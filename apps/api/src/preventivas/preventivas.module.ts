import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { and, asc, desc, eq, gte, inArray, isNotNull, lte, ne, notInArray, sql } from 'drizzle-orm';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { ChamadosModule } from '../chamados/chamados.module';
import { ChamadosService } from '../chamados/chamados.service';
import { ClientesModule } from '../clientes/clientes.module';
import { codigoAtivo } from '../patrimonio/patrimonio.service';
import { dataBr, Frequencia, hoje, somarDias, somarPeriodo } from '../common/datas';
import { Perfis, UsuarioAtual } from '../common/decorators';
import { ehEquipeTi, PERFIS_EQUIPE_TI, UsuarioAutenticado } from '../common/tipos';
import { ambienteAtual } from '../db/contexto';
import { Db, InjectDb } from '../db/db.module';
import {
  ativos,
  categorias,
  chamados,
  clientes,
  criticidade,
  frequenciaPreventiva,
  planosPreventiva,
  usuarios,
} from '../db/schema';

type Plano = typeof planosPreventiva.$inferSelect;
const STATUS_ABERTOS = ['ABERTO', 'EM_ATENDIMENTO', 'AGUARDANDO_SOLICITANTE'] as const;
const GESTAO = ['ADMIN', 'GESTOR_TI'] as const;

export class PlanoDto {
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  titulo: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  instrucoes?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  checklist?: string[];

  @IsEnum(frequenciaPreventiva.enumValues)
  frequencia: Frequencia;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  intervalo: number;

  @IsDateString({ strict: true })
  proximaEm: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(90)
  antecedenciaDias?: number;

  @IsOptional()
  @IsUUID()
  ativoId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  tipoAtivo?: string | null;

  @IsOptional()
  @IsUUID()
  clienteId?: string | null;

  @IsOptional()
  @IsUUID()
  categoriaId?: string | null;

  @IsOptional()
  @IsEnum(criticidade.enumValues)
  criticidade?: (typeof criticidade.enumValues)[number];

  @IsOptional()
  @IsUUID()
  tecnicoId?: string | null;

  @IsOptional()
  @IsBoolean()
  ativo?: boolean;
}

/** Tudo opcional na edição */
export class AtualizarPlanoDto implements Partial<PlanoDto> {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(120) titulo?: string;
  @IsOptional() @IsString() @MaxLength(5000) instrucoes?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) @MaxLength(200, { each: true }) checklist?: string[];
  @IsOptional() @IsEnum(frequenciaPreventiva.enumValues) frequencia?: Frequencia;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) intervalo?: number;
  @IsOptional() @IsDateString({ strict: true }) proximaEm?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(90) antecedenciaDias?: number;
  @IsOptional() @IsUUID() ativoId?: string | null;
  @IsOptional() @IsString() @MaxLength(60) tipoAtivo?: string | null;
  @IsOptional() @IsUUID() clienteId?: string | null;
  @IsOptional() @IsUUID() categoriaId?: string | null;
  @IsOptional() @IsEnum(criticidade.enumValues) criticidade?: (typeof criticidade.enumValues)[number];
  @IsOptional() @IsUUID() tecnicoId?: string | null;
  @IsOptional() @IsBoolean() ativo?: boolean;
}

/**
 * Manutenção preventiva: planos recorrentes que viram chamados sozinhos.
 * Um chamado por equipamento (o histórico de cada um registra a manutenção);
 * se já há um chamado em aberto do mesmo plano para o equipamento, não abre outro.
 */
@Injectable()
export class PreventivasService {
  private readonly log = new Logger('Preventivas');

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly chamados: ChamadosService,
    private readonly auditoria: AuditoriaService,
  ) {}

  // ---------------- consulta ----------------

  async listar() {
    const planos = await this.db.query.planosPreventiva.findMany({
      orderBy: [desc(planosPreventiva.ativo), asc(planosPreventiva.proximaEm)],
      with: {
        equipamento: { columns: { id: true, codigo: true, tipo: true, marca: true, modelo: true } },
        cliente: { columns: { id: true, nome: true } },
        tecnico: { columns: { id: true, nome: true } },
      },
    });
    const ids = planos.map((p) => p.id);
    // Situação dos chamados gerados: em aberto e atrasados (passaram do prazo de solução)
    const situacao = ids.length
      ? await this.db
          .select({
            planoId: chamados.preventivaId,
            abertos: sql<number>`count(*) filter (where ${chamados.status} in ('ABERTO','EM_ATENDIMENTO','AGUARDANDO_SOLICITANTE'))::int`,
            atrasados: sql<number>`count(*) filter (where ${chamados.status} in ('ABERTO','EM_ATENDIMENTO','AGUARDANDO_SOLICITANTE') and ${chamados.prazoSolucao} < now())::int`,
            concluidos: sql<number>`count(*) filter (where ${chamados.status} in ('RESOLVIDO','FECHADO'))::int`,
            ultimo: sql<string | null>`max(${chamados.criadoEm})`,
          })
          .from(chamados)
          .where(inArray(chamados.preventivaId, ids))
          .groupBy(chamados.preventivaId)
      : [];
    const porPlano = new Map(situacao.map((s) => [s.planoId, s]));
    const alvos = await this.contarAlvos(planos);
    return planos.map((p) => ({
      ...p,
      equipamentos: alvos.get(p.id) ?? 0,
      abertos: porPlano.get(p.id)?.abertos ?? 0,
      atrasados: porPlano.get(p.id)?.atrasados ?? 0,
      concluidos: porPlano.get(p.id)?.concluidos ?? 0,
      ultimoChamadoEm: porPlano.get(p.id)?.ultimo ?? null,
    }));
  }

  private async contarAlvos(planos: Plano[]) {
    const mapa = new Map<string, number>();
    for (const p of planos) {
      if (p.ativoId) mapa.set(p.id, 1);
      else if (p.tipoAtivo) mapa.set(p.id, (await this.alvos(p)).length);
    }
    return mapa;
  }

  async detalhe(id: string) {
    const p = await this.db.query.planosPreventiva.findFirst({
      where: eq(planosPreventiva.id, id),
      with: {
        equipamento: { columns: { id: true, codigo: true, tipo: true, marca: true, modelo: true } },
        cliente: { columns: { id: true, nome: true } },
        categoria: { columns: { id: true, nome: true } },
        tecnico: { columns: { id: true, nome: true } },
      },
    });
    if (!p) throw new NotFoundException('Plano não encontrado');
    const historico = await this.db
      .select({
        id: chamados.id,
        numero: chamados.numero,
        titulo: chamados.titulo,
        status: chamados.status,
        criadoEm: chamados.criadoEm,
        resolvidoEm: chamados.resolvidoEm,
        prazoSolucao: chamados.prazoSolucao,
        checklist: chamados.checklist,
        ativoCodigo: ativos.codigo,
        tecnico: usuarios.nome,
      })
      .from(chamados)
      .leftJoin(ativos, eq(ativos.id, chamados.ativoId))
      .leftJoin(usuarios, eq(usuarios.id, chamados.tecnicoId))
      .where(eq(chamados.preventivaId, id))
      .orderBy(desc(chamados.criadoEm))
      .limit(100);
    return {
      ...p,
      alvos: (await this.alvos(p)).map((a) => ({ id: a.id, codigo: a.codigo, tipo: a.tipo, modelo: a.modelo })),
      proximas: this.ocorrencias(p, p.proximaEm, somarDias(p.proximaEm, 400)).slice(0, 6),
      historico,
    };
  }

  /** Datas do plano dentro do intervalo (para o calendário). */
  private ocorrencias(p: Plano, de: string, ate: string) {
    const datas: string[] = [];
    let d = p.proximaEm;
    for (let i = 0; i < 500 && d <= ate; i++) {
      if (d >= de) datas.push(d);
      d = somarPeriodo(d, p.frequencia, p.intervalo);
    }
    return datas;
  }

  /** Calendário: o que está programado e o que já foi gerado no período. */
  async agenda(de: string, ate: string) {
    if (de > ate) throw new BadRequestException('Período inválido');
    if (Date.parse(ate) - Date.parse(de) > 400 * 86_400_000) throw new BadRequestException('Período longo demais');
    const planos = await this.db.query.planosPreventiva.findMany({
      where: eq(planosPreventiva.ativo, true),
      with: { equipamento: { columns: { codigo: true, tipo: true } } },
    });
    const previstas = planos.flatMap((p) =>
      this.ocorrencias(p, de, ate).map((data) => ({
        planoId: p.id,
        titulo: p.titulo,
        data,
        alvo: p.equipamento ? `${p.equipamento.tipo} ${codigoAtivo(p.equipamento.codigo)}` : p.tipoAtivo ? `Todos: ${p.tipoAtivo}` : null,
      })),
    );
    const geradas = await this.db
      .select({
        id: chamados.id,
        numero: chamados.numero,
        titulo: chamados.titulo,
        status: chamados.status,
        planoId: chamados.preventivaId,
        data: sql<string>`to_char(${chamados.criadoEm} at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')`,
        atrasado: sql<boolean>`${chamados.status} in ('ABERTO','EM_ATENDIMENTO','AGUARDANDO_SOLICITANTE') and ${chamados.prazoSolucao} < now()`,
      })
      .from(chamados)
      .where(
        and(
          isNotNull(chamados.preventivaId),
          gte(chamados.criadoEm, new Date(`${de}T00:00:00-03:00`)),
          lte(chamados.criadoEm, new Date(`${ate}T23:59:59-03:00`)),
        ),
      )
      .orderBy(asc(chamados.criadoEm));
    return { previstas, geradas };
  }

  // ---------------- cadastro ----------------

  private async validar(dto: Partial<PlanoDto>, atual?: Plano) {
    const ativoId = dto.ativoId !== undefined ? dto.ativoId : atual?.ativoId;
    const tipoAtivo = dto.tipoAtivo !== undefined ? dto.tipoAtivo?.trim() || null : atual?.tipoAtivo;
    if (ativoId && tipoAtivo) throw new BadRequestException('Escolha um equipamento OU um tipo de equipamento, não os dois');
    if (ativoId) {
      const a = await this.db.query.ativos.findFirst({ where: eq(ativos.id, ativoId) });
      if (!a || a.status === 'DESCARTADO') throw new BadRequestException('Equipamento inválido');
    }
    if (dto.clienteId && !(await this.db.query.clientes.findFirst({ where: eq(clientes.id, dto.clienteId) }))) {
      throw new BadRequestException('Cliente inválido');
    }
    if (dto.categoriaId && !(await this.db.query.categorias.findFirst({ where: eq(categorias.id, dto.categoriaId) }))) {
      throw new BadRequestException('Categoria inválida');
    }
    if (dto.tecnicoId) {
      const t = await this.db.query.usuarios.findFirst({ where: eq(usuarios.id, dto.tecnicoId) });
      if (!t?.ativo || !ehEquipeTi(t.perfil)) throw new BadRequestException('O responsável precisa ser da equipe de TI');
    }
    return { ativoId: ativoId ?? null, tipoAtivo: tipoAtivo ?? null };
  }

  private limparChecklist(itens?: string[]) {
    return itens?.map((i) => i.trim()).filter(Boolean);
  }

  async criar(dto: PlanoDto, u: UsuarioAutenticado) {
    const alvo = await this.validar(dto);
    const [p] = await this.db
      .insert(planosPreventiva)
      .values({
        titulo: dto.titulo.trim(),
        instrucoes: dto.instrucoes?.trim() || null,
        checklist: this.limparChecklist(dto.checklist) ?? [],
        frequencia: dto.frequencia,
        intervalo: dto.intervalo,
        proximaEm: dto.proximaEm,
        antecedenciaDias: dto.antecedenciaDias ?? 0,
        ...alvo,
        clienteId: dto.clienteId ?? null,
        categoriaId: dto.categoriaId ?? null,
        criticidade: dto.criticidade ?? 'BAIXA',
        tecnicoId: dto.tecnicoId ?? null,
        criadoPorId: u.id,
      })
      .returning();
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: 'CRIAR',
      entidade: 'Preventiva',
      entidadeId: p.id,
      descricao: `Criou o plano de preventiva "${p.titulo}" (a cada ${p.intervalo} ${p.frequencia.toLowerCase()})`,
    });
    return this.detalhe(p.id);
  }

  async atualizar(id: string, dto: Partial<PlanoDto>, u: UsuarioAutenticado) {
    const atual = await this.db.query.planosPreventiva.findFirst({ where: eq(planosPreventiva.id, id) });
    if (!atual) throw new NotFoundException('Plano não encontrado');
    const alvo = await this.validar(dto, atual);
    await this.db
      .update(planosPreventiva)
      .set({
        titulo: dto.titulo?.trim(),
        instrucoes: dto.instrucoes === undefined ? undefined : dto.instrucoes?.trim() || null,
        checklist: this.limparChecklist(dto.checklist),
        frequencia: dto.frequencia,
        intervalo: dto.intervalo,
        proximaEm: dto.proximaEm,
        antecedenciaDias: dto.antecedenciaDias,
        ...alvo,
        clienteId: dto.clienteId,
        categoriaId: dto.categoriaId,
        criticidade: dto.criticidade,
        tecnicoId: dto.tecnicoId,
        ativo: dto.ativo,
      })
      .where(eq(planosPreventiva.id, id));
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: dto.ativo === false ? 'DESATIVAR' : 'ATUALIZAR',
      entidade: 'Preventiva',
      entidadeId: id,
      descricao: `${dto.ativo === false ? 'Pausou' : dto.ativo === true && !atual.ativo ? 'Retomou' : 'Alterou'} o plano de preventiva "${dto.titulo ?? atual.titulo}"`,
    });
    return this.detalhe(id);
  }

  // ---------------- geração ----------------

  /** Equipamentos que o plano cobre agora. */
  private async alvos(p: Plano) {
    if (p.ativoId) {
      const a = await this.db.query.ativos.findFirst({ where: eq(ativos.id, p.ativoId) });
      return a && a.status !== 'DESCARTADO' ? [a] : [];
    }
    if (!p.tipoAtivo) return [];
    return this.db
      .select()
      .from(ativos)
      .where(
        and(
          sql`lower(${ativos.tipo}) = lower(${p.tipoAtivo})`,
          ne(ativos.status, 'DESCARTADO'),
          p.clienteId ? eq(ativos.clienteId, p.clienteId) : undefined,
        ),
      )
      .orderBy(asc(ativos.codigo));
  }

  /** Quem "abre" o chamado da preventiva: quem criou o plano ou, se saiu, um administrador. */
  private async autorDoPlano(p: Plano): Promise<UsuarioAutenticado> {
    const campos = { id: usuarios.id, nome: usuarios.nome, email: usuarios.email, perfil: usuarios.perfil, clienteId: usuarios.clienteId };
    let [u] = p.criadoPorId
      ? await this.db
          .select(campos)
          .from(usuarios)
          .where(and(eq(usuarios.id, p.criadoPorId), eq(usuarios.ativo, true), inArray(usuarios.perfil, PERFIS_EQUIPE_TI)))
      : [];
    if (!u) {
      [u] = await this.db
        .select(campos)
        .from(usuarios)
        .where(and(eq(usuarios.ativo, true), inArray(usuarios.perfil, ['ADMIN', 'GESTOR_TI'])))
        .orderBy(asc(usuarios.criadoEm))
        .limit(1);
    }
    if (!u) throw new Error('Nenhum administrador ativo para abrir a preventiva');
    return { ...u, ambienteId: ambienteAtual() };
  }

  /**
   * Abre os chamados de uma ocorrência do plano.
   * Devolve quantos foram abertos (equipamento com chamado em aberto do mesmo plano é pulado).
   */
  private async gerarOcorrencia(p: Plano, dataPrevista: string) {
    const autor = await this.autorDoPlano(p);
    const alvos = p.ativoId || p.tipoAtivo ? await this.alvos(p) : [null];
    let abertos = 0;
    for (const a of alvos) {
      const pendente = await this.db.query.chamados.findFirst({
        where: and(
          eq(chamados.preventivaId, p.id),
          a ? eq(chamados.ativoId, a.id) : sql`${chamados.ativoId} is null`,
          inArray(chamados.status, [...STATUS_ABERTOS]),
        ),
        columns: { id: true },
      });
      if (pendente) continue;

      const titulo = `Preventiva: ${p.titulo}${a ? ` — ${a.tipo} ${codigoAtivo(a.codigo)}` : ''}`.slice(0, 150);
      const descricao = [
        `Manutenção preventiva programada para ${dataBr(dataPrevista)}.`,
        p.instrucoes,
        p.checklist.length ? 'Marque cada item do checklist ao concluir.' : null,
      ]
        .filter(Boolean)
        .join('\n\n');
      const novo = (await this.chamados.criar(
        {
          titulo,
          descricao,
          criticidade: p.criticidade,
          tentouReiniciar: 'NAO_SE_APLICA',
          categoriaId: p.categoriaId ?? undefined,
          ativoId: a?.id,
          clienteId: a?.clienteId ?? p.clienteId ?? undefined,
        },
        autor,
      )) as { id: string };
      await this.db
        .update(chamados)
        .set({ preventivaId: p.id, checklist: p.checklist.map((texto) => ({ texto, feito: false })) })
        .where(eq(chamados.id, novo.id));
      if (p.tecnicoId) {
        await this.chamados.atribuir(novo.id, p.tecnicoId, autor).catch((e) => this.log.warn(`Atribuição da preventiva: ${(e as Error).message}`));
      }
      abertos++;
    }
    return abertos;
  }

  /** Avança para a próxima data que ainda não venceu (servidor parado não gera várias de uma vez). */
  private proximaData(p: Plano, referencia: string) {
    let d = somarPeriodo(p.proximaEm, p.frequencia, p.intervalo);
    for (let i = 0; i < 1000 && somarDias(d, -p.antecedenciaDias) <= referencia; i++) {
      d = somarPeriodo(d, p.frequencia, p.intervalo);
    }
    return d;
  }

  /** Rotina: gera o que venceu (considerando a antecedência). */
  async gerarPendentes() {
    const dia = hoje();
    const vencidos = await this.db
      .select()
      .from(planosPreventiva)
      .where(and(eq(planosPreventiva.ativo, true), sql`${planosPreventiva.proximaEm} - ${planosPreventiva.antecedenciaDias} <= ${dia}::date`));
    let total = 0;
    for (const p of vencidos) {
      try {
        // Cada plano no seu ponto de salvamento: um com problema não derruba os outros
        total += await this.db.transaction(async () => {
          const n = await this.gerarOcorrencia(p, p.proximaEm);
          await this.db
            .update(planosPreventiva)
            .set({ proximaEm: this.proximaData(p, dia), ultimaGeracaoEm: new Date() })
            .where(eq(planosPreventiva.id, p.id));
          return n;
        });
      } catch (e) {
        this.log.error(`Plano "${p.titulo}": ${(e as Error).message}`);
      }
    }
    return total;
  }

  /** "Gerar agora": antecipa a próxima ocorrência. */
  async gerarAgora(id: string, u: UsuarioAutenticado) {
    const p = await this.db.query.planosPreventiva.findFirst({ where: eq(planosPreventiva.id, id) });
    if (!p) throw new NotFoundException('Plano não encontrado');
    if (!p.ativo) throw new BadRequestException('Plano pausado');
    const abertos = await this.gerarOcorrencia(p, p.proximaEm);
    // Nada aberto (os chamados anteriores ainda estão pendentes): não pula a ocorrência
    if (!abertos) return { abertos, proximaEm: p.proximaEm, motivo: 'Todos os equipamentos já têm uma preventiva em aberto deste plano' };
    const proxima = somarPeriodo(p.proximaEm, p.frequencia, p.intervalo);
    await this.db.update(planosPreventiva).set({ proximaEm: proxima, ultimaGeracaoEm: new Date() }).where(eq(planosPreventiva.id, id));
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: 'ATUALIZAR',
      entidade: 'Preventiva',
      entidadeId: id,
      descricao: `Gerou agora a preventiva "${p.titulo}" (${abertos} chamado(s))`,
    });
    return { abertos, proximaEm: proxima };
  }

  /** Tipos de equipamento existentes (para escolher no plano). */
  async tiposDeEquipamento() {
    const r = await this.db
      .selectDistinct({ tipo: ativos.tipo })
      .from(ativos)
      .where(notInArray(ativos.status, ['DESCARTADO']))
      .orderBy(asc(ativos.tipo));
    return r.map((x) => x.tipo);
  }
}

@Controller('preventivas')
@Perfis(...PERFIS_EQUIPE_TI)
export class PreventivasController {
  constructor(private readonly preventivas: PreventivasService) {}

  @Get()
  listar() {
    return this.preventivas.listar();
  }

  @Get('agenda')
  agenda(@Query('de') de: string, @Query('ate') ate: string) {
    const ok = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
    if (!ok(de) || !ok(ate)) throw new BadRequestException('Informe de e ate (AAAA-MM-DD)');
    return this.preventivas.agenda(de, ate);
  }

  @Get('tipos')
  tipos() {
    return this.preventivas.tiposDeEquipamento();
  }

  @Get(':id')
  detalhe(@Param('id', ParseUUIDPipe) id: string) {
    return this.preventivas.detalhe(id);
  }

  @Post()
  @Perfis(...GESTAO)
  criar(@Body() dto: PlanoDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.preventivas.criar(dto, u);
  }

  @Patch(':id')
  @Perfis(...GESTAO)
  atualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AtualizarPlanoDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.preventivas.atualizar(id, dto, u);
  }

  @Post(':id/gerar')
  gerar(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    if (!ehEquipeTi(u.perfil)) throw new ForbiddenException();
    return this.preventivas.gerarAgora(id, u);
  }
}

@Module({
  imports: [ChamadosModule, ClientesModule, AuditoriaModule],
  controllers: [PreventivasController],
  providers: [PreventivasService],
  exports: [PreventivasService],
})
export class PreventivasModule {}
