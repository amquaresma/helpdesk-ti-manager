import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { memoryStorage } from 'multer';
import { AnexosModule, AnexosService, LIMITE_ARQUIVO, MAX_ARQUIVOS } from '../anexos/anexos.module';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { dataBr, diasEntre, hoje, somarDias } from '../common/datas';
import { Perfis, UsuarioAtual } from '../common/decorators';
import { PERFIS_EQUIPE_TI, UsuarioAutenticado } from '../common/tipos';
import { Db, ehViolacaoUnica, InjectDb } from '../db/db.module';
import {
  anexos,
  ativos,
  chamados,
  clientes,
  contratoAvisos,
  contratos,
  contratoVinculos,
  escalacoes,
  fornecedores,
  interacoes,
  licencas,
  tipoContrato,
  usuarios,
} from '../db/schema';
import { NotificacoesModule, NotificacoesService } from '../notificacoes/notificacoes.module';
import { codigoAtivo } from '../patrimonio/patrimonio.service';
import { TempoReal } from '../tempo-real/tempo-real.service';

type Contrato = typeof contratos.$inferSelect;
const GESTAO = ['ADMIN', 'GESTOR_TI'] as const;

// ---------------------------------------------------------------------
// DTOs
// ---------------------------------------------------------------------

export class FornecedorDto {
  @IsString() @MinLength(2) @MaxLength(120) nome: string;
  @IsOptional() @IsString() @MaxLength(20) documento?: string | null;
  @IsOptional() @IsString() @MaxLength(300) servicos?: string | null;
  @IsOptional() @IsString() @MaxLength(120) contatoNome?: string | null;
  @IsOptional() @IsEmail({}, { message: 'E-mail inválido' }) email?: string | null;
  @IsOptional() @IsString() @MaxLength(40) telefone?: string | null;
  @IsOptional() @IsString() @MaxLength(200) site?: string | null;
  @IsOptional() @IsString() @MaxLength(300) suporte?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) observacoes?: string | null;
  @IsOptional() @IsBoolean() ativo?: boolean;
}

export class AtualizarFornecedorDto implements Partial<FornecedorDto> {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) nome?: string;
  @IsOptional() @IsString() @MaxLength(20) documento?: string | null;
  @IsOptional() @IsString() @MaxLength(300) servicos?: string | null;
  @IsOptional() @IsString() @MaxLength(120) contatoNome?: string | null;
  @IsOptional() @IsEmail({}, { message: 'E-mail inválido' }) email?: string | null;
  @IsOptional() @IsString() @MaxLength(40) telefone?: string | null;
  @IsOptional() @IsString() @MaxLength(200) site?: string | null;
  @IsOptional() @IsString() @MaxLength(300) suporte?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) observacoes?: string | null;
  @IsOptional() @IsBoolean() ativo?: boolean;
}

export class ContratoDto {
  @IsUUID() fornecedorId: string;
  @IsOptional() @IsUUID() clienteId?: string | null;
  @IsString() @MinLength(3) @MaxLength(160) titulo: string;
  @IsOptional() @IsString() @MaxLength(60) numero?: string | null;
  @IsOptional() @IsEnum(tipoContrato.enumValues) tipo?: (typeof tipoContrato.enumValues)[number];
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) valorMensal?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) valorTotal?: number | null;
  @IsDateString({ strict: true }) inicio: string;
  @IsOptional() @IsDateString({ strict: true }) fim?: string | null;
  @IsOptional() @IsBoolean() renovacaoAutomatica?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365) avisoDias?: number;
  @IsOptional() @IsUUID() responsavelId?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(8760) slaHoras?: number | null;
  @IsOptional() @IsString() @MaxLength(5000) observacoes?: string | null;
}

export class AtualizarContratoDto implements Partial<ContratoDto> {
  @IsOptional() @IsUUID() fornecedorId?: string;
  @IsOptional() @IsUUID() clienteId?: string | null;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(160) titulo?: string;
  @IsOptional() @IsString() @MaxLength(60) numero?: string | null;
  @IsOptional() @IsEnum(tipoContrato.enumValues) tipo?: (typeof tipoContrato.enumValues)[number];
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) valorMensal?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) valorTotal?: number | null;
  @IsOptional() @IsDateString({ strict: true }) inicio?: string;
  @IsOptional() @IsDateString({ strict: true }) fim?: string | null;
  @IsOptional() @IsBoolean() renovacaoAutomatica?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365) avisoDias?: number;
  @IsOptional() @IsUUID() responsavelId?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(8760) slaHoras?: number | null;
  @IsOptional() @IsString() @MaxLength(5000) observacoes?: string | null;
  /** Encerrar (data) ou reativar (null) */
  @IsOptional() @IsDateString({ strict: true }) encerradoEm?: string | null;
}

export class VinculosDto {
  @IsOptional() @IsArray() @ArrayMaxSize(500) @IsUUID('all', { each: true }) ativoIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(500) @IsUUID('all', { each: true }) licencaIds?: string[];
}

export class EscalacaoDto {
  @IsUUID() fornecedorId: string;
  @IsOptional() @IsUUID() contratoId?: string | null;
  @IsOptional() @IsString() @MaxLength(80) protocolo?: string | null;
  @IsOptional() @IsDateString() previsao?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) observacao?: string | null;
}

export class AtualizarEscalacaoDto {
  @IsOptional() @IsString() @MaxLength(80) protocolo?: string | null;
  @IsOptional() @IsDateString() previsao?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) observacao?: string | null;
  /** true = fornecedor resolveu agora; false = reabre */
  @IsOptional() @IsBoolean() resolvido?: boolean;
}

// ---------------------------------------------------------------------
// Serviço
// ---------------------------------------------------------------------

export type SituacaoContrato = 'AGENDADO' | 'VIGENTE' | 'VENCENDO' | 'VENCIDO' | 'ENCERRADO';

export function situacaoContrato(c: Pick<Contrato, 'inicio' | 'fim' | 'avisoDias' | 'encerradoEm'>, dia = hoje()): SituacaoContrato {
  if (c.encerradoEm && c.encerradoEm <= dia) return 'ENCERRADO';
  if (c.inicio > dia) return 'AGENDADO';
  if (!c.fim) return 'VIGENTE';
  if (c.fim < dia) return 'VENCIDO';
  return diasEntre(dia, c.fim) <= c.avisoDias ? 'VENCENDO' : 'VIGENTE';
}

/** Escalação: horas que o fornecedor levou (ou está levando). */
const HORAS_ESCALACAO = sql<number>`extract(epoch from (coalesce(${escalacoes.resolvidoEm}, now()) - ${escalacoes.abertoEm})) / 3600`;

@Injectable()
export class FornecedoresService {
  private readonly log = new Logger('Contratos');

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly anexosSrv: AnexosService,
    private readonly auditoria: AuditoriaService,
    private readonly notificacoes: NotificacoesService,
    private readonly tempoReal: TempoReal,
  ) {}

  // ---------------- fornecedores ----------------

  private limpar<T extends object>(dto: T) {
    const r: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(dto)) r[k] = typeof v === 'string' ? v.trim() || null : v;
    if (typeof r.documento === 'string') r.documento = (r.documento as string).replace(/\D/g, '') || null;
    if (typeof r.email === 'string') r.email = (r.email as string).toLowerCase();
    return r;
  }

  private traduzir(e: unknown): never {
    if (ehViolacaoUnica(e)) throw new BadRequestException('Já existe um fornecedor com esse nome ou documento');
    throw e;
  }

  async listarFornecedores() {
    const lista = await this.db
      .select({
        f: fornecedores,
        contratosVigentes: sql<number>`(select count(*)::int from ${contratos} c where c.fornecedor_id = ${fornecedores.id} and c.encerrado_em is null and (c.fim is null or c.fim >= current_date))`,
        custoMensal: sql<string | null>`(select sum(c.valor_mensal) from ${contratos} c where c.fornecedor_id = ${fornecedores.id} and c.encerrado_em is null and c.inicio <= current_date and (c.fim is null or c.fim >= current_date))`,
        escalacoesAbertas: sql<number>`(select count(*)::int from ${escalacoes} e where e.fornecedor_id = ${fornecedores.id} and e.resolvido_em is null)`,
      })
      .from(fornecedores)
      .orderBy(desc(fornecedores.ativo), asc(fornecedores.nome));
    return lista.map((l) => ({ ...l.f, contratosVigentes: l.contratosVigentes, custoMensal: l.custoMensal, escalacoesAbertas: l.escalacoesAbertas }));
  }

  async fornecedor(id: string) {
    const f = await this.db.query.fornecedores.findFirst({ where: eq(fornecedores.id, id) });
    if (!f) throw new NotFoundException('Fornecedor não encontrado');
    const lista = await this.listarContratos({ fornecedorId: id });
    const escal = await this.db
      .select({
        id: escalacoes.id,
        protocolo: escalacoes.protocolo,
        abertoEm: escalacoes.abertoEm,
        resolvidoEm: escalacoes.resolvidoEm,
        horas: HORAS_ESCALACAO,
        chamadoId: chamados.id,
        numero: chamados.numero,
        titulo: chamados.titulo,
      })
      .from(escalacoes)
      .innerJoin(chamados, eq(chamados.id, escalacoes.chamadoId))
      .where(eq(escalacoes.fornecedorId, id))
      .orderBy(desc(escalacoes.abertoEm))
      .limit(50);
    const resolvidas = escal.filter((e) => e.resolvidoEm);
    return {
      ...f,
      contratos: lista,
      escalacoes: escal,
      tempoMedioHoras: resolvidas.length ? resolvidas.reduce((s, e) => s + Number(e.horas), 0) / resolvidas.length : null,
    };
  }

  async criarFornecedor(dto: FornecedorDto, u: UsuarioAutenticado) {
    try {
      const [f] = await this.db.insert(fornecedores).values(this.limpar(dto) as typeof fornecedores.$inferInsert).returning();
      await this.auditoria.registrar({ usuarioId: u.id, acao: 'CRIAR', entidade: 'Fornecedor', entidadeId: f.id, descricao: `Cadastrou o fornecedor "${f.nome}"` });
      return f;
    } catch (e) {
      this.traduzir(e);
    }
  }

  async atualizarFornecedor(id: string, dto: AtualizarFornecedorDto, u: UsuarioAutenticado) {
    const atual = await this.db.query.fornecedores.findFirst({ where: eq(fornecedores.id, id) });
    if (!atual) throw new NotFoundException('Fornecedor não encontrado');
    try {
      const [f] = await this.db.update(fornecedores).set(this.limpar(dto)).where(eq(fornecedores.id, id)).returning();
      await this.auditoria.registrar({
        usuarioId: u.id,
        acao: dto.ativo === false ? 'DESATIVAR' : 'ATUALIZAR',
        entidade: 'Fornecedor',
        entidadeId: id,
        descricao: `${dto.ativo === false ? 'Desativou' : 'Alterou'} o fornecedor "${f.nome}"`,
      });
      return f;
    } catch (e) {
      this.traduzir(e);
    }
  }

  // ---------------- contratos ----------------

  async listarContratos(f: { fornecedorId?: string; situacao?: string } = {}) {
    const dia = hoje();
    const linhas = await this.db
      .select({
        c: contratos,
        fornecedor: fornecedores.nome,
        cliente: clientes.nome,
        responsavel: usuarios.nome,
        itens: sql<number>`(select count(*)::int from ${contratoVinculos} v where v.contrato_id = ${contratos.id})`,
      })
      .from(contratos)
      .innerJoin(fornecedores, eq(fornecedores.id, contratos.fornecedorId))
      .leftJoin(clientes, eq(clientes.id, contratos.clienteId))
      .leftJoin(usuarios, eq(usuarios.id, contratos.responsavelId))
      .where(f.fornecedorId ? eq(contratos.fornecedorId, f.fornecedorId) : undefined)
      .orderBy(sql`${contratos.fim} nulls last`, asc(contratos.titulo));
    return linhas
      .map((l) => ({
        ...l.c,
        fornecedor: l.fornecedor,
        cliente: l.cliente,
        responsavel: l.responsavel,
        itens: l.itens,
        situacao: situacaoContrato(l.c, dia),
        diasParaVencer: l.c.fim ? diasEntre(dia, l.c.fim) : null,
      }))
      .filter((c) => !f.situacao || c.situacao === f.situacao);
  }

  async contrato(id: string) {
    const c = await this.db.query.contratos.findFirst({
      where: eq(contratos.id, id),
      with: {
        fornecedor: true,
        cliente: { columns: { id: true, nome: true } },
        responsavel: { columns: { id: true, nome: true } },
        vinculos: {
          with: {
            ativo: { columns: { id: true, codigo: true, tipo: true, marca: true, modelo: true, patrimonio: true, status: true } },
            licenca: { columns: { id: true, nome: true, quantidade: true, validade: true } },
          },
        },
        anexos: { columns: { id: true, nomeOriginal: true, mimeType: true, tamanho: true, criadoEm: true } },
      },
    });
    if (!c) throw new NotFoundException('Contrato não encontrado');
    const [esc] = await this.db
      .select({
        total: sql<number>`count(*)::int`,
        abertas: sql<number>`count(*) filter (where ${escalacoes.resolvidoEm} is null)::int`,
        mediaHoras: sql<number | null>`avg(${HORAS_ESCALACAO}) filter (where ${escalacoes.resolvidoEm} is not null)`,
        dentroSla: sql<number>`count(*) filter (where ${escalacoes.resolvidoEm} is not null and ${HORAS_ESCALACAO} <= ${c.slaHoras ?? 0})::int`,
        resolvidas: sql<number>`count(*) filter (where ${escalacoes.resolvidoEm} is not null)::int`,
      })
      .from(escalacoes)
      .where(eq(escalacoes.contratoId, id));
    return {
      ...c,
      situacao: situacaoContrato(c),
      diasParaVencer: c.fim ? diasEntre(hoje(), c.fim) : null,
      escalacoes: { ...esc, percentualSla: c.slaHoras && esc.resolvidas ? Math.round((100 * esc.dentroSla) / esc.resolvidas) : null },
    };
  }

  private async validarContrato(dto: Partial<ContratoDto>, atual?: Contrato) {
    if (dto.fornecedorId && !(await this.db.query.fornecedores.findFirst({ where: eq(fornecedores.id, dto.fornecedorId) }))) {
      throw new BadRequestException('Fornecedor inválido');
    }
    if (dto.clienteId && !(await this.db.query.clientes.findFirst({ where: eq(clientes.id, dto.clienteId) }))) {
      throw new BadRequestException('Cliente inválido');
    }
    if (dto.responsavelId) {
      const r = await this.db.query.usuarios.findFirst({ where: eq(usuarios.id, dto.responsavelId) });
      if (!r?.ativo || !PERFIS_EQUIPE_TI.includes(r.perfil)) throw new BadRequestException('O responsável precisa ser da equipe de TI');
    }
    const inicio = dto.inicio ?? atual?.inicio;
    const fim = dto.fim !== undefined ? dto.fim : atual?.fim;
    if (inicio && fim && fim < inicio) throw new BadRequestException('O fim do contrato é antes do início');
  }

  private valores(dto: Partial<ContratoDto>) {
    const num = (v: number | null | undefined) => (v === undefined ? undefined : v === null ? null : String(v));
    return { valorMensal: num(dto.valorMensal), valorTotal: num(dto.valorTotal) };
  }

  async criarContrato(dto: ContratoDto, u: UsuarioAutenticado) {
    await this.validarContrato(dto);
    const [c] = await this.db
      .insert(contratos)
      .values({
        ...(this.limpar(dto) as typeof contratos.$inferInsert),
        ...this.valores(dto),
        responsavelId: dto.responsavelId ?? u.id,
      })
      .returning();
    await this.auditoria.registrar({ usuarioId: u.id, acao: 'CRIAR', entidade: 'Contrato', entidadeId: c.id, descricao: `Cadastrou o contrato "${c.titulo}"` });
    return this.contrato(c.id);
  }

  async atualizarContrato(id: string, dto: AtualizarContratoDto, u: UsuarioAutenticado) {
    const atual = await this.db.query.contratos.findFirst({ where: eq(contratos.id, id) });
    if (!atual) throw new NotFoundException('Contrato não encontrado');
    await this.validarContrato(dto, atual);
    await this.db
      .update(contratos)
      .set({ ...(this.limpar(dto) as Partial<typeof contratos.$inferInsert>), ...this.valores(dto) })
      .where(eq(contratos.id, id));
    const encerrou = dto.encerradoEm && !atual.encerradoEm;
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: encerrou ? 'ENCERRAR' : 'ATUALIZAR',
      entidade: 'Contrato',
      entidadeId: id,
      descricao: `${encerrou ? 'Encerrou' : 'Alterou'} o contrato "${dto.titulo ?? atual.titulo}"`,
      dados: dto,
    });
    return this.contrato(id);
  }

  async vincular(id: string, dto: VinculosDto) {
    await this.contrato(id);
    const aIds = [...new Set(dto.ativoIds ?? [])];
    const lIds = [...new Set(dto.licencaIds ?? [])];
    if (aIds.length) {
      const achados = await this.db.select({ id: ativos.id }).from(ativos).where(inArray(ativos.id, aIds));
      if (achados.length !== aIds.length) throw new BadRequestException('Equipamento não encontrado');
      await this.db.insert(contratoVinculos).values(aIds.map((ativoId) => ({ contratoId: id, ativoId }))).onConflictDoNothing();
    }
    if (lIds.length) {
      const achados = await this.db.select({ id: licencas.id }).from(licencas).where(inArray(licencas.id, lIds));
      if (achados.length !== lIds.length) throw new BadRequestException('Licença não encontrada');
      await this.db.insert(contratoVinculos).values(lIds.map((licencaId) => ({ contratoId: id, licencaId }))).onConflictDoNothing();
    }
    return this.contrato(id);
  }

  async desvincular(id: string, vinculoId: string) {
    await this.db.delete(contratoVinculos).where(and(eq(contratoVinculos.id, vinculoId), eq(contratoVinculos.contratoId, id)));
    return this.contrato(id);
  }

  async anexar(id: string, arquivos: Express.Multer.File[], u: UsuarioAutenticado) {
    await this.contrato(id);
    await this.anexosSrv.salvar(arquivos, { contratoId: id }, u.id);
    return this.contrato(id);
  }

  async removerAnexo(id: string, anexoId: string) {
    await this.anexosSrv.removerDoContrato(id, anexoId);
    return this.contrato(id);
  }

  /** Contratos de um equipamento ou licença (para mostrar na ficha deles). */
  async contratosDe(f: { ativoId?: string; licencaId?: string }) {
    const linhas = await this.db
      .select({ c: contratos, fornecedor: fornecedores.nome, suporte: fornecedores.suporte, telefone: fornecedores.telefone })
      .from(contratoVinculos)
      .innerJoin(contratos, eq(contratos.id, contratoVinculos.contratoId))
      .innerJoin(fornecedores, eq(fornecedores.id, contratos.fornecedorId))
      .where(f.ativoId ? eq(contratoVinculos.ativoId, f.ativoId) : eq(contratoVinculos.licencaId, f.licencaId!));
    return linhas.map((l) => ({
      id: l.c.id,
      titulo: l.c.titulo,
      numero: l.c.numero,
      fim: l.c.fim,
      slaHoras: l.c.slaHoras,
      situacao: situacaoContrato(l.c),
      fornecedor: l.fornecedor,
      suporte: l.suporte,
      telefone: l.telefone,
    }));
  }

  // ---------------- rotina: vencimentos ----------------

  /**
   * Avisa antes de vencer (no prazo do contrato, com 7 dias e no dia) e renova os de renovação automática.
   * Cada aviso sai uma vez só (contrato_avisos), mesmo com a rotina rodando de hora em hora.
   */
  async rotinaVencimentos() {
    const dia = hoje();
    const lista = await this.db
      .select()
      .from(contratos)
      .where(and(isNull(contratos.encerradoEm), sql`${contratos.fim} is not null`, sql`${contratos.fim} <= ${somarDias(dia, 366)}::date`));
    const gestores = await this.db
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(and(eq(usuarios.ativo, true), inArray(usuarios.perfil, [...GESTAO])));
    let avisos = 0;
    let renovados = 0;

    for (const c of lista) {
      let fim = c.fim!;
      if (fim < dia && c.renovacaoAutomatica) {
        // Renova pelo mesmo período (ex.: 12 meses), quantas vezes for preciso
        const duracao = diasEntre(c.inicio, fim) + 1;
        let inicio = c.inicio;
        while (fim < dia) {
          inicio = somarDias(fim, 1);
          fim = somarDias(inicio, duracao - 1);
        }
        await this.db.update(contratos).set({ inicio, fim }).where(eq(contratos.id, c.id));
        await this.auditoria.registrar({
          usuarioId: null,
          acao: 'RENOVAR',
          entidade: 'Contrato',
          entidadeId: c.id,
          descricao: `Contrato "${c.titulo}" renovado automaticamente até ${dataBr(fim)}`,
        });
        await this.notificacoes.notificar([c.responsavelId, ...gestores.map((g) => g.id)], {
          titulo: `Contrato renovado: ${c.titulo}`,
          texto: `Renovação automática até ${dataBr(fim)}. Confira valores e condições.`,
          link: `/contratos/${c.id}`,
        });
        renovados++;
        continue;
      }

      const dias = diasEntre(dia, fim);
      const marcos = [...new Set([c.avisoDias, 7, 0])].filter((m) => m <= c.avisoDias && dias <= m);
      if (!marcos.length) continue;
      const novos = await this.db
        .insert(contratoAvisos)
        .values(marcos.map((m) => ({ contratoId: c.id, marco: `fim:${fim}:${m}` })))
        .onConflictDoNothing()
        .returning();
      if (!novos.length) continue;
      const quando = dias < 0 ? `venceu em ${dataBr(fim)}` : dias === 0 ? 'vence hoje' : `vence em ${dias} dia${dias > 1 ? 's' : ''} (${dataBr(fim)})`;
      await this.notificacoes.notificar([c.responsavelId, ...gestores.map((g) => g.id)], {
        titulo: `Contrato ${quando}: ${c.titulo}`,
        texto: c.renovacaoAutomatica ? 'Tem renovação automática.' : 'Decida se vai renovar, renegociar ou encerrar.',
        link: `/contratos/${c.id}`,
      });
      avisos++;
    }
    if (avisos || renovados) this.log.log(`${avisos} aviso(s) de vencimento, ${renovados} renovação(ões)`);
    return { avisos, renovados };
  }

  // ---------------- escalação para fornecedor ----------------

  private async chamadoAberto(chamadoId: string) {
    const c = await this.db.query.chamados.findFirst({ where: eq(chamados.id, chamadoId) });
    if (!c) throw new NotFoundException('Chamado não encontrado');
    return c;
  }

  async escalar(chamadoId: string, dto: EscalacaoDto, u: UsuarioAutenticado) {
    const ch = await this.chamadoAberto(chamadoId);
    if (!['ABERTO', 'EM_ATENDIMENTO', 'AGUARDANDO_SOLICITANTE'].includes(ch.status)) {
      throw new BadRequestException('Só é possível escalar chamados em aberto');
    }
    const f = await this.db.query.fornecedores.findFirst({ where: eq(fornecedores.id, dto.fornecedorId) });
    if (!f?.ativo) throw new BadRequestException('Fornecedor inválido');
    if (dto.contratoId) {
      const ct = await this.db.query.contratos.findFirst({ where: eq(contratos.id, dto.contratoId) });
      if (!ct || ct.fornecedorId !== f.id) throw new BadRequestException('Contrato não é deste fornecedor');
    }
    const [e] = await this.db
      .insert(escalacoes)
      .values({
        chamadoId,
        fornecedorId: f.id,
        contratoId: dto.contratoId ?? null,
        protocolo: dto.protocolo?.trim() || null,
        previsao: dto.previsao ? new Date(dto.previsao) : null,
        observacao: dto.observacao?.trim() || null,
        autorId: u.id,
      })
      .returning();
    // Nota interna: o solicitante não vê fornecedor nem protocolo
    await this.db.insert(interacoes).values({
      chamadoId,
      autorId: u.id,
      tipo: 'NOTA_INTERNA',
      texto: `Escalado para ${f.nome}${e.protocolo ? ` (protocolo ${e.protocolo})` : ''}${e.observacao ? `: ${e.observacao}` : ''}`,
    });
    this.tempoReal.paraChamado(chamadoId, 'chamado:atualizado', { id: chamadoId });
    return e;
  }

  async atualizarEscalacao(id: string, dto: AtualizarEscalacaoDto, u: UsuarioAutenticado) {
    const e = await this.db.query.escalacoes.findFirst({ where: eq(escalacoes.id, id), with: { fornecedor: true } });
    if (!e) throw new NotFoundException('Escalação não encontrada');
    const resolvidoEm = dto.resolvido === true ? (e.resolvidoEm ?? new Date()) : dto.resolvido === false ? null : undefined;
    const [n] = await this.db
      .update(escalacoes)
      .set({
        protocolo: dto.protocolo === undefined ? undefined : dto.protocolo?.trim() || null,
        previsao: dto.previsao === undefined ? undefined : dto.previsao ? new Date(dto.previsao) : null,
        observacao: dto.observacao === undefined ? undefined : dto.observacao?.trim() || null,
        resolvidoEm,
      })
      .where(eq(escalacoes.id, id))
      .returning();
    if (dto.resolvido === true && !e.resolvidoEm) {
      const horas = (Date.now() - +e.abertoEm) / 3_600_000;
      await this.db.insert(interacoes).values({
        chamadoId: e.chamadoId,
        autorId: u.id,
        tipo: 'NOTA_INTERNA',
        texto: `${e.fornecedor.nome} concluiu a parte dele em ${horas < 24 ? `${horas.toFixed(1)} h` : `${(horas / 24).toFixed(1)} dias`}`,
      });
    }
    this.tempoReal.paraChamado(e.chamadoId, 'chamado:atualizado', { id: e.chamadoId });
    return n;
  }

  /** Para os seletores: equipamentos (com código) e licenças. */
  async opcoesVinculo(busca?: string) {
    const termo = busca?.trim();
    const eq_ = termo
      ? sql`(${ativos.tipo} ilike ${'%' + termo + '%'} or ${ativos.modelo} ilike ${'%' + termo + '%'} or ${ativos.patrimonio} ilike ${'%' + termo + '%'} or 'AT-' || lpad(${ativos.codigo}::text, 5, '0') ilike ${'%' + termo + '%'})`
      : undefined;
    const lista = await this.db
      .select({ id: ativos.id, codigo: ativos.codigo, tipo: ativos.tipo, modelo: ativos.modelo, patrimonio: ativos.patrimonio })
      .from(ativos)
      .where(eq_)
      .orderBy(asc(ativos.codigo))
      .limit(30);
    const lic = await this.db
      .select({ id: licencas.id, nome: licencas.nome })
      .from(licencas)
      .where(termo ? sql`${licencas.nome} ilike ${'%' + termo + '%'}` : undefined)
      .orderBy(asc(licencas.nome))
      .limit(30);
    return { ativos: lista.map((a) => ({ ...a, rotulo: `${codigoAtivo(a.codigo)} · ${a.tipo}${a.modelo ? ` ${a.modelo}` : ''}` })), licencas: lic };
  }
}

// ---------------------------------------------------------------------
// Rotas
// ---------------------------------------------------------------------

@Controller()
@Perfis(...PERFIS_EQUIPE_TI)
export class FornecedoresController {
  constructor(private readonly srv: FornecedoresService) {}

  @Get('fornecedores')
  listar() {
    return this.srv.listarFornecedores();
  }

  @Get('fornecedores/:id')
  fornecedor(@Param('id', ParseUUIDPipe) id: string) {
    return this.srv.fornecedor(id);
  }

  @Post('fornecedores')
  @Perfis(...GESTAO)
  criar(@Body() dto: FornecedorDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.srv.criarFornecedor(dto, u);
  }

  @Patch('fornecedores/:id')
  @Perfis(...GESTAO)
  atualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AtualizarFornecedorDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.srv.atualizarFornecedor(id, dto, u);
  }

  @Get('contratos')
  contratos(@Query('situacao') situacao?: string, @Query('fornecedor') fornecedorId?: string) {
    return this.srv.listarContratos({ situacao, fornecedorId: fornecedorId || undefined });
  }

  @Get('contratos/opcoes-vinculo')
  opcoes(@Query('busca') busca?: string) {
    return this.srv.opcoesVinculo(busca?.slice(0, 60));
  }

  @Get('contratos/de-ativo/:id')
  deAtivo(@Param('id', ParseUUIDPipe) id: string) {
    return this.srv.contratosDe({ ativoId: id });
  }

  @Get('contratos/de-licenca/:id')
  deLicenca(@Param('id', ParseUUIDPipe) id: string) {
    return this.srv.contratosDe({ licencaId: id });
  }

  @Get('contratos/:id')
  contrato(@Param('id', ParseUUIDPipe) id: string) {
    return this.srv.contrato(id);
  }

  @Post('contratos')
  @Perfis(...GESTAO)
  criarContrato(@Body() dto: ContratoDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.srv.criarContrato(dto, u);
  }

  @Patch('contratos/:id')
  @Perfis(...GESTAO)
  atualizarContrato(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AtualizarContratoDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.srv.atualizarContrato(id, dto, u);
  }

  @Post('contratos/:id/vinculos')
  @Perfis(...GESTAO)
  vincular(@Param('id', ParseUUIDPipe) id: string, @Body() dto: VinculosDto) {
    return this.srv.vincular(id, dto);
  }

  @Delete('contratos/:id/vinculos/:vinculoId')
  @Perfis(...GESTAO)
  desvincular(@Param('id', ParseUUIDPipe) id: string, @Param('vinculoId', ParseUUIDPipe) vinculoId: string) {
    return this.srv.desvincular(id, vinculoId);
  }

  @Post('contratos/:id/anexos')
  @Perfis(...GESTAO)
  @UseInterceptors(FilesInterceptor('arquivos', MAX_ARQUIVOS, { storage: memoryStorage(), limits: { fileSize: LIMITE_ARQUIVO, files: MAX_ARQUIVOS } }))
  anexar(@Param('id', ParseUUIDPipe) id: string, @UploadedFiles() arquivos: Express.Multer.File[], @UsuarioAtual() u: UsuarioAutenticado) {
    return this.srv.anexar(id, arquivos, u);
  }

  @Delete('contratos/:id/anexos/:anexoId')
  @Perfis(...GESTAO)
  removerAnexo(@Param('id', ParseUUIDPipe) id: string, @Param('anexoId', ParseUUIDPipe) anexoId: string) {
    return this.srv.removerAnexo(id, anexoId);
  }

  @Post('chamados/:id/escalacoes')
  escalar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EscalacaoDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.srv.escalar(id, dto, u);
  }

  @Patch('escalacoes/:id')
  atualizarEscalacao(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AtualizarEscalacaoDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.srv.atualizarEscalacao(id, dto, u);
  }
}

@Module({
  imports: [AnexosModule, AuditoriaModule, NotificacoesModule],
  controllers: [FornecedoresController],
  providers: [FornecedoresService],
  exports: [FornecedoresService],
})
export class FornecedoresModule {}
