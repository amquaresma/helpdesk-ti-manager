import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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
import { ArrayMaxSize, IsArray, IsBoolean, IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { and, asc, desc, eq, gt, inArray, isNull, ne, notInArray, or, sql } from 'drizzle-orm';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { ChamadosModule } from '../chamados/chamados.module';
import { ChamadosService } from '../chamados/chamados.service';
import { UsuarioAtual } from '../common/decorators';
import { ehEquipeTi, UsuarioAutenticado } from '../common/tipos';
import { Db, InjectDb } from '../db/db.module';
import {
  chamados,
  clientes,
  criticidade,
  incidenteAtualizacoes,
  incidentes,
  interacoes,
  statusIncidente,
  usuarios,
} from '../db/schema';
import { NotificacoesModule, NotificacoesService } from '../notificacoes/notificacoes.module';
import { TempoReal } from '../tempo-real/tempo-real.service';

type StatusIncidente = (typeof statusIncidente.enumValues)[number];
type Incidente = typeof incidentes.$inferSelect;

const STATUS_ABERTOS_CHAMADO = ['ABERTO', 'EM_ATENDIMENTO', 'AGUARDANDO_SOLICITANTE'] as const;

export const NOMES_STATUS_INCIDENTE: Record<StatusIncidente, string> = {
  INVESTIGANDO: 'Investigando',
  IDENTIFICADO: 'Causa identificada',
  MONITORANDO: 'Monitorando',
  RESOLVIDO: 'Resolvido',
};

export class CriarIncidenteDto {
  @IsString()
  @MinLength(5)
  @MaxLength(160)
  titulo: string;

  @IsString()
  @MinLength(5)
  @MaxLength(5000)
  descricao: string;

  @IsOptional()
  @IsEnum(criticidade.enumValues)
  criticidade?: (typeof criticidade.enumValues)[number];

  /** MSP: o cliente afetado. Vazio = todos */
  @IsOptional()
  @IsUUID()
  clienteId?: string;

  /** Chamados já abertos sobre o problema */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  chamadoIds?: string[];
}

export class AtualizarIncidenteDto {
  @IsString()
  @MinLength(3)
  @MaxLength(5000)
  texto: string;

  @IsOptional()
  @IsEnum(statusIncidente.enumValues)
  status?: StatusIncidente;

  /** Ao resolver: resolve também os chamados ligados, com este texto como solução (padrão: sim) */
  @IsOptional()
  @IsBoolean()
  resolverChamados?: boolean;
}

export class EditarIncidenteDto {
  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(160)
  titulo?: string;

  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(5000)
  descricao?: string;

  @IsOptional()
  @IsEnum(criticidade.enumValues)
  criticidade?: (typeof criticidade.enumValues)[number];
}

export class VincularDto {
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  chamadoIds: string[];
}

/**
 * Incidente em massa: um problema que afeta muita gente ("internet caiu no 3º andar").
 *  - Aparece em aviso no topo para quem é afetado, que evita abrir chamado repetido.
 *  - "Isso me afeta": abre um chamado já ligado ao incidente.
 *  - Cada atualização avisa quem tem chamado ligado; resolver o incidente resolve todos.
 */
@Injectable()
export class IncidentesService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly chamados: ChamadosService,
    private readonly notificacoes: NotificacoesService,
    private readonly auditoria: AuditoriaService,
    private readonly tempoReal: TempoReal,
  ) {}

  private exigirTi(u: UsuarioAutenticado) {
    if (!ehEquipeTi(u.perfil)) throw new ForbiddenException('Ação exclusiva da equipe de TI');
  }

  /** Quem é afetado vê: incidente da organização toda, ou do próprio cliente. */
  private visivel(i: Incidente, u: UsuarioAutenticado) {
    return ehEquipeTi(u.perfil) || !i.clienteId || i.clienteId === u.clienteId;
  }

  private escopo(u: UsuarioAutenticado) {
    if (ehEquipeTi(u.perfil)) return undefined;
    return u.clienteId ? or(isNull(incidentes.clienteId), eq(incidentes.clienteId, u.clienteId)) : isNull(incidentes.clienteId);
  }

  private async buscar(id: string, u: UsuarioAutenticado) {
    const i = await this.db.query.incidentes.findFirst({ where: eq(incidentes.id, id) });
    if (!i || !this.visivel(i, u)) throw new NotFoundException('Incidente não encontrado');
    return i;
  }

  async listar(u: UsuarioAutenticado, todos = false) {
    // Para quem não é da TI, resolvidos só dos últimos 7 dias
    const recentes = ehEquipeTi(u.perfil) && todos ? undefined : or(ne(incidentes.status, 'RESOLVIDO'), gt(incidentes.resolvidoEm, sql`now() - interval '7 days'`));
    return this.db
      .select({
        id: incidentes.id,
        titulo: incidentes.titulo,
        status: incidentes.status,
        criticidade: incidentes.criticidade,
        clienteId: incidentes.clienteId,
        cliente: clientes.nome,
        criadoEm: incidentes.criadoEm,
        atualizadoEm: incidentes.atualizadoEm,
        resolvidoEm: incidentes.resolvidoEm,
        chamados: sql<number>`(select count(*)::int from ${chamados} c where c.incidente_id = ${incidentes.id})`,
      })
      .from(incidentes)
      .leftJoin(clientes, eq(clientes.id, incidentes.clienteId))
      .where(and(this.escopo(u), recentes))
      .orderBy(sql`${incidentes.status} = 'RESOLVIDO'`, desc(incidentes.criadoEm))
      .limit(200);
  }

  /** Para o aviso no topo de todas as telas. */
  async ativos(u: UsuarioAutenticado) {
    const lista = await this.db
      .select({ id: incidentes.id, titulo: incidentes.titulo, status: incidentes.status, criticidade: incidentes.criticidade, atualizadoEm: incidentes.atualizadoEm })
      .from(incidentes)
      .where(and(this.escopo(u), ne(incidentes.status, 'RESOLVIDO')))
      .orderBy(desc(incidentes.criadoEm));
    return lista;
  }

  async detalhe(id: string, u: UsuarioAutenticado) {
    const i = await this.db.query.incidentes.findFirst({
      where: eq(incidentes.id, id),
      with: {
        cliente: { columns: { id: true, nome: true } },
        abertoPor: { columns: { id: true, nome: true } },
        atualizacoes: { orderBy: desc(incidenteAtualizacoes.criadoEm), with: { autor: { columns: { id: true, nome: true } } } },
      },
    });
    if (!i || !this.visivel(i, u)) throw new NotFoundException('Incidente não encontrado');
    const ti = ehEquipeTi(u.perfil);

    const ligados = await this.db
      .select({
        id: chamados.id,
        numero: chamados.numero,
        titulo: chamados.titulo,
        status: chamados.status,
        criadoEm: chamados.criadoEm,
        solicitanteId: chamados.solicitanteId,
        solicitante: usuarios.nome,
      })
      .from(chamados)
      .leftJoin(usuarios, eq(usuarios.id, chamados.solicitanteId))
      .where(eq(chamados.incidenteId, id))
      .orderBy(asc(chamados.numero));
    const meu = ligados.find((c) => c.solicitanteId === u.id);
    return {
      ...i,
      totalAfetados: new Set(ligados.map((c) => c.solicitanteId)).size,
      // Só a TI vê a lista de chamados e de quem abriu
      chamados: ti ? ligados : [],
      meuChamado: meu ? { id: meu.id, numero: meu.numero, status: meu.status } : null,
    };
  }

  async criar(dto: CriarIncidenteDto, u: UsuarioAutenticado) {
    this.exigirTi(u);
    if (dto.clienteId && !(await this.db.query.clientes.findFirst({ where: eq(clientes.id, dto.clienteId) }))) {
      throw new BadRequestException('Cliente inválido');
    }
    const [i] = await this.db
      .insert(incidentes)
      .values({
        titulo: dto.titulo.trim(),
        descricao: dto.descricao.trim(),
        criticidade: dto.criticidade ?? 'ALTA',
        clienteId: dto.clienteId ?? null,
        abertoPorId: u.id,
      })
      .returning();
    await this.db.insert(incidenteAtualizacoes).values({ incidenteId: i.id, autorId: u.id, status: 'INVESTIGANDO', texto: i.descricao });
    if (dto.chamadoIds?.length) await this.ligar(i, dto.chamadoIds, u);
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: 'CRIAR',
      entidade: 'Incidente',
      entidadeId: i.id,
      descricao: `Abriu o incidente "${i.titulo}"`,
    });
    this.tempoReal.paraAmbiente('incidentes:alterados', { id: i.id });
    return this.detalhe(i.id, u);
  }

  async editar(id: string, dto: Partial<Pick<CriarIncidenteDto, 'titulo' | 'descricao' | 'criticidade'>>, u: UsuarioAutenticado) {
    this.exigirTi(u);
    await this.buscar(id, u);
    await this.db
      .update(incidentes)
      .set({ titulo: dto.titulo?.trim(), descricao: dto.descricao?.trim(), criticidade: dto.criticidade })
      .where(eq(incidentes.id, id));
    this.tempoReal.paraAmbiente('incidentes:alterados', { id });
    return this.detalhe(id, u);
  }

  /** Nova atualização (e mudança de situação). Avisa quem tem chamado ligado. */
  async atualizar(id: string, dto: AtualizarIncidenteDto, u: UsuarioAutenticado) {
    this.exigirTi(u);
    const i = await this.buscar(id, u);
    if (i.status === 'RESOLVIDO' && dto.status !== undefined && dto.status !== 'RESOLVIDO') {
      // reabrir é permitido: o problema voltou
    } else if (i.status === 'RESOLVIDO' && (dto.status === undefined || dto.status === 'RESOLVIDO')) {
      throw new BadRequestException('Incidente resolvido. Para reabrir, mude a situação.');
    }
    const status = dto.status ?? i.status;
    const texto = dto.texto.trim();
    await this.db.insert(incidenteAtualizacoes).values({ incidenteId: id, autorId: u.id, status, texto });
    await this.db
      .update(incidentes)
      .set({ status, resolvidoEm: status === 'RESOLVIDO' ? new Date() : null })
      .where(eq(incidentes.id, id));

    const abertos = await this.db
      .select({ id: chamados.id, solicitanteId: chamados.solicitanteId })
      .from(chamados)
      .where(and(eq(chamados.incidenteId, id), inArray(chamados.status, [...STATUS_ABERTOS_CHAMADO])));

    if (status === 'RESOLVIDO' && dto.resolverChamados !== false) {
      // Cada chamado passa pelo fluxo normal: solução registrada, solicitante avisado para confirmar
      for (const c of abertos) {
        await this.chamados.alterarStatus(c.id, { status: 'RESOLVIDO', texto: `Resolvido junto com o incidente "${i.titulo}": ${texto}` }, u);
        this.tempoReal.paraChamado(c.id, 'chamado:atualizado', { id: c.id });
      }
    } else if (abertos.length) {
      await this.db.insert(interacoes).values(
        abertos.map((c) => ({
          chamadoId: c.id,
          autorId: u.id,
          tipo: 'SISTEMA' as const,
          texto: `Atualização do incidente "${i.titulo}" (${NOMES_STATUS_INCIDENTE[status]}): ${texto}`,
        })),
      );
      await this.notificacoes.notificar(
        abertos.map((c) => c.solicitanteId),
        { titulo: `${i.titulo}: ${NOMES_STATUS_INCIDENTE[status].toLowerCase()}`, texto, link: `/incidentes/${id}` },
        u.id,
      );
      abertos.forEach((c) => this.tempoReal.paraChamado(c.id, 'chamado:atualizado', { id: c.id }));
    }

    if (status === 'RESOLVIDO' || i.status === 'RESOLVIDO') {
      await this.auditoria.registrar({
        usuarioId: u.id,
        acao: 'ATUALIZAR',
        entidade: 'Incidente',
        entidadeId: id,
        descricao: `${status === 'RESOLVIDO' ? 'Resolveu' : 'Reabriu'} o incidente "${i.titulo}"${status === 'RESOLVIDO' && dto.resolverChamados !== false && abertos.length ? ` e ${abertos.length} chamado(s) ligado(s)` : ''}`,
      });
    }
    this.tempoReal.paraAmbiente('incidentes:alterados', { id });
    this.tempoReal.paraEquipeTi('chamados:alterados', {});
    return this.detalhe(id, u);
  }

  async vincular(id: string, chamadoIds: string[], u: UsuarioAutenticado) {
    this.exigirTi(u);
    const i = await this.buscar(id, u);
    await this.ligar(i, chamadoIds, u);
    this.tempoReal.paraAmbiente('incidentes:alterados', { id });
    return this.detalhe(id, u);
  }

  private async ligar(i: Incidente, chamadoIds: string[], u: UsuarioAutenticado) {
    const ids = [...new Set(chamadoIds)];
    const lista = await this.db
      .select({ id: chamados.id, clienteId: chamados.clienteId, incidenteId: chamados.incidenteId, numero: chamados.numero })
      .from(chamados)
      .where(inArray(chamados.id, ids));
    if (lista.length !== ids.length) throw new BadRequestException('Chamado não encontrado');
    if (i.clienteId && lista.some((c) => c.clienteId !== i.clienteId)) {
      throw new BadRequestException('Só dá para ligar chamados do cliente afetado');
    }
    const novos = lista.filter((c) => c.incidenteId !== i.id);
    if (!novos.length) return;
    await this.db.update(chamados).set({ incidenteId: i.id }).where(inArray(chamados.id, novos.map((c) => c.id)));
    await this.db.insert(interacoes).values(
      novos.map((c) => ({ chamadoId: c.id, autorId: u.id, tipo: 'SISTEMA' as const, texto: `Ligado ao incidente "${i.titulo}"` })),
    );
    novos.forEach((c) => this.tempoReal.paraChamado(c.id, 'chamado:atualizado', { id: c.id }));
  }

  async desvincular(id: string, chamadoId: string, u: UsuarioAutenticado) {
    this.exigirTi(u);
    const i = await this.buscar(id, u);
    const r = await this.db
      .update(chamados)
      .set({ incidenteId: null })
      .where(and(eq(chamados.id, chamadoId), eq(chamados.incidenteId, id)))
      .returning({ id: chamados.id });
    if (r.length) {
      await this.db.insert(interacoes).values({ chamadoId, autorId: u.id, tipo: 'SISTEMA', texto: `Desligado do incidente "${i.titulo}"` });
      this.tempoReal.paraChamado(chamadoId, 'chamado:atualizado', { id: chamadoId });
    }
    this.tempoReal.paraAmbiente('incidentes:alterados', { id });
    return this.detalhe(id, u);
  }

  /** "Isso me afeta": abre (ou devolve) o chamado da pessoa já ligado ao incidente. */
  async meAfeta(id: string, u: UsuarioAutenticado) {
    const i = await this.buscar(id, u);
    if (i.status === 'RESOLVIDO') throw new BadRequestException('Este incidente já foi resolvido');
    const existente = await this.db.query.chamados.findFirst({
      where: and(
        eq(chamados.incidenteId, id),
        eq(chamados.solicitanteId, u.id),
        notInArray(chamados.status, ['CANCELADO', 'FECHADO']),
      ),
      columns: { id: true, numero: true },
    });
    if (existente) return { ...existente, jaExistia: true };

    const novo = (await this.chamados.criar(
      {
        titulo: i.titulo.slice(0, 120),
        descricao: `Também fui afetado por este problema (incidente informado pela TI).\n\n${i.descricao}`.slice(0, 5000),
        criticidade: i.criticidade,
        tentouReiniciar: 'NAO_SE_APLICA',
      },
      u,
    )) as { id: string; numero: number };
    await this.db.update(chamados).set({ incidenteId: id }).where(eq(chamados.id, novo.id));
    await this.db.insert(interacoes).values({ chamadoId: novo.id, autorId: u.id, tipo: 'SISTEMA', texto: `Ligado ao incidente "${i.titulo}"` });
    this.tempoReal.paraAmbiente('incidentes:alterados', { id });
    this.tempoReal.paraEquipeTi('chamados:alterados', { id: novo.id });
    return { id: novo.id, numero: novo.numero, jaExistia: false };
  }
}

@Controller('incidentes')
export class IncidentesController {
  constructor(private readonly incidentes: IncidentesService) {}

  @Get()
  listar(@UsuarioAtual() u: UsuarioAutenticado, @Query('todos') todos?: string) {
    return this.incidentes.listar(u, todos === '1');
  }

  @Get('ativos')
  ativos(@UsuarioAtual() u: UsuarioAutenticado) {
    return this.incidentes.ativos(u);
  }

  @Post()
  criar(@Body() dto: CriarIncidenteDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.incidentes.criar(dto, u);
  }

  @Get(':id')
  detalhe(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.incidentes.detalhe(id, u);
  }

  @Patch(':id')
  editar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EditarIncidenteDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.incidentes.editar(id, dto, u);
  }

  @Post(':id/atualizacoes')
  atualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AtualizarIncidenteDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.incidentes.atualizar(id, dto, u);
  }

  @Post(':id/chamados')
  vincular(@Param('id', ParseUUIDPipe) id: string, @Body() dto: VincularDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.incidentes.vincular(id, dto.chamadoIds, u);
  }

  @Delete(':id/chamados/:chamadoId')
  desvincular(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('chamadoId', ParseUUIDPipe) chamadoId: string,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.incidentes.desvincular(id, chamadoId, u);
  }

  @Post(':id/me-afeta')
  meAfeta(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.incidentes.meAfeta(id, u);
  }
}

@Module({
  imports: [ChamadosModule, NotificacoesModule, AuditoriaModule],
  controllers: [IncidentesController],
  providers: [IncidentesService],
})
export class IncidentesModule {}
