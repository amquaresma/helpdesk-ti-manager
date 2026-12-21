import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsBoolean, IsDate, IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { and, asc, desc, eq, gt, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { UsuarioAtual } from '../common/decorators';
import { PERFIS_EQUIPE_TI, UsuarioAutenticado } from '../common/tipos';
import { Db, InjectDb } from '../db/db.module';
import {
  alcanceComunicado,
  clientes,
  comunicadoLeituras,
  comunicados,
  importanciaComunicado,
  setores,
  unidades,
  usuarios,
} from '../db/schema';
import { NotificacoesModule, NotificacoesService } from '../notificacoes/notificacoes.module';
import { TempoReal } from '../tempo-real/tempo-real.service';

type Alcance = (typeof alcanceComunicado.enumValues)[number];
type Comunicado = typeof comunicados.$inferSelect;

export class CriarComunicadoDto {
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  titulo: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20000)
  conteudo: string;

  @IsOptional()
  @IsEnum(importanciaComunicado.enumValues)
  importancia?: (typeof importanciaComunicado.enumValues)[number];

  @IsEnum(alcanceComunicado.enumValues)
  alcance: Alcance;

  @IsOptional()
  @IsUUID()
  clienteId?: string;

  @IsOptional()
  @IsUUID()
  unidadeId?: string;

  @IsOptional()
  @IsUUID()
  setorId?: string;

  @IsOptional()
  @IsBoolean()
  exigeConfirmacao?: boolean;

  @IsOptional()
  @IsBoolean()
  fixado?: boolean;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  expiraEm?: Date;
}

const NOMES_ALCANCE: Record<Alcance, string> = {
  TODOS: 'todos',
  EQUIPE_TI: 'a equipe de TI',
  CLIENTE: 'a organização',
  UNIDADE: 'a unidade',
  SETOR: 'o setor',
};

/**
 * Comunicados oficiais com confirmação de leitura.
 * Publica: ADMIN e Gestor de TI (para qualquer público); Gestor (só para a própria organização,
 * unidade ou setor dela). Os destinatários são fixados na publicação.
 */
@Injectable()
export class ComunicadosService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly notificacoes: NotificacoesService,
    private readonly auditoria: AuditoriaService,
    private readonly tempoReal: TempoReal,
  ) {}

  private podePublicar(u: UsuarioAutenticado) {
    return u.perfil === 'ADMIN' || u.perfil === 'GESTOR_TI' || u.perfil === 'GESTOR';
  }

  /** Pode ver o relatório, cancelar e lembrar. */
  private gerencia(c: Comunicado, u: UsuarioAutenticado) {
    if (c.autorId === u.id) return true;
    if (u.perfil === 'ADMIN' || u.perfil === 'GESTOR_TI') return true;
    return u.perfil === 'GESTOR' && !!c.clienteId && c.clienteId === u.clienteId;
  }

  /** Confere o público e devolve quem vai receber, e de qual cliente o comunicado é. */
  private async resolverPublico(dto: CriarComunicadoDto, u: UsuarioAutenticado) {
    const gestor = u.perfil === 'GESTOR';
    let clienteId: string | null = null;
    let unidadeId: string | null = null;
    let setorId: string | null = null;

    switch (dto.alcance) {
      case 'TODOS':
      case 'EQUIPE_TI':
        if (gestor) throw new ForbiddenException('Você só pode publicar para a sua organização');
        break;
      case 'CLIENTE': {
        clienteId = dto.clienteId ?? (gestor ? u.clienteId : await this.clientePrincipal());
        if (!clienteId) throw new BadRequestException('Escolha a organização');
        break;
      }
      case 'UNIDADE': {
        const un = dto.unidadeId && (await this.db.query.unidades.findFirst({ where: eq(unidades.id, dto.unidadeId) }));
        if (!un) throw new BadRequestException('Escolha a unidade');
        unidadeId = un.id;
        clienteId = un.clienteId;
        break;
      }
      case 'SETOR': {
        const se = dto.setorId && (await this.db.query.setores.findFirst({ where: eq(setores.id, dto.setorId), with: { unidade: true } }));
        if (!se) throw new BadRequestException('Escolha o setor');
        setorId = se.id;
        clienteId = se.unidade.clienteId;
        break;
      }
    }
    if (gestor && clienteId !== u.clienteId) throw new ForbiddenException('Você só pode publicar para a sua organização');
    if (clienteId && !(await this.db.query.clientes.findFirst({ where: eq(clientes.id, clienteId) }))) {
      throw new BadRequestException('Organização inválida');
    }

    const filtro =
      dto.alcance === 'TODOS'
        ? undefined
        : dto.alcance === 'EQUIPE_TI'
          ? inArray(usuarios.perfil, PERFIS_EQUIPE_TI)
          : dto.alcance === 'CLIENTE'
            ? eq(usuarios.clienteId, clienteId!)
            : dto.alcance === 'SETOR'
              ? eq(usuarios.setorId, setorId!)
              : inArray(usuarios.setorId, this.db.select({ id: setores.id }).from(setores).where(eq(setores.unidadeId, unidadeId!)));
    const destinatarios = await this.db
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(and(eq(usuarios.ativo, true), ne(usuarios.id, u.id), filtro));
    return { clienteId, unidadeId, setorId, destinatarios: destinatarios.map((d) => d.id) };
  }

  private async clientePrincipal() {
    const c = await this.db.query.clientes.findFirst({ where: eq(clientes.principal, true), columns: { id: true } });
    return c?.id ?? null;
  }

  async criar(dto: CriarComunicadoDto, u: UsuarioAutenticado) {
    if (!this.podePublicar(u)) throw new ForbiddenException('Você não pode publicar comunicados');
    if (dto.expiraEm && dto.expiraEm <= new Date()) throw new BadRequestException('A data de expiração já passou');
    const publico = await this.resolverPublico(dto, u);
    if (!publico.destinatarios.length) throw new BadRequestException('Ninguém ativo nesse público');

    const [c] = await this.db
      .insert(comunicados)
      .values({
        titulo: dto.titulo.trim(),
        conteudo: dto.conteudo.trim(),
        importancia: dto.importancia ?? 'NORMAL',
        alcance: dto.alcance,
        clienteId: publico.clienteId,
        unidadeId: publico.unidadeId,
        setorId: publico.setorId,
        exigeConfirmacao: !!dto.exigeConfirmacao,
        fixado: !!dto.fixado,
        expiraEm: dto.expiraEm ?? null,
        autorId: u.id,
      })
      .returning();
    await this.db.insert(comunicadoLeituras).values(publico.destinatarios.map((usuarioId) => ({ comunicadoId: c.id, usuarioId })));

    const prefixo = c.importancia === 'URGENTE' ? 'Urgente: ' : c.exigeConfirmacao ? 'Confirme a leitura: ' : 'Comunicado: ';
    await this.notificacoes.notificar(publico.destinatarios, { titulo: prefixo + c.titulo, link: `/comunicados/${c.id}` });
    this.tempoReal.paraUsuarios(publico.destinatarios, 'comunicados:alterados', { id: c.id, importancia: c.importancia });
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: 'CRIAR',
      entidade: 'Comunicado',
      entidadeId: c.id,
      descricao: `Publicou o comunicado "${c.titulo}" para ${NOMES_ALCANCE[c.alcance]} (${publico.destinatarios.length} pessoas)`,
    });
    return this.detalhe(c.id, u);
  }

  /** Recebidos (e, para quem publica, os que gerencia), com os números de leitura. */
  async listar(u: UsuarioAutenticado) {
    const agora = new Date();
    const recebidos = await this.db
      .select({ c: comunicados, lidoEm: comunicadoLeituras.lidoEm, confirmadoEm: comunicadoLeituras.confirmadoEm, autor: usuarios.nome })
      .from(comunicadoLeituras)
      .innerJoin(comunicados, eq(comunicados.id, comunicadoLeituras.comunicadoId))
      .leftJoin(usuarios, eq(usuarios.id, comunicados.autorId))
      .where(and(eq(comunicadoLeituras.usuarioId, u.id), isNull(comunicados.canceladoEm)))
      .orderBy(desc(comunicados.fixado), desc(comunicados.publicadoEm))
      .limit(200);

    let gerenciados: unknown[] = [];
    if (this.podePublicar(u)) {
      const escopo =
        u.perfil === 'GESTOR' ? or(eq(comunicados.autorId, u.id), eq(comunicados.clienteId, u.clienteId!)) : undefined;
      const linhas = await this.db
        .select({
          c: comunicados,
          autor: usuarios.nome,
          total: sql<number>`(select count(*)::int from ${comunicadoLeituras} l where l.comunicado_id = ${comunicados.id})`,
          lidos: sql<number>`(select count(*)::int from ${comunicadoLeituras} l where l.comunicado_id = ${comunicados.id} and l.lido_em is not null)`,
          confirmados: sql<number>`(select count(*)::int from ${comunicadoLeituras} l where l.comunicado_id = ${comunicados.id} and l.confirmado_em is not null)`,
        })
        .from(comunicados)
        .leftJoin(usuarios, eq(usuarios.id, comunicados.autorId))
        .where(escopo)
        .orderBy(desc(comunicados.publicadoEm))
        .limit(200);
      gerenciados = linhas.map((l) => ({ ...this.formatar(l.c, agora), autorNome: l.autor, total: l.total, lidos: l.lidos, confirmados: l.confirmados }));
    }

    return {
      recebidos: recebidos.map((r) => ({ ...this.formatar(r.c, agora), autorNome: r.autor, lidoEm: r.lidoEm, confirmadoEm: r.confirmadoEm })),
      gerenciados,
    };
  }

  private formatar(c: Comunicado, agora = new Date()) {
    return {
      id: c.id,
      titulo: c.titulo,
      importancia: c.importancia,
      alcance: c.alcance,
      exigeConfirmacao: c.exigeConfirmacao,
      fixado: c.fixado,
      publicadoEm: c.publicadoEm,
      expiraEm: c.expiraEm,
      expirado: !!c.expiraEm && c.expiraEm <= agora,
      cancelado: !!c.canceladoEm,
    };
  }

  /** Para o aviso no topo: o que falta confirmar e os urgentes não lidos. */
  async pendentes(u: UsuarioAutenticado) {
    const agora = new Date();
    return this.db
      .select({
        id: comunicados.id,
        titulo: comunicados.titulo,
        importancia: comunicados.importancia,
        exigeConfirmacao: comunicados.exigeConfirmacao,
      })
      .from(comunicadoLeituras)
      .innerJoin(comunicados, eq(comunicados.id, comunicadoLeituras.comunicadoId))
      .where(
        and(
          eq(comunicadoLeituras.usuarioId, u.id),
          isNull(comunicados.canceladoEm),
          or(isNull(comunicados.expiraEm), gt(comunicados.expiraEm, agora)),
          or(
            and(eq(comunicados.exigeConfirmacao, true), isNull(comunicadoLeituras.confirmadoEm)),
            and(eq(comunicados.importancia, 'URGENTE'), isNull(comunicadoLeituras.lidoEm)),
          ),
        ),
      )
      .orderBy(asc(comunicados.publicadoEm));
  }

  /** Abrir marca como lido. */
  async detalhe(id: string, u: UsuarioAutenticado) {
    const c = await this.db.query.comunicados.findFirst({
      where: eq(comunicados.id, id),
      with: {
        autor: { columns: { id: true, nome: true, cargo: true } },
        cliente: { columns: { id: true, nome: true } },
        unidade: { columns: { id: true, nome: true } },
        setor: { columns: { id: true, nome: true } },
      },
    });
    if (!c) throw new NotFoundException('Comunicado não encontrado');
    const leitura = await this.db.query.comunicadoLeituras.findFirst({
      where: and(eq(comunicadoLeituras.comunicadoId, id), eq(comunicadoLeituras.usuarioId, u.id)),
    });
    const gerencia = this.gerencia(c, u);
    if ((!leitura || c.canceladoEm) && !gerencia) throw new NotFoundException('Comunicado não encontrado');

    let lidoEm = leitura?.lidoEm ?? null;
    if (leitura && !lidoEm && !c.canceladoEm) {
      lidoEm = new Date();
      await this.db
        .update(comunicadoLeituras)
        .set({ lidoEm })
        .where(and(eq(comunicadoLeituras.comunicadoId, id), eq(comunicadoLeituras.usuarioId, u.id)));
      if (c.importancia === 'URGENTE') this.tempoReal.paraUsuarios([u.id], 'comunicados:alterados', { id });
    }
    return {
      ...this.formatar(c),
      conteudo: c.conteudo,
      autor: c.autor,
      cliente: c.cliente,
      unidade: c.unidade,
      setor: c.setor,
      souDestinatario: !!leitura,
      lidoEm,
      confirmadoEm: leitura?.confirmadoEm ?? null,
      gerencia,
    };
  }

  async confirmar(id: string, u: UsuarioAutenticado) {
    const c = await this.db.query.comunicados.findFirst({ where: eq(comunicados.id, id) });
    const leitura =
      c &&
      (await this.db.query.comunicadoLeituras.findFirst({
        where: and(eq(comunicadoLeituras.comunicadoId, id), eq(comunicadoLeituras.usuarioId, u.id)),
      }));
    if (!c || !leitura || c.canceladoEm) throw new NotFoundException('Comunicado não encontrado');
    if (!c.exigeConfirmacao) throw new BadRequestException('Este comunicado não pede confirmação');
    if (leitura.confirmadoEm) return { confirmadoEm: leitura.confirmadoEm };
    const agora = new Date();
    await this.db
      .update(comunicadoLeituras)
      .set({ confirmadoEm: agora, lidoEm: leitura.lidoEm ?? agora })
      .where(and(eq(comunicadoLeituras.comunicadoId, id), eq(comunicadoLeituras.usuarioId, u.id)));
    this.tempoReal.paraUsuarios([u.id, c.autorId], 'comunicados:alterados', { id });
    return { confirmadoEm: agora };
  }

  /** Quem leu e quem confirmou. */
  async relatorio(id: string, u: UsuarioAutenticado) {
    const c = await this.db.query.comunicados.findFirst({ where: eq(comunicados.id, id) });
    if (!c || !this.gerencia(c, u)) throw new NotFoundException('Comunicado não encontrado');
    return this.db
      .select({
        id: usuarios.id,
        nome: usuarios.nome,
        email: usuarios.email,
        cargo: usuarios.cargo,
        setor: setores.nome,
        lidoEm: comunicadoLeituras.lidoEm,
        confirmadoEm: comunicadoLeituras.confirmadoEm,
      })
      .from(comunicadoLeituras)
      .innerJoin(usuarios, eq(usuarios.id, comunicadoLeituras.usuarioId))
      .leftJoin(setores, eq(setores.id, usuarios.setorId))
      .where(eq(comunicadoLeituras.comunicadoId, id))
      .orderBy(sql`${comunicadoLeituras.confirmadoEm} nulls first`, sql`${comunicadoLeituras.lidoEm} nulls first`, asc(usuarios.nome));
  }

  /** Avisa de novo quem ainda não leu (ou não confirmou). */
  async lembrar(id: string, u: UsuarioAutenticado) {
    const c = await this.db.query.comunicados.findFirst({ where: eq(comunicados.id, id) });
    if (!c || !this.gerencia(c, u) || c.canceladoEm) throw new NotFoundException('Comunicado não encontrado');
    const faltam = await this.db
      .select({ id: comunicadoLeituras.usuarioId })
      .from(comunicadoLeituras)
      .innerJoin(usuarios, eq(usuarios.id, comunicadoLeituras.usuarioId))
      .where(
        and(
          eq(comunicadoLeituras.comunicadoId, id),
          eq(usuarios.ativo, true),
          c.exigeConfirmacao ? isNull(comunicadoLeituras.confirmadoEm) : isNull(comunicadoLeituras.lidoEm),
        ),
      );
    const ids = faltam.map((f) => f.id);
    if (ids.length) {
      await this.notificacoes.notificar(ids, {
        titulo: `Lembrete: ${c.exigeConfirmacao ? 'confirme a leitura de' : 'leia'} "${c.titulo}"`,
        link: `/comunicados/${c.id}`,
      });
    }
    return { lembrados: ids.length };
  }

  async cancelar(id: string, u: UsuarioAutenticado) {
    const c = await this.db.query.comunicados.findFirst({ where: eq(comunicados.id, id) });
    if (!c || !this.gerencia(c, u)) throw new NotFoundException('Comunicado não encontrado');
    if (u.perfil === 'GESTOR' && c.autorId !== u.id) throw new ForbiddenException('Só quem publicou pode cancelar');
    if (c.canceladoEm) return { ok: true };
    await this.db.update(comunicados).set({ canceladoEm: new Date() }).where(eq(comunicados.id, id));
    const dest = await this.db.select({ id: comunicadoLeituras.usuarioId }).from(comunicadoLeituras).where(eq(comunicadoLeituras.comunicadoId, id));
    this.tempoReal.paraUsuarios(dest.map((d) => d.id), 'comunicados:alterados', { id });
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: 'CANCELAR',
      entidade: 'Comunicado',
      entidadeId: id,
      descricao: `Cancelou o comunicado "${c.titulo}"`,
    });
    return { ok: true };
  }
}

@Controller('comunicados')
export class ComunicadosController {
  constructor(private readonly comunicados: ComunicadosService) {}

  @Get()
  listar(@UsuarioAtual() u: UsuarioAutenticado) {
    return this.comunicados.listar(u);
  }

  @Get('pendentes')
  pendentes(@UsuarioAtual() u: UsuarioAutenticado) {
    return this.comunicados.pendentes(u);
  }

  @Post()
  criar(@Body() dto: CriarComunicadoDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.comunicados.criar(dto, u);
  }

  @Get(':id')
  detalhe(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.comunicados.detalhe(id, u);
  }

  @Post(':id/confirmar')
  confirmar(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.comunicados.confirmar(id, u);
  }

  @Get(':id/leituras')
  relatorio(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.comunicados.relatorio(id, u);
  }

  @Post(':id/lembrar')
  lembrar(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.comunicados.lembrar(id, u);
  }

  @Post(':id/cancelar')
  cancelar(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.comunicados.cancelar(id, u);
  }
}

@Module({
  imports: [NotificacoesModule, AuditoriaModule],
  controllers: [ComunicadosController],
  providers: [ComunicadosService],
})
export class ComunicadosModule {}
