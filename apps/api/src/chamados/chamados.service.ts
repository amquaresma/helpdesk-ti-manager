import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, count, desc, eq, ilike, inArray, isNull, lt, ne, SQL, sql } from 'drizzle-orm';
import { AnexosService } from '../anexos/anexos.module';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { ClientesService } from '../clientes/clientes.service';
import { ehEquipeTi, PERFIS_EQUIPE_TI, UsuarioAutenticado } from '../common/tipos';
import { Db, ehViolacaoUnica, InjectDb, Tx } from '../db/db.module';
import {
  ativoHistorico,
  ativos,
  artigos,
  categorias,
  chamadoArtigos,
  chamados,
  interacoes,
  salas,
  StatusChamado,
  tipoInteracao,
  usuarios,
  escalacoes,
  apontamentos,
} from '../db/schema';
import { NotificacoesService } from '../notificacoes/notificacoes.module';
import { OrganizacaoService } from '../organizacao/organizacao.service';
import {
  AlterarStatusDto,
  AtualizarChamadoDto,
  AvaliarDto,
  ComentarDto,
  CriarChamadoDto,
} from './chamados.dto';
import { SlaService } from './sla.service';

type Chamado = typeof chamados.$inferSelect;
type TipoInteracao = (typeof tipoInteracao.enumValues)[number];

export const STATUS_ABERTOS: StatusChamado[] = ['ABERTO', 'EM_ATENDIMENTO', 'AGUARDANDO_SOLICITANTE'];
export const STATUS_FINAIS: StatusChamado[] = ['FECHADO', 'CANCELADO'];

export const NOMES_STATUS: Record<StatusChamado, string> = {
  ABERTO: 'Aberto',
  EM_ATENDIMENTO: 'Em atendimento',
  AGUARDANDO_SOLICITANTE: 'Aguardando solicitante',
  RESOLVIDO: 'Resolvido',
  FECHADO: 'Fechado',
  CANCELADO: 'Cancelado',
};

/** O que a equipe de TI pode fazer a partir de cada status. */
const TRANSICOES_TI: Record<StatusChamado, StatusChamado[]> = {
  ABERTO: ['EM_ATENDIMENTO', 'RESOLVIDO', 'CANCELADO'],
  EM_ATENDIMENTO: ['AGUARDANDO_SOLICITANTE', 'RESOLVIDO', 'CANCELADO'],
  AGUARDANDO_SOLICITANTE: ['EM_ATENDIMENTO', 'RESOLVIDO', 'CANCELADO'],
  RESOLVIDO: ['EM_ATENDIMENTO', 'FECHADO'],
  FECHADO: [],
  CANCELADO: [],
};

/** O que o solicitante pode fazer (fechar com avaliação é outra rota). */
const TRANSICOES_SOLICITANTE: Record<StatusChamado, StatusChamado[]> = {
  ABERTO: ['CANCELADO'],
  EM_ATENDIMENTO: [],
  AGUARDANDO_SOLICITANTE: ['CANCELADO'],
  RESOLVIDO: ['EM_ATENDIMENTO'], // reabrir
  FECHADO: [],
  CANCELADO: [],
};

const EXIGEM_TEXTO: StatusChamado[] = ['AGUARDANDO_SOLICITANTE', 'RESOLVIDO', 'CANCELADO'];

export type Fila = 'abertos' | 'meus' | 'sem_tecnico' | 'atrasados' | 'concluidos' | 'todos';

@Injectable()
export class ChamadosService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly sla: SlaService,
    private readonly clientes: ClientesService,
    private readonly org: OrganizacaoService,
    private readonly anexos: AnexosService,
    private readonly notificacoes: NotificacoesService,
    private readonly auditoria: AuditoriaService,
  ) {}

  // =====================================================================
  // Consulta
  // =====================================================================

  /** Restringe o que cada perfil enxerga. */
  private escopo(u: UsuarioAutenticado): SQL | undefined {
    if (ehEquipeTi(u.perfil)) return undefined;
    if (u.perfil === 'GESTOR' && u.clienteId) return eq(chamados.clienteId, u.clienteId);
    return eq(chamados.solicitanteId, u.id);
  }

  async listar(
    u: UsuarioAutenticado,
    f: { fila?: Fila; criticidade?: string; categoriaId?: string; clienteId?: string; busca?: string; pagina: number },
  ) {
    const ti = ehEquipeTi(u.perfil);
    const c: (SQL | undefined)[] = [this.escopo(u)];
    const abertos = inArray(chamados.status, STATUS_ABERTOS);

    switch (f.fila ?? (ti ? 'abertos' : 'meus')) {
      case 'abertos':
        c.push(abertos);
        break;
      case 'meus':
        c.push(ti ? and(eq(chamados.tecnicoId, u.id), abertos) : eq(chamados.solicitanteId, u.id));
        break;
      case 'sem_tecnico':
        c.push(isNull(chamados.tecnicoId), eq(chamados.status, 'ABERTO'));
        break;
      case 'atrasados':
        c.push(abertos, lt(chamados.prazoSolucao, new Date()));
        break;
      case 'concluidos':
        c.push(inArray(chamados.status, ['RESOLVIDO', 'FECHADO', 'CANCELADO']));
        break;
    }
    if (f.criticidade) c.push(eq(chamados.criticidade, f.criticidade as Chamado['criticidade']));
    if (f.categoriaId) c.push(eq(chamados.categoriaId, f.categoriaId));
    if (f.clienteId && ti) c.push(eq(chamados.clienteId, f.clienteId));
    if (f.busca?.trim()) {
      const termo = f.busca.trim().replace(/^#/, '');
      c.push(
        /^\d+$/.test(termo)
          ? eq(chamados.numero, Number(termo))
          : ilike(chamados.titulo, `%${termo}%`),
      );
    }

    const where = and(...c);
    const porPagina = 50;
    // Fila aberta: mais crítico primeiro, depois o prazo mais apertado
    const ordem =
      f.fila === 'concluidos' || f.fila === 'todos'
        ? [desc(chamados.atualizadoEm)]
        : [desc(chamados.criticidade), asc(chamados.prazoSolucao)];

    // Em sequência: dentro da transação do espaço é uma conexão só
    const itens = await this.db.query.chamados.findMany({
        where,
        orderBy: ordem,
        limit: porPagina,
        offset: (f.pagina - 1) * porPagina,
        columns: { descricao: false, observacoes: false, avaliacaoComentario: false },
        with: {
          solicitante: { columns: { id: true, nome: true } },
          tecnico: { columns: { id: true, nome: true } },
          categoria: { columns: { id: true, nome: true } },
          cliente: { columns: { id: true, nome: true } },
          setor: { columns: { nome: true } },
          sala: { columns: { nome: true } },
        },
      });
    const [{ total }] = await this.db.select({ total: count() }).from(chamados).where(where);
    return { itens, total, pagina: f.pagina, porPagina };
  }

  /** Números do painel, respeitando o escopo de quem pergunta. */
  async indicadores(u: UsuarioAutenticado) {
    const abertos = sql`${chamados.status} in ('ABERTO','EM_ATENDIMENTO','AGUARDANDO_SOLICITANTE')`;
    const [r] = await this.db
      .select({
        semTecnico: sql<number>`count(*) filter (where ${chamados.status} = 'ABERTO' and ${chamados.tecnicoId} is null)`.mapWith(Number),
        emAndamento: sql<number>`count(*) filter (where ${chamados.status} in ('EM_ATENDIMENTO','AGUARDANDO_SOLICITANTE'))`.mapWith(Number),
        abertos: sql<number>`count(*) filter (where ${abertos})`.mapWith(Number),
        atrasados: sql<number>`count(*) filter (where ${abertos} and ${chamados.prazoSolucao} < now())`.mapWith(Number),
        meusEmAndamento: sql<number>`count(*) filter (where ${abertos} and ${chamados.tecnicoId} = ${u.id})`.mapWith(Number),
        aguardandoVoce: sql<number>`count(*) filter (where ${chamados.status} = 'AGUARDANDO_SOLICITANTE' and ${chamados.solicitanteId} = ${u.id})`.mapWith(Number),
        paraConfirmar: sql<number>`count(*) filter (where ${chamados.status} = 'RESOLVIDO' and ${chamados.solicitanteId} = ${u.id})`.mapWith(Number),
        resolvidos24h: sql<number>`count(*) filter (where ${chamados.resolvidoEm} > now() - interval '24 hours')`.mapWith(Number),
        notaMedia: sql<number | null>`round(avg(${chamados.avaliacaoNota}), 1)`.mapWith((v) => (v === null ? null : Number(v))),
      })
      .from(chamados)
      .where(this.escopo(u));
    return r;
  }

  async detalhar(id: string, u: UsuarioAutenticado) {
    const ti = ehEquipeTi(u.perfil);
    const chamado = await this.db.query.chamados.findFirst({
      where: eq(chamados.id, id),
      with: {
        categoria: { columns: { id: true, nome: true } },
        cliente: { columns: { id: true, nome: true, principal: true } },
        solicitante: { columns: { id: true, nome: true, email: true, telefone: true, cargo: true } },
        tecnico: { columns: { id: true, nome: true } },
        setor: { columns: { id: true, nome: true }, with: { unidade: { columns: { nome: true } } } },
        sala: { columns: { id: true, nome: true, andar: true } },
        ativo: { columns: { id: true, codigo: true, tipo: true, marca: true, modelo: true, patrimonio: true, numeroSerie: true, hostname: true } },
        incidente: { columns: { id: true, titulo: true, status: true } },
        preventiva: { columns: { id: true, titulo: true } },
        escalacoes: {
          orderBy: asc(escalacoes.abertoEm),
          with: { fornecedor: { columns: { id: true, nome: true, suporte: true } }, contrato: { columns: { id: true, titulo: true, slaHoras: true } } },
        },
        apontamentos: {
          orderBy: asc(apontamentos.data),
          with: { tecnico: { columns: { id: true, nome: true } } },
        },
        interacoes: {
          where: ti ? undefined : ne(interacoes.tipo, 'NOTA_INTERNA'),
          orderBy: asc(interacoes.criadoEm),
          with: { autor: { columns: { id: true, nome: true, perfil: true } } },
        },
        anexos: {
          columns: { id: true, nomeOriginal: true, mimeType: true, tamanho: true, interacaoId: true, criadoEm: true },
        },
        artigos: {
          with: { artigo: { columns: { id: true, titulo: true, resumo: true, visibilidade: true } } },
        },
      },
    });
    if (!chamado) throw new NotFoundException('Chamado não encontrado');
    this.validarAcesso(chamado, u);

    if (!ti) {
      // escalação para fornecedor e horas são assunto interno da TI
      chamado.escalacoes = [];
      chamado.apontamentos = [];
      // esconde anexos de notas internas e artigos só da equipe
      const visiveis = new Set(chamado.interacoes.map((i) => i.id));
      chamado.anexos = chamado.anexos.filter((a) => !a.interacaoId || visiveis.has(a.interacaoId));
      chamado.artigos = chamado.artigos.filter((v) => v.artigo.visibilidade === 'TODOS');
    }
    return chamado;
  }

  // =====================================================================
  // Abertura
  // =====================================================================

  async criar(dto: CriarChamadoDto, u: UsuarioAutenticado) {
    const ti = ehEquipeTi(u.perfil);
    if (dto.solicitanteId && !ti) {
      throw new ForbiddenException('Só a equipe de TI abre chamados em nome de outra pessoa');
    }

    const solicitante = await this.db.query.usuarios.findFirst({
      where: eq(usuarios.id, dto.solicitanteId ?? u.id),
    });
    if (!solicitante?.ativo) throw new BadRequestException('Solicitante não encontrado ou inativo');

    const clienteId = solicitante.clienteId ?? (await this.clientes.resolverClienteId(dto.clienteId));

    // Local do problema: a sala informada ou o local do solicitante
    let setorId = solicitante.setorId;
    let salaId = solicitante.salaId;
    if (dto.salaId) {
      const sala = await this.db.query.salas.findFirst({ where: eq(salas.id, dto.salaId) });
      if (!sala) throw new NotFoundException('Sala não encontrada');
      if ((await this.org.clienteDoSetor(sala.setorId)) !== clienteId) {
        throw new BadRequestException('A sala informada não pertence a este cliente');
      }
      setorId = sala.setorId;
      salaId = sala.id;
    }

    if (dto.categoriaId) await this.validarCategoria(dto.categoriaId);
    const ativo = dto.ativoId ? await this.validarAtivo(dto.ativoId, clienteId, ti ? null : solicitante) : null;
    // Sem sala informada, o problema está onde o equipamento está (ex.: impressora de outro andar)
    if (!dto.salaId && ativo?.setorId) {
      setorId = ativo.setorId;
      salaId = ativo.salaId;
    }

    const agora = new Date();
    const prazos = await this.sla.calcularPrazos(dto.criticidade, agora);

    const chamado = await this.db.transaction(async (tx) => {
      const [novo] = await tx
        .insert(chamados)
        .values({
          titulo: dto.titulo.trim(),
          descricao: dto.descricao.trim(),
          criticidade: dto.criticidade,
          tentouReiniciar: dto.tentouReiniciar,
          observacoes: dto.observacoes?.trim() || null,
          categoriaId: dto.categoriaId ?? null,
          clienteId,
          solicitanteId: solicitante.id,
          abertoPorId: u.id,
          setorId,
          salaId,
          ativoId: ativo?.id ?? null,
          ...prazos,
          criadoEm: agora,
        })
        .returning();
      if (ativo) {
        await tx.insert(ativoHistorico).values({
          ativoId: ativo.id,
          tipo: 'CHAMADO',
          texto: `Chamado #${novo.numero} aberto: ${novo.titulo}`,
          autorId: u.id,
          chamadoId: novo.id,
        });
      }
      const quem = solicitante.id === u.id ? '' : ` em nome de ${solicitante.nome}`;
      await this.interagir(tx, novo.id, u.id, 'SISTEMA', `Chamado aberto${quem}`);
      return novo;
    });

    // Avisa a equipe de TI (administradores só em chamados críticos)
    const perfisAvisados = chamado.criticidade === 'CRITICA' ? PERFIS_EQUIPE_TI : (['GESTOR_TI', 'TECNICO'] as const);
    const equipe = await this.db
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(and(inArray(usuarios.perfil, [...perfisAvisados]), eq(usuarios.ativo, true)));
    await this.notificacoes.notificar(
      equipe.map((e) => e.id),
      {
        titulo: `${chamado.criticidade === 'CRITICA' ? '🔴 ' : ''}Novo chamado #${chamado.numero}`,
        texto: `${chamado.titulo} — ${solicitante.nome}`,
        link: `/chamados/${chamado.id}`,
      },
      u.id,
    );
    await this.auditar(u.id, 'CRIAR', chamado, `Abriu o chamado #${chamado.numero} "${chamado.titulo}"`);
    return chamado;
  }

  // =====================================================================
  // Atendimento
  // =====================================================================

  /** Técnico pega o chamado para si. */
  async assumir(id: string, u: UsuarioAutenticado) {
    this.exigirTi(u);
    const chamado = await this.buscar(id);
    if (!STATUS_ABERTOS.includes(chamado.status)) {
      throw new BadRequestException('Só é possível assumir chamados em aberto');
    }
    if (chamado.tecnicoId === u.id) return this.detalhar(id, u);

    const tecnicoAnterior = chamado.tecnicoId;
    await this.db.transaction(async (tx) => {
      await tx
        .update(chamados)
        .set({
          tecnicoId: u.id,
          status: chamado.status === 'ABERTO' ? 'EM_ATENDIMENTO' : chamado.status,
          primeiraRespostaEm: chamado.primeiraRespostaEm ?? new Date(),
        })
        .where(eq(chamados.id, id));
      await this.interagir(tx, id, u.id, 'ATRIBUICAO', `${u.nome} assumiu o chamado`, {
        tecnicoAnterior,
        tecnicoNovo: u.id,
      });
    });

    await this.marcarTecnicoEmAtendimento(u.id, chamado.numero);
    if (tecnicoAnterior) await this.liberarTecnicoSeOcioso(tecnicoAnterior);
    await this.notificacoes.notificar([chamado.solicitanteId, tecnicoAnterior], {
      titulo: `Chamado #${chamado.numero} em atendimento`,
      texto: `${u.nome} assumiu o chamado "${chamado.titulo}"`,
      link: `/chamados/${id}`,
    }, u.id);
    await this.auditar(u.id, 'ASSUMIR', chamado, `Assumiu o chamado #${chamado.numero}`);
    return this.detalhar(id, u);
  }

  /** Gestor de TI distribui o chamado para um técnico. */
  async atribuir(id: string, tecnicoId: string, u: UsuarioAutenticado) {
    const chamado = await this.buscar(id);
    if (!STATUS_ABERTOS.includes(chamado.status)) {
      throw new BadRequestException('Só é possível atribuir chamados em aberto');
    }
    const tecnico = await this.db.query.usuarios.findFirst({ where: eq(usuarios.id, tecnicoId) });
    if (!tecnico?.ativo || !ehEquipeTi(tecnico.perfil)) {
      throw new BadRequestException('Escolha um membro ativo da equipe de TI');
    }
    if (chamado.tecnicoId === tecnicoId) return this.detalhar(id, u);

    const anterior = chamado.tecnicoId;
    await this.db.transaction(async (tx) => {
      await tx
        .update(chamados)
        .set({ tecnicoId, status: chamado.status === 'ABERTO' ? 'EM_ATENDIMENTO' : chamado.status })
        .where(eq(chamados.id, id));
      await this.interagir(tx, id, u.id, 'ATRIBUICAO', `${u.nome} atribuiu o chamado a ${tecnico.nome}`, {
        tecnicoAnterior: anterior,
        tecnicoNovo: tecnicoId,
      });
    });

    if (anterior) await this.liberarTecnicoSeOcioso(anterior);
    await this.notificacoes.notificar([tecnicoId], {
      titulo: `Chamado #${chamado.numero} atribuído a você`,
      texto: chamado.titulo,
      link: `/chamados/${id}`,
    }, u.id);
    await this.notificacoes.notificar([chamado.solicitanteId], {
      titulo: `Chamado #${chamado.numero} em atendimento`,
      texto: `${tecnico.nome} vai cuidar do seu chamado`,
      link: `/chamados/${id}`,
    }, u.id);
    await this.auditar(u.id, 'ATRIBUIR', chamado, `Atribuiu o chamado #${chamado.numero} a ${tecnico.nome}`);
    return this.detalhar(id, u);
  }

  async alterarStatus(id: string, dto: AlterarStatusDto, u: UsuarioAutenticado) {
    const chamado = await this.buscar(id);
    this.validarAcesso(chamado, u);
    const ti = ehEquipeTi(u.perfil);
    const solicitante = chamado.solicitanteId === u.id;
    const de = chamado.status;
    const para = dto.status;

    const permitidas = new Set([
      ...(ti ? TRANSICOES_TI[de] : []),
      ...(solicitante ? TRANSICOES_SOLICITANTE[de] : []),
    ]);
    if (!permitidas.has(para)) {
      throw new BadRequestException(`Não é possível mudar de "${NOMES_STATUS[de]}" para "${NOMES_STATUS[para]}"`);
    }
    const reabrindo = de === 'RESOLVIDO' && para === 'EM_ATENDIMENTO';
    const texto = dto.texto?.trim();
    if ((EXIGEM_TEXTO.includes(para) || reabrindo) && !texto) {
      const pedido: Partial<Record<StatusChamado, string>> = {
        AGUARDANDO_SOLICITANTE: 'Diga o que você precisa do solicitante',
        RESOLVIDO: 'Descreva a solução aplicada',
        CANCELADO: 'Informe o motivo do cancelamento',
      };
      throw new BadRequestException(reabrindo ? 'Explique por que está reabrindo' : pedido[para]);
    }

    const agora = new Date();
    // Técnico que começa a atender um chamado sem dono fica com ele
    const assumeAgora = ti && para === 'EM_ATENDIMENTO' && !chamado.tecnicoId;
    const mudancas: Partial<typeof chamados.$inferInsert> = {
      status: para,
      ...(assumeAgora && { tecnicoId: u.id }),
      ...(ti && !chamado.primeiraRespostaEm && { primeiraRespostaEm: agora }),
      ...(para === 'RESOLVIDO' && { resolvidoEm: agora }),
      ...(reabrindo && { resolvidoEm: null }),
      ...(STATUS_FINAIS.includes(para) && { fechadoEm: agora }),
    };

    const frase = reabrindo
      ? `${u.nome} reabriu o chamado`
      : `${u.nome} mudou o status para "${NOMES_STATUS[para]}"`;
    await this.db.transaction(async (tx) => {
      await tx.update(chamados).set(mudancas).where(eq(chamados.id, id));
      await this.interagir(tx, id, u.id, 'STATUS', texto ?? null, { de, para, frase });
      // Preventiva concluída: fica na vida útil do equipamento
      if (para === 'RESOLVIDO' && chamado.preventivaId && chamado.ativoId) {
        const itens = chamado.checklist ?? [];
        const feitos = itens.filter((i) => i.feito).length;
        await tx.insert(ativoHistorico).values({
          ativoId: chamado.ativoId,
          tipo: 'MANUTENCAO',
          texto: `Manutenção preventiva concluída (chamado #${chamado.numero})${itens.length ? ` · checklist ${feitos}/${itens.length}` : ''}${texto ? `: ${texto}` : ''}`,
          autorId: u.id,
          chamadoId: id,
        });
      }
    });

    // Efeitos colaterais
    const tecnicoId = (mudancas.tecnicoId as string | undefined) ?? chamado.tecnicoId;
    if (assumeAgora) await this.marcarTecnicoEmAtendimento(u.id, chamado.numero);
    if (tecnicoId && !STATUS_ABERTOS.includes(para)) await this.liberarTecnicoSeOcioso(tecnicoId);

    const link = `/chamados/${id}`;
    if (ti) {
      const titulos: Partial<Record<StatusChamado, string>> = {
        AGUARDANDO_SOLICITANTE: `Chamado #${chamado.numero}: a TI precisa de uma informação sua`,
        RESOLVIDO: `Chamado #${chamado.numero} resolvido — confirme a solução`,
        CANCELADO: `Chamado #${chamado.numero} cancelado`,
        EM_ATENDIMENTO: `Chamado #${chamado.numero} em atendimento`,
      };
      if (titulos[para]) {
        await this.notificacoes.notificar([chamado.solicitanteId], { titulo: titulos[para]!, texto: texto, link }, u.id);
      }
    } else {
      await this.notificacoes.notificar([chamado.tecnicoId], {
        titulo: reabrindo ? `Chamado #${chamado.numero} foi reaberto` : `Chamado #${chamado.numero} cancelado pelo solicitante`,
        texto,
        link,
      }, u.id);
    }
    await this.auditar(u.id, 'STATUS', chamado, `${reabrindo ? 'Reabriu' : `Mudou para "${NOMES_STATUS[para]}"`} o chamado #${chamado.numero}`);
    return this.detalhar(id, u);
  }

  async comentar(id: string, dto: ComentarDto, u: UsuarioAutenticado) {
    const chamado = await this.buscar(id);
    this.validarAcesso(chamado, u);
    if (STATUS_FINAIS.includes(chamado.status)) {
      throw new BadRequestException('Este chamado já foi encerrado');
    }
    const ti = ehEquipeTi(u.perfil);
    if (dto.interna && !ti) throw new ForbiddenException('Só a equipe de TI escreve notas internas');

    // Solicitante respondeu o que a TI pediu: volta para o técnico
    const voltaParaAtendimento = !ti && chamado.status === 'AGUARDANDO_SOLICITANTE';

    const interacao = await this.db.transaction(async (tx) => {
      const nova = await this.interagir(tx, id, u.id, dto.interna ? 'NOTA_INTERNA' : 'COMENTARIO', dto.texto.trim());
      if (ti && !dto.interna && !chamado.primeiraRespostaEm) {
        await tx.update(chamados).set({ primeiraRespostaEm: new Date() }).where(eq(chamados.id, id));
      }
      if (voltaParaAtendimento) {
        await tx.update(chamados).set({ status: 'EM_ATENDIMENTO' }).where(eq(chamados.id, id));
        await this.interagir(tx, id, u.id, 'STATUS', null, {
          de: 'AGUARDANDO_SOLICITANTE',
          para: 'EM_ATENDIMENTO',
          frase: 'Solicitante respondeu — chamado voltou para atendimento',
        });
      } else {
        // só para atualizar "atualizadoEm" e reordenar a fila
        await tx.update(chamados).set({ atualizadoEm: new Date() }).where(eq(chamados.id, id));
      }
      return nova;
    });

    if (!dto.interna) {
      const link = `/chamados/${id}`;
      const resumo = dto.texto.trim().slice(0, 140);
      if (ti) {
        await this.notificacoes.notificar([chamado.solicitanteId], {
          titulo: `Nova mensagem no chamado #${chamado.numero}`,
          texto: resumo,
          link,
        }, u.id);
      } else {
        // sem técnico: avisa quem coordena a fila
        const destinos = chamado.tecnicoId
          ? [chamado.tecnicoId]
          : (
              await this.db
                .select({ id: usuarios.id })
                .from(usuarios)
                .where(and(eq(usuarios.perfil, 'GESTOR_TI'), eq(usuarios.ativo, true)))
            ).map((x) => x.id);
        await this.notificacoes.notificar([...destinos, chamado.solicitanteId], {
          titulo: `Nova mensagem no chamado #${chamado.numero}`,
          texto: `${u.nome}: ${resumo}`,
          link,
        }, u.id);
      }
    }
    return interacao;
  }

  /** Equipe de TI reclassifica criticidade e/ou categoria. Mudar criticidade recalcula o SLA. */
  async atualizar(id: string, dto: AtualizarChamadoDto, u: UsuarioAutenticado) {
    this.exigirTi(u);
    const chamado = await this.buscar(id);
    if (STATUS_FINAIS.includes(chamado.status)) throw new BadRequestException('Este chamado já foi encerrado');
    if (dto.categoriaId) await this.validarCategoria(dto.categoriaId);

    const mudancas: Partial<typeof chamados.$inferInsert> = {};
    const frases: string[] = [];
    if (dto.criticidade && dto.criticidade !== chamado.criticidade) {
      Object.assign(mudancas, { criticidade: dto.criticidade }, await this.sla.calcularPrazos(dto.criticidade, chamado.criadoEm));
      frases.push(`criticidade de ${chamado.criticidade} para ${dto.criticidade} (prazos recalculados)`);
    }
    if (dto.categoriaId !== undefined && dto.categoriaId !== chamado.categoriaId) {
      mudancas.categoriaId = dto.categoriaId;
      const nome = dto.categoriaId
        ? (await this.db.query.categorias.findFirst({ where: eq(categorias.id, dto.categoriaId) }))?.nome
        : 'sem categoria';
      frases.push(`categoria para "${nome}"`);
    }
    let novoAtivo: { id: string; codigo: number; tipo: string } | null = null;
    if (dto.ativoId !== undefined && dto.ativoId !== chamado.ativoId) {
      novoAtivo = dto.ativoId ? await this.validarAtivo(dto.ativoId, chamado.clienteId, null) : null;
      mudancas.ativoId = dto.ativoId;
      frases.push(novoAtivo ? `o equipamento para AT-${String(novoAtivo.codigo).padStart(5, '0')}` : 'o equipamento (removido)');
    }
    if (frases.length === 0) return this.detalhar(id, u);

    await this.db.transaction(async (tx) => {
      await tx.update(chamados).set(mudancas).where(eq(chamados.id, id));
      await this.interagir(tx, id, u.id, 'SISTEMA', `${u.nome} alterou ${frases.join(' e ')}`);
      if (novoAtivo) {
        await tx.insert(ativoHistorico).values({
          ativoId: novoAtivo.id,
          tipo: 'CHAMADO',
          texto: `Ligado ao chamado #${chamado.numero}: ${chamado.titulo}`,
          autorId: u.id,
          chamadoId: id,
        });
      }
    });
    await this.auditar(u.id, 'ATUALIZAR', chamado, `Alterou ${frases.join(' e ')} no chamado #${chamado.numero}`);
    return this.detalhar(id, u);
  }

  /** Solicitante confirma a solução e avalia o atendimento. */
  async avaliar(id: string, dto: AvaliarDto, u: UsuarioAutenticado) {
    const chamado = await this.buscar(id);
    if (chamado.solicitanteId !== u.id) throw new ForbiddenException('Só quem abriu o chamado pode avaliar');
    if (chamado.status !== 'RESOLVIDO') throw new BadRequestException('O chamado ainda não foi resolvido');

    await this.db.transaction(async (tx) => {
      await tx
        .update(chamados)
        .set({
          status: 'FECHADO',
          fechadoEm: new Date(),
          avaliacaoNota: dto.nota,
          avaliacaoComentario: dto.comentario?.trim() || null,
        })
        .where(eq(chamados.id, id));
      await this.interagir(tx, id, u.id, 'STATUS', dto.comentario?.trim() || null, {
        de: 'RESOLVIDO',
        para: 'FECHADO',
        frase: `${u.nome} confirmou a solução e avaliou com ${dto.nota} de 5`,
        nota: dto.nota,
      });
    });
    await this.notificacoes.notificar([chamado.tecnicoId], {
      titulo: `Chamado #${chamado.numero} avaliado: ${'★'.repeat(dto.nota)}${'☆'.repeat(5 - dto.nota)}`,
      texto: dto.comentario,
      link: `/chamados/${id}`,
    });
    return this.detalhar(id, u);
  }

  // =====================================================================
  // Anexos e procedimentos
  // =====================================================================

  async anexar(id: string, arquivos: Express.Multer.File[] | undefined, interacaoId: string | undefined, u: UsuarioAutenticado) {
    const chamado = await this.buscar(id);
    this.validarAcesso(chamado, u);
    if (STATUS_FINAIS.includes(chamado.status)) throw new BadRequestException('Este chamado já foi encerrado');
    if (interacaoId) {
      const i = await this.db.query.interacoes.findFirst({ where: eq(interacoes.id, interacaoId) });
      if (!i || i.chamadoId !== id || i.autorId !== u.id) {
        throw new BadRequestException('Comentário inválido para este anexo');
      }
    }
    const salvos = await this.anexos.salvar(arquivos, { chamadoId: id, interacaoId }, u.id);
    if (!interacaoId) {
      await this.interagir(this.db, id, u.id, 'SISTEMA', `${u.nome} anexou ${salvos.map((a) => a.nomeOriginal).join(', ')}`);
    }
    return salvos;
  }

  async vincularArtigo(id: string, artigoId: string, u: UsuarioAutenticado) {
    this.exigirTi(u);
    await this.buscar(id);
    const artigo = await this.db.query.artigos.findFirst({ where: eq(artigos.id, artigoId) });
    if (!artigo) throw new NotFoundException('Artigo não encontrado');
    try {
      await this.db.insert(chamadoArtigos).values({ chamadoId: id, artigoId, vinculadoPorId: u.id });
      await this.interagir(this.db, id, u.id, 'SISTEMA', `${u.nome} vinculou o procedimento "${artigo.titulo}"`);
    } catch (e) {
      if (!ehViolacaoUnica(e)) throw e; // já estava vinculado
    }
    return this.detalhar(id, u);
  }

  async desvincularArtigo(id: string, artigoId: string, u: UsuarioAutenticado) {
    this.exigirTi(u);
    await this.db
      .delete(chamadoArtigos)
      .where(and(eq(chamadoArtigos.chamadoId, id), eq(chamadoArtigos.artigoId, artigoId)));
    return this.detalhar(id, u);
  }

  // =====================================================================
  // Rotina: fechamento automático
  // =====================================================================

  /**
   * Fecha resolvidos que o solicitante não confirmou em N dias (Configurações → Atendimento).
   * O UPDATE com condição de status torna a rotina segura mesmo rodando duas vezes ao mesmo tempo.
   */
  async fecharResolvidosAntigos(dias: number) {
    if (dias <= 0) return 0;
    const limite = new Date(Date.now() - dias * 24 * 60 * 60 * 1000);
    const fechados = await this.db
      .update(chamados)
      .set({ status: 'FECHADO', fechadoEm: new Date() })
      .where(and(eq(chamados.status, 'RESOLVIDO'), lt(chamados.resolvidoEm, limite)))
      .returning({ id: chamados.id, numero: chamados.numero, titulo: chamados.titulo, solicitanteId: chamados.solicitanteId, tecnicoId: chamados.tecnicoId });

    for (const c of fechados) {
      await this.interagir(this.db, c.id, c.solicitanteId, 'STATUS', null, {
        de: 'RESOLVIDO',
        para: 'FECHADO',
        frase: `Fechado automaticamente: ${dias} dia(s) sem confirmação do solicitante`,
      }).catch(() => {});
      await this.notificacoes.notificar([c.solicitanteId, c.tecnicoId], {
        titulo: `Chamado #${c.numero} fechado automaticamente`,
        texto: `"${c.titulo}" estava resolvido há ${dias} dia(s) sem confirmação. Se o problema voltou, abra um novo chamado.`,
        link: `/chamados/${c.id}`,
      });
    }
    if (fechados.length) {
      await this.auditoria.registrar({
        acao: 'FECHAMENTO_AUTOMATICO',
        entidade: 'Chamado',
        descricao: `Fechou automaticamente ${fechados.length} chamado(s) resolvido(s) sem confirmação: ${fechados.map((c) => `#${c.numero}`).join(', ')}`,
      });
    }
    return fechados.length;
  }

  // =====================================================================
  // Auxiliares
  // =====================================================================

  private async buscar(id: string): Promise<Chamado> {
    const c = await this.db.query.chamados.findFirst({ where: eq(chamados.id, id) });
    if (!c) throw new NotFoundException('Chamado não encontrado');
    return c;
  }

  private validarAcesso(c: Pick<Chamado, 'solicitanteId' | 'clienteId'>, u: UsuarioAutenticado) {
    if (ehEquipeTi(u.perfil)) return;
    if (c.solicitanteId === u.id) return;
    if (u.perfil === 'GESTOR' && c.clienteId === u.clienteId) return;
    throw new ForbiddenException('Você não tem acesso a este chamado');
  }

  /** Marca/desmarca um item do checklist (preventiva). */
  async marcarChecklist(id: string, indice: number, feito: boolean, u: UsuarioAutenticado) {
    this.exigirTi(u);
    const chamado = await this.buscar(id);
    const itens = [...(chamado.checklist ?? [])];
    if (!itens[indice]) throw new NotFoundException('Item do checklist não encontrado');
    if (!STATUS_ABERTOS.includes(chamado.status)) throw new BadRequestException('Chamado já concluído');
    itens[indice] = { ...itens[indice], feito, feitoPor: feito ? u.nome : null, feitoEm: feito ? new Date().toISOString() : null };
    await this.db.update(chamados).set({ checklist: itens }).where(eq(chamados.id, id));
    return this.detalhar(id, u);
  }

  private exigirTi(u: UsuarioAutenticado) {
    if (!ehEquipeTi(u.perfil)) throw new ForbiddenException('Ação exclusiva da equipe de TI');
  }

  /**
   * Equipamento do chamado: precisa ser do mesmo cliente e não pode estar descartado.
   * Qualquer pessoa da organização pode apontar um equipamento (ex.: escaneou o QR da
   * impressora do corredor), mesmo que não seja dela.
   */
  private async validarAtivo(id: string, clienteId: string, _solicitante: unknown) {
    const a = await this.db.query.ativos.findFirst({ where: eq(ativos.id, id) });
    if (!a || a.clienteId !== clienteId) throw new BadRequestException('Equipamento inválido para este chamado');
    if (a.status === 'DESCARTADO') throw new BadRequestException('Este equipamento foi descartado');
    return a;
  }

  private async validarCategoria(id: string) {
    const c = await this.db.query.categorias.findFirst({ where: eq(categorias.id, id) });
    if (!c?.ativo) throw new BadRequestException('Categoria inválida');
  }

  private async interagir(
    tx: Tx | Db,
    chamadoId: string,
    autorId: string,
    tipo: TipoInteracao,
    texto: string | null,
    dados?: Record<string, unknown>,
  ) {
    const [i] = await tx.insert(interacoes).values({ chamadoId, autorId, tipo, texto, dados }).returning();
    return i;
  }

  /** Integração com o painel de disponibilidade. */
  private async marcarTecnicoEmAtendimento(tecnicoId: string, numero: number) {
    await this.db
      .update(usuarios)
      .set({ status: 'EM_ATENDIMENTO', statusMensagem: `Chamado #${numero}`, statusAtualizadoEm: new Date() })
      .where(and(eq(usuarios.id, tecnicoId), inArray(usuarios.status, ['DISPONIVEL', 'EM_ATENDIMENTO', 'OCUPADO'])));
  }

  /** Se o técnico não tem mais nada em atendimento, volta para "Disponível". */
  private async liberarTecnicoSeOcioso(tecnicoId: string) {
    const [{ total }] = await this.db
      .select({ total: count() })
      .from(chamados)
      .where(and(eq(chamados.tecnicoId, tecnicoId), eq(chamados.status, 'EM_ATENDIMENTO')));
    if (total > 0) return;
    await this.db
      .update(usuarios)
      .set({ status: 'DISPONIVEL', statusMensagem: null, statusAtualizadoEm: new Date() })
      .where(and(eq(usuarios.id, tecnicoId), eq(usuarios.status, 'EM_ATENDIMENTO')));
  }

  private auditar(usuarioId: string, acao: string, c: Chamado, descricao: string) {
    return this.auditoria.registrar({ usuarioId, acao, entidade: 'Chamado', entidadeId: c.id, descricao });
  }
}

