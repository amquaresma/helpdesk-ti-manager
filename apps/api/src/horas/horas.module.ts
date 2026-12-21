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
import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { and, asc, desc, eq, gte, inArray, lte, or, isNull, sql } from 'drizzle-orm';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { ClientesModule } from '../clientes/clientes.module';
import { ClientesService } from '../clientes/clientes.service';
import { hoje, limitesDoMes, mesAtual } from '../common/datas';
import { Perfis, UsuarioAtual } from '../common/decorators';
import { ehEquipeTi, PERFIS_EQUIPE_TI, UsuarioAutenticado } from '../common/tipos';
import { ambienteAtual } from '../db/contexto';
import { Db, InjectDb } from '../db/db.module';
import { ambientes, apontamentos, chamados, clientes, contratoClienteAvisos, contratosCliente, usuarios } from '../db/schema';
import { NotificacoesModule, NotificacoesService } from '../notificacoes/notificacoes.module';

const GESTAO = ['ADMIN', 'GESTOR_TI'] as const;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

export class ApontamentoDto {
  @IsOptional() @IsUUID() chamadoId?: string | null;
  @IsOptional() @IsUUID() clienteId?: string;
  @IsOptional() @IsUUID() tecnicoId?: string;
  @IsOptional() @IsDateString({ strict: true }) data?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(1440) minutos: number;
  @IsString() @MinLength(3) @MaxLength(1000) descricao: string;
  @IsOptional() @IsBoolean() faturavel?: boolean;
}

export class AtualizarApontamentoDto {
  @IsOptional() @IsDateString({ strict: true }) data?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1440) minutos?: number;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(1000) descricao?: string;
  @IsOptional() @IsBoolean() faturavel?: boolean;
}

export class ContratoClienteDto {
  @IsUUID() clienteId: string;
  @IsString() @MinLength(2) @MaxLength(120) nome: string;
  @Type(() => Number) @IsInt() @Min(0) @Max(100_000) minutosMensais: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) valorMensal?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) valorHoraExcedente?: number | null;
  @IsDateString({ strict: true }) inicio: string;
  @IsOptional() @IsDateString({ strict: true }) fim?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) observacoes?: string | null;
}

export class AtualizarContratoClienteDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) nome?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100_000) minutosMensais?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) valorMensal?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) valorHoraExcedente?: number | null;
  @IsOptional() @IsDateString({ strict: true }) inicio?: string;
  @IsOptional() @IsDateString({ strict: true }) fim?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) observacoes?: string | null;
}

/**
 * Horas trabalhadas.
 *  - Em qualquer modo: a TI registra o tempo gasto (em chamado ou avulso) e vê o esforço da equipe.
 *  - No MSP: pacote mensal por cliente, saldo do mês, aviso em 80% e 100% e relatório para a cobrança.
 */
@Injectable()
export class HorasService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly clientes: ClientesService,
    private readonly notificacoes: NotificacoesService,
    private readonly auditoria: AuditoriaService,
  ) {}

  private gestao(u: UsuarioAutenticado) {
    return u.perfil === 'ADMIN' || u.perfil === 'GESTOR_TI';
  }

  private async exigirMsp() {
    const a = await this.db.query.ambientes.findFirst({ where: eq(ambientes.id, ambienteAtual()), columns: { modo: true } });
    if (a?.modo !== 'MSP') throw new BadRequestException('Pacotes de horas por cliente existem só no modo MSP');
  }

  // ---------------- apontamentos ----------------

  async listar(f: { de?: string; ate?: string; clienteId?: string; tecnicoId?: string; chamadoId?: string }) {
    const linhas = await this.db
      .select({
        id: apontamentos.id,
        data: apontamentos.data,
        minutos: apontamentos.minutos,
        descricao: apontamentos.descricao,
        faturavel: apontamentos.faturavel,
        criadoEm: apontamentos.criadoEm,
        tecnicoId: apontamentos.tecnicoId,
        tecnico: usuarios.nome,
        clienteId: apontamentos.clienteId,
        cliente: clientes.nome,
        chamadoId: chamados.id,
        chamadoNumero: chamados.numero,
        chamadoTitulo: chamados.titulo,
      })
      .from(apontamentos)
      .innerJoin(usuarios, eq(usuarios.id, apontamentos.tecnicoId))
      .innerJoin(clientes, eq(clientes.id, apontamentos.clienteId))
      .leftJoin(chamados, eq(chamados.id, apontamentos.chamadoId))
      .where(
        and(
          f.de ? gte(apontamentos.data, f.de) : undefined,
          f.ate ? lte(apontamentos.data, f.ate) : undefined,
          f.clienteId ? eq(apontamentos.clienteId, f.clienteId) : undefined,
          f.tecnicoId ? eq(apontamentos.tecnicoId, f.tecnicoId) : undefined,
          f.chamadoId ? eq(apontamentos.chamadoId, f.chamadoId) : undefined,
        ),
      )
      .orderBy(desc(apontamentos.data), desc(apontamentos.criadoEm))
      .limit(2000);
    const total = linhas.reduce((s, l) => s + l.minutos, 0);
    const faturavel = linhas.filter((l) => l.faturavel).reduce((s, l) => s + l.minutos, 0);
    return { itens: linhas, totalMinutos: total, faturavelMinutos: faturavel };
  }

  async criar(dto: ApontamentoDto, u: UsuarioAutenticado) {
    const tecnicoId = dto.tecnicoId ?? u.id;
    if (tecnicoId !== u.id && !this.gestao(u)) throw new ForbiddenException('Você só registra as suas horas');
    const tecnico = await this.db.query.usuarios.findFirst({ where: eq(usuarios.id, tecnicoId) });
    if (!tecnico?.ativo || !ehEquipeTi(tecnico.perfil)) throw new BadRequestException('Horas são só da equipe de TI');

    let clienteId: string;
    if (dto.chamadoId) {
      const c = await this.db.query.chamados.findFirst({ where: eq(chamados.id, dto.chamadoId), columns: { clienteId: true } });
      if (!c) throw new BadRequestException('Chamado não encontrado');
      if (dto.clienteId && dto.clienteId !== c.clienteId) throw new BadRequestException('O cliente não é o do chamado');
      clienteId = c.clienteId;
    } else {
      clienteId = await this.clientes.resolverClienteId(dto.clienteId);
    }
    const data = dto.data ?? hoje();
    if (data > hoje()) throw new BadRequestException('Não dá para registrar horas no futuro');

    const [a] = await this.db
      .insert(apontamentos)
      .values({ chamadoId: dto.chamadoId ?? null, clienteId, tecnicoId, data, minutos: dto.minutos, descricao: dto.descricao.trim(), faturavel: dto.faturavel ?? true })
      .returning();
    await this.verificarSaldo(clienteId, data.slice(0, 7));
    return a;
  }

  private async buscarEditavel(id: string, u: UsuarioAutenticado) {
    const a = await this.db.query.apontamentos.findFirst({ where: eq(apontamentos.id, id) });
    if (!a) throw new NotFoundException('Registro não encontrado');
    if (a.tecnicoId !== u.id && !this.gestao(u)) throw new ForbiddenException('Você só altera as suas horas');
    return a;
  }

  async atualizar(id: string, dto: AtualizarApontamentoDto, u: UsuarioAutenticado) {
    const a = await this.buscarEditavel(id, u);
    if (dto.data && dto.data > hoje()) throw new BadRequestException('Não dá para registrar horas no futuro');
    const [n] = await this.db
      .update(apontamentos)
      .set({ data: dto.data, minutos: dto.minutos, descricao: dto.descricao?.trim(), faturavel: dto.faturavel })
      .where(eq(apontamentos.id, id))
      .returning();
    await this.verificarSaldo(a.clienteId, n.data.slice(0, 7));
    return n;
  }

  async remover(id: string, u: UsuarioAutenticado) {
    await this.buscarEditavel(id, u);
    await this.db.delete(apontamentos).where(eq(apontamentos.id, id));
    return { ok: true };
  }

  // ---------------- pacotes de horas (MSP) ----------------

  /** Contrato que vale para o cliente no mês (o que começou por último). */
  private async contratoDoMes(clienteId: string, mes: string) {
    const { de, ate } = limitesDoMes(mes);
    const [c] = await this.db
      .select()
      .from(contratosCliente)
      .where(
        and(
          eq(contratosCliente.clienteId, clienteId),
          lte(contratosCliente.inicio, ate),
          or(isNull(contratosCliente.fim), gte(contratosCliente.fim, de)),
        ),
      )
      .orderBy(desc(contratosCliente.inicio))
      .limit(1);
    return c;
  }

  private async usoDoMes(clienteIds: string[], mes: string) {
    if (!clienteIds.length) return new Map<string, { faturavel: number; naoFaturavel: number }>();
    const { de, ate } = limitesDoMes(mes);
    const r = await this.db
      .select({
        clienteId: apontamentos.clienteId,
        faturavel: sql<number>`coalesce(sum(${apontamentos.minutos}) filter (where ${apontamentos.faturavel}), 0)::int`,
        naoFaturavel: sql<number>`coalesce(sum(${apontamentos.minutos}) filter (where not ${apontamentos.faturavel}), 0)::int`,
      })
      .from(apontamentos)
      .where(and(inArray(apontamentos.clienteId, clienteIds), gte(apontamentos.data, de), lte(apontamentos.data, ate)))
      .groupBy(apontamentos.clienteId);
    return new Map(r.map((x) => [x.clienteId, { faturavel: x.faturavel, naoFaturavel: x.naoFaturavel }]));
  }

  private resumo(contrato: typeof contratosCliente.$inferSelect | undefined, uso: { faturavel: number; naoFaturavel: number }) {
    const contratado = contrato?.minutosMensais ?? 0;
    const excedente = Math.max(0, uso.faturavel - contratado);
    const valorHora = contrato?.valorHoraExcedente ? Number(contrato.valorHoraExcedente) : null;
    return {
      contratadoMinutos: contratado,
      usadoMinutos: uso.faturavel,
      naoFaturavelMinutos: uso.naoFaturavel,
      saldoMinutos: contratado - uso.faturavel,
      percentual: contratado ? Math.round((100 * uso.faturavel) / contratado) : null,
      excedenteMinutos: excedente,
      valorMensal: contrato?.valorMensal ? Number(contrato.valorMensal) : null,
      valorExcedente: valorHora !== null ? Math.round(((excedente / 60) * valorHora) * 100) / 100 : null,
    };
  }

  /** Aviso para a gestão quando o cliente passa de 80% e de 100% do pacote no mês (uma vez cada). */
  private async verificarSaldo(clienteId: string, mes: string) {
    const contrato = await this.contratoDoMes(clienteId, mes);
    if (!contrato || !contrato.minutosMensais) return;
    const uso = (await this.usoDoMes([clienteId], mes)).get(clienteId) ?? { faturavel: 0, naoFaturavel: 0 };
    const pct = (100 * uso.faturavel) / contrato.minutosMensais;
    const marcos = [80, 100].filter((m) => pct >= m);
    if (!marcos.length) return;
    const novos = await this.db
      .insert(contratoClienteAvisos)
      .values(marcos.map((marco) => ({ contratoId: contrato.id, mes, marco })))
      .onConflictDoNothing()
      .returning();
    if (!novos.length) return;
    const cliente = await this.db.query.clientes.findFirst({ where: eq(clientes.id, clienteId), columns: { nome: true } });
    const gestores = await this.db
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(and(eq(usuarios.ativo, true), inArray(usuarios.perfil, [...GESTAO])));
    const maior = Math.max(...novos.map((n) => n.marco));
    await this.notificacoes.notificar(
      gestores.map((g) => g.id),
      {
        titulo: maior >= 100 ? `${cliente?.nome} passou do pacote de horas do mês` : `${cliente?.nome} já usou ${Math.floor(pct)}% das horas do mês`,
        texto: `${(uso.faturavel / 60).toFixed(1)} h de ${(contrato.minutosMensais / 60).toFixed(1)} h em ${mes.slice(5)}/${mes.slice(0, 4)}.`,
        link: `/horas?mes=${mes}`,
      },
    );
  }

  async listarContratos() {
    await this.exigirMsp();
    const linhas = await this.db
      .select({ c: contratosCliente, cliente: clientes.nome })
      .from(contratosCliente)
      .innerJoin(clientes, eq(clientes.id, contratosCliente.clienteId))
      .orderBy(asc(clientes.nome), desc(contratosCliente.inicio));
    return linhas.map((l) => ({ ...l.c, cliente: l.cliente }));
  }

  private async validarSobreposicao(clienteId: string, inicio: string, fim: string | null, ignorar?: string) {
    const conflito = await this.db
      .select({ id: contratosCliente.id, nome: contratosCliente.nome })
      .from(contratosCliente)
      .where(
        and(
          eq(contratosCliente.clienteId, clienteId),
          ignorar ? sql`${contratosCliente.id} <> ${ignorar}` : undefined,
          fim ? lte(contratosCliente.inicio, fim) : undefined,
          or(isNull(contratosCliente.fim), gte(contratosCliente.fim, inicio)),
        ),
      )
      .limit(1);
    if (conflito.length) throw new BadRequestException(`Período se sobrepõe ao pacote "${conflito[0].nome}" deste cliente`);
  }

  async criarContrato(dto: ContratoClienteDto, u: UsuarioAutenticado) {
    await this.exigirMsp();
    const cl = await this.db.query.clientes.findFirst({ where: eq(clientes.id, dto.clienteId) });
    if (!cl) throw new BadRequestException('Cliente inválido');
    if (dto.fim && dto.fim < dto.inicio) throw new BadRequestException('O fim é antes do início');
    await this.validarSobreposicao(dto.clienteId, dto.inicio, dto.fim ?? null);
    const [c] = await this.db
      .insert(contratosCliente)
      .values({
        clienteId: dto.clienteId,
        nome: dto.nome.trim(),
        minutosMensais: dto.minutosMensais,
        valorMensal: dto.valorMensal == null ? null : String(dto.valorMensal),
        valorHoraExcedente: dto.valorHoraExcedente == null ? null : String(dto.valorHoraExcedente),
        inicio: dto.inicio,
        fim: dto.fim ?? null,
        observacoes: dto.observacoes?.trim() || null,
      })
      .returning();
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: 'CRIAR',
      entidade: 'PacoteHoras',
      entidadeId: c.id,
      descricao: `Criou o pacote "${c.nome}" de ${(c.minutosMensais / 60).toFixed(0)} h/mês para ${cl.nome}`,
    });
    return c;
  }

  async atualizarContrato(id: string, dto: AtualizarContratoClienteDto, u: UsuarioAutenticado) {
    await this.exigirMsp();
    const atual = await this.db.query.contratosCliente.findFirst({ where: eq(contratosCliente.id, id) });
    if (!atual) throw new NotFoundException('Pacote não encontrado');
    const inicio = dto.inicio ?? atual.inicio;
    const fim = dto.fim !== undefined ? dto.fim : atual.fim;
    if (fim && fim < inicio) throw new BadRequestException('O fim é antes do início');
    await this.validarSobreposicao(atual.clienteId, inicio, fim, id);
    const [c] = await this.db
      .update(contratosCliente)
      .set({
        nome: dto.nome?.trim(),
        minutosMensais: dto.minutosMensais,
        valorMensal: dto.valorMensal === undefined ? undefined : dto.valorMensal === null ? null : String(dto.valorMensal),
        valorHoraExcedente: dto.valorHoraExcedente === undefined ? undefined : dto.valorHoraExcedente === null ? null : String(dto.valorHoraExcedente),
        inicio: dto.inicio,
        fim: dto.fim,
        observacoes: dto.observacoes === undefined ? undefined : dto.observacoes?.trim() || null,
      })
      .where(eq(contratosCliente.id, id))
      .returning();
    await this.auditoria.registrar({ usuarioId: u.id, acao: 'ATUALIZAR', entidade: 'PacoteHoras', entidadeId: id, descricao: `Alterou o pacote "${c.nome}"`, dados: dto });
    return c;
  }

  /** Saldo do mês de todos os clientes com pacote. */
  async saldo(mes: string) {
    await this.exigirMsp();
    const { de, ate } = limitesDoMes(mes);
    const vigentes = await this.db
      .select({ c: contratosCliente, cliente: clientes.nome })
      .from(contratosCliente)
      .innerJoin(clientes, eq(clientes.id, contratosCliente.clienteId))
      .where(and(lte(contratosCliente.inicio, ate), or(isNull(contratosCliente.fim), gte(contratosCliente.fim, de))))
      .orderBy(asc(clientes.nome), desc(contratosCliente.inicio));
    // um por cliente (o mais recente)
    const porCliente = new Map<string, (typeof vigentes)[number]>();
    for (const v of vigentes) if (!porCliente.has(v.c.clienteId)) porCliente.set(v.c.clienteId, v);
    const usos = await this.usoDoMes([...porCliente.keys()], mes);
    return [...porCliente.values()].map((v) => ({
      clienteId: v.c.clienteId,
      cliente: v.cliente,
      contrato: { id: v.c.id, nome: v.c.nome },
      ...this.resumo(v.c, usos.get(v.c.clienteId) ?? { faturavel: 0, naoFaturavel: 0 }),
    }));
  }

  /** Relatório do mês de um cliente, para mandar junto com a cobrança. */
  async relatorio(clienteId: string, mes: string) {
    const cliente = await this.db.query.clientes.findFirst({ where: eq(clientes.id, clienteId) });
    if (!cliente) throw new NotFoundException('Cliente não encontrado');
    const { de, ate } = limitesDoMes(mes);
    const contrato = await this.contratoDoMes(clienteId, mes);
    const { itens } = await this.listar({ clienteId, de, ate });
    const uso = { faturavel: itens.filter((i) => i.faturavel).reduce((s, i) => s + i.minutos, 0), naoFaturavel: itens.filter((i) => !i.faturavel).reduce((s, i) => s + i.minutos, 0) };
    const inicio = new Date(`${de}T00:00:00-03:00`);
    const fim = new Date(`${ate}T23:59:59.999-03:00`);
    const [ch] = await this.db
      .select({
        abertos: sql<number>`count(*) filter (where ${chamados.criadoEm} between ${inicio} and ${fim})::int`,
        resolvidos: sql<number>`count(*) filter (where ${chamados.resolvidoEm} between ${inicio} and ${fim})::int`,
        emAberto: sql<number>`count(*) filter (where ${chamados.status} in ('ABERTO','EM_ATENDIMENTO','AGUARDANDO_SOLICITANTE'))::int`,
      })
      .from(chamados)
      .where(eq(chamados.clienteId, clienteId));
    const porTecnico = new Map<string, number>();
    for (const i of itens) porTecnico.set(i.tecnico, (porTecnico.get(i.tecnico) ?? 0) + i.minutos);
    return {
      cliente: { id: cliente.id, nome: cliente.nome, documento: cliente.documento },
      mes,
      contrato: contrato ? { id: contrato.id, nome: contrato.nome } : null,
      ...this.resumo(contrato, uso),
      chamados: ch,
      porTecnico: [...porTecnico.entries()].map(([tecnico, minutos]) => ({ tecnico, minutos })).sort((a, b) => b.minutos - a.minutos),
      itens: [...itens].sort((a, b) => a.data.localeCompare(b.data)),
    };
  }
}

@Controller()
@Perfis(...PERFIS_EQUIPE_TI)
export class HorasController {
  constructor(private readonly horas: HorasService) {}

  @Get('apontamentos')
  listar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Query('de') de?: string,
    @Query('ate') ate?: string,
    @Query('cliente') clienteId?: string,
    @Query('tecnico') tecnicoId?: string,
    @Query('chamado') chamadoId?: string,
  ) {
    const data = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);
    const uuid = (d?: string) => (d && /^[0-9a-f-]{36}$/i.test(d) ? d : undefined);
    // Técnico vê as próprias horas; a gestão vê de todos
    const tecnico = u.perfil === 'TECNICO' && !chamadoId ? u.id : uuid(tecnicoId);
    return this.horas.listar({ de: data(de), ate: data(ate), clienteId: uuid(clienteId), tecnicoId: tecnico, chamadoId: uuid(chamadoId) });
  }

  @Post('apontamentos')
  criar(@Body() dto: ApontamentoDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.horas.criar(dto, u);
  }

  @Patch('apontamentos/:id')
  atualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AtualizarApontamentoDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.horas.atualizar(id, dto, u);
  }

  @Delete('apontamentos/:id')
  remover(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.horas.remover(id, u);
  }

  @Get('horas/pacotes')
  @Perfis(...GESTAO)
  pacotes() {
    return this.horas.listarContratos();
  }

  @Post('horas/pacotes')
  @Perfis(...GESTAO)
  criarPacote(@Body() dto: ContratoClienteDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.horas.criarContrato(dto, u);
  }

  @Patch('horas/pacotes/:id')
  @Perfis(...GESTAO)
  atualizarPacote(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AtualizarContratoClienteDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.horas.atualizarContrato(id, dto, u);
  }

  @Get('horas/saldo')
  @Perfis(...GESTAO)
  saldo(@Query('mes') mes?: string) {
    return this.horas.saldo(mes && MES.test(mes) ? mes : mesAtual());
  }

  @Get('horas/relatorio/:clienteId')
  @Perfis(...GESTAO)
  relatorio(@Param('clienteId', ParseUUIDPipe) clienteId: string, @Query('mes') mes?: string) {
    return this.horas.relatorio(clienteId, mes && MES.test(mes) ? mes : mesAtual());
  }
}

@Module({
  imports: [ClientesModule, NotificacoesModule, AuditoriaModule],
  controllers: [HorasController],
  providers: [HorasService],
})
export class HorasModule {}
