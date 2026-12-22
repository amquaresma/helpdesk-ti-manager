import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, count, desc, eq, ilike, isNotNull, isNull, lt, lte, ne, or, SQL, sql } from 'drizzle-orm';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { ClientesService } from '../clientes/clientes.service';
import { ehEquipeTi, UsuarioAutenticado } from '../common/tipos';
import { AmbienteContexto, Db, ehViolacaoUnica, InjectDb, Tx } from '../db/db.module';
import {
  ativoHistorico,
  ativos,
  chamados,
  ambientes,
  salas,
  setores,
  StatusAtivo,
  statusAtivo,
  termos,
  tipoHistoricoAtivo,
  unidades,
  usuarios,
} from '../db/schema';
import { NotificacoesService } from '../notificacoes/notificacoes.module';
import { OrganizacaoService } from '../organizacao/organizacao.service';
import { AtivoDto, AtualizarAtivoDto } from './patrimonio.dto';
import { textoTermo } from './termo';

type Ativo = typeof ativos.$inferSelect;
type TipoHistorico = (typeof tipoHistoricoAtivo.enumValues)[number];

export const codigoAtivo = (n: number) => `AT-${String(n).padStart(5, '0')}`;

export const NOMES_STATUS_ATIVO: Record<StatusAtivo, string> = {
  EM_USO: 'Em uso',
  DISPONIVEL: 'Disponível',
  EM_MANUTENCAO: 'Em manutenção',
  EMPRESTADO: 'Emprestado',
  DESCARTADO: 'Descartado',
};

/** Nomes dos campos para o histórico ("Alterou modelo, nº de série"). */
const ROTULOS: Partial<Record<keyof Ativo, string>> = {
  patrimonio: 'patrimônio',
  tipo: 'tipo',
  marca: 'marca',
  modelo: 'modelo',
  numeroSerie: 'nº de série',
  hostname: 'hostname',
  especificacoes: 'especificações',
  observacoes: 'observações',
  fornecedor: 'fornecedor',
  notaFiscal: 'nota fiscal',
  dataAquisicao: 'data de aquisição',
  valorAquisicao: 'valor',
  garantiaAte: 'garantia',
};

const limpar = (v: string | null | undefined) => (v === undefined ? undefined : v?.trim() || null);

@Injectable()
export class PatrimonioService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly ctx: AmbienteContexto,
    private readonly clientes: ClientesService,
    private readonly org: OrganizacaoService,
    private readonly notificacoes: NotificacoesService,
    private readonly auditoria: AuditoriaService,
  ) {}

  // =====================================================================
  // Consulta
  // =====================================================================

  /** TI vê tudo; gestor vê o do cliente; colaborador vê só o que está com ele. */
  escopo(u: UsuarioAutenticado): SQL | undefined {
    if (ehEquipeTi(u.perfil)) return undefined;
    if (u.perfil === 'GESTOR' && u.clienteId) return eq(ativos.clienteId, u.clienteId);
    return eq(ativos.responsavelId, u.id);
  }

  async listar(
    u: UsuarioAutenticado,
    f: {
      busca?: string;
      tipo?: string;
      status?: string;
      setorId?: string;
      responsavelId?: string;
      garantia?: string;
      clienteId?: string;
      semResponsavel?: boolean;
      pagina: number;
    },
  ) {
    const c: (SQL | undefined)[] = [this.escopo(u)];
    if (f.tipo) c.push(eq(ativos.tipo, f.tipo));
    if (f.status && statusAtivo.enumValues.includes(f.status as StatusAtivo)) c.push(eq(ativos.status, f.status as StatusAtivo));
    else c.push(ne(ativos.status, 'DESCARTADO')); // descartados só quando pedidos
    if (f.setorId) c.push(eq(ativos.setorId, f.setorId));
    if (f.responsavelId) c.push(eq(ativos.responsavelId, f.responsavelId));
    if (f.semResponsavel) c.push(isNull(ativos.responsavelId));
    if (f.clienteId && ehEquipeTi(u.perfil)) c.push(eq(ativos.clienteId, f.clienteId));
    if (f.garantia === 'vencendo') {
      c.push(isNotNull(ativos.garantiaAte), sql`${ativos.garantiaAte} between current_date and current_date + 30`);
    } else if (f.garantia === 'vencida') {
      c.push(isNotNull(ativos.garantiaAte), lt(ativos.garantiaAte, sql`current_date`));
    }
    const busca = f.busca?.trim();
    if (busca) {
      const codigo = busca.match(/^(?:AT-?)?0*(\d+)$/i);
      const termo = `%${busca}%`;
      c.push(
        or(
          codigo ? eq(ativos.codigo, Number(codigo[1])) : undefined,
          ilike(ativos.patrimonio, termo),
          ilike(ativos.numeroSerie, termo),
          ilike(ativos.modelo, termo),
          ilike(ativos.marca, termo),
          ilike(ativos.hostname, termo),
          ilike(ativos.tipo, termo),
        ),
      );
    }
    const where = and(...c);
    const porPagina = 100;
    // Em sequência: dentro da transação do espaço é uma conexão só
    const itens = await this.db.query.ativos.findMany({
        where,
        orderBy: [asc(ativos.tipo), asc(ativos.codigo)],
        limit: porPagina,
        offset: (f.pagina - 1) * porPagina,
        columns: { especificacoes: false, observacoes: false },
        with: {
          responsavel: { columns: { id: true, nome: true } },
          setor: { columns: { id: true, nome: true }, with: { unidade: { columns: { nome: true } } } },
          sala: { columns: { id: true, nome: true } },
          cliente: { columns: { id: true, nome: true } },
        },
      });
    const [{ total }] = await this.db.select({ total: count() }).from(ativos).where(where);
    return { itens, total, pagina: f.pagina, porPagina };
  }

  /** Tipos já usados, para sugerir no formulário e filtrar. */
  async tipos() {
    const linhas = await this.db.selectDistinct({ tipo: ativos.tipo }).from(ativos).orderBy(asc(ativos.tipo));
    const padrao = ['Desktop', 'Notebook', 'Monitor', 'Impressora', 'Scanner', 'Telefone IP', 'Celular', 'Tablet', 'Roteador', 'Switch', 'Access point', 'Nobreak', 'Projetor', 'Servidor'];
    return [...new Set([...linhas.map((l) => l.tipo), ...padrao])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }

  /** Números do painel. */
  async resumo(u: UsuarioAutenticado) {
    const [r] = await this.db
      .select({
        total: sql<number>`count(*) filter (where ${ativos.status} <> 'DESCARTADO')`.mapWith(Number),
        emManutencao: sql<number>`count(*) filter (where ${ativos.status} = 'EM_MANUTENCAO')`.mapWith(Number),
        disponiveis: sql<number>`count(*) filter (where ${ativos.status} = 'DISPONIVEL')`.mapWith(Number),
        garantiaVencendo: sql<number>`count(*) filter (where ${ativos.status} <> 'DESCARTADO' and ${ativos.garantiaAte} between current_date and current_date + 30)`.mapWith(Number),
      })
      .from(ativos)
      .where(this.escopo(u));
    const [{ termosPendentes }] = await this.db
      .select({ termosPendentes: count() })
      .from(termos)
      .where(and(eq(termos.usuarioId, u.id), isNull(termos.aceitoEm), isNull(termos.canceladoEm)));
    return { ...r, termosPendentes };
  }

  async detalhar(id: string, u: UsuarioAutenticado) {
    const ativo = await this.db.query.ativos.findFirst({
      where: and(eq(ativos.id, id), this.escopo(u)),
      with: {
        responsavel: { columns: { id: true, nome: true, email: true, cargo: true } },
        setor: { columns: { id: true, nome: true }, with: { unidade: { columns: { id: true, nome: true } } } },
        sala: { columns: { id: true, nome: true, andar: true } },
        cliente: { columns: { id: true, nome: true, principal: true } },
        historico: {
          orderBy: desc(ativoHistorico.criadoEm),
          limit: 200,
          with: {
            autor: { columns: { id: true, nome: true } },
            chamado: { columns: { id: true, numero: true } },
          },
        },
        termos: {
          orderBy: desc(termos.criadoEm),
          columns: { conteudo: false },
          with: { usuario: { columns: { id: true, nome: true } } },
        },
        chamados: {
          orderBy: desc(chamados.criadoEm),
          limit: 30,
          columns: { id: true, numero: true, titulo: true, status: true, criticidade: true, criadoEm: true },
        },
        licencas: {
          with: { licenca: { columns: { id: true, nome: true, validade: true } } },
        },
      },
    });
    if (!ativo) throw new NotFoundException('Equipamento não encontrado');
    if (!ehEquipeTi(u.perfil)) {
      // histórico detalhado e licenças são da equipe de TI
      return { ...ativo, historico: [], licencas: [], termos: ativo.termos.filter((t) => t.usuarioId === u.id) };
    }
    return ativo;
  }

  /** Para a etiqueta QR: AT-00012 → id (se a pessoa puder ver). */
  async porCodigo(codigo: string, u: UsuarioAutenticado) {
    const n = codigo.match(/^(?:AT-?)?0*(\d+)$/i);
    if (!n) throw new NotFoundException('Código inválido');
    const ativo = await this.db.query.ativos.findFirst({
      where: eq(ativos.codigo, Number(n[1])),
      columns: { id: true, codigo: true, tipo: true, marca: true, modelo: true, responsavelId: true, clienteId: true, setorId: true },
    });
    if (!ativo) throw new NotFoundException('Equipamento não encontrado');
    const visivel =
      ehEquipeTi(u.perfil) ||
      ativo.responsavelId === u.id ||
      (u.perfil === 'GESTOR' && ativo.clienteId === u.clienteId);
    // Quem não pode ver a ficha ainda pode abrir chamado para o equipamento do próprio cliente
    const podeAbrirChamado = visivel || ativo.clienteId === u.clienteId;
    if (!podeAbrirChamado) throw new ForbiddenException('Este equipamento não é da sua organização');
    return { id: ativo.id, codigo: ativo.codigo, descricao: [ativo.tipo, ativo.marca, ativo.modelo].filter(Boolean).join(' '), podeVer: visivel };
  }

  // =====================================================================
  // Cadastro e edição
  // =====================================================================

  async criar(dto: AtivoDto, u: UsuarioAutenticado) {
    this.exigirTi(u);
    const vinculos = await this.resolverVinculos(dto);
    const ativo = await this.salvar(() =>
      this.db.transaction(async (tx) => {
        const [novo] = await tx
          .insert(ativos)
          .values({ ...this.campos(dto), tipo: dto.tipo.trim(), status: dto.status ?? (vinculos.responsavelId ? 'EM_USO' : 'DISPONIVEL'), ...vinculos })
          .returning();
        await this.historico(tx, novo.id, 'CADASTRO', `Cadastrado por ${u.nome}`, u.id, null, { local: await this.descreverLocal(tx, novo) });
        return novo;
      }),
    );
    await this.auditar(u.id, 'CRIAR', ativo, `Cadastrou ${this.nome(ativo)}`);
    if (dto.gerarTermo && ativo.responsavelId) await this.gerarTermo(ativo.id, u);
    return this.detalhar(ativo.id, u);
  }

  async atualizar(id: string, dto: AtualizarAtivoDto, u: UsuarioAutenticado) {
    this.exigirTi(u);
    const atual = await this.buscar(id);
    const vinculos = await this.resolverVinculos({
      clienteId: dto.clienteId ?? atual.clienteId,
      setorId: dto.setorId !== undefined ? dto.setorId : atual.setorId,
      salaId: dto.salaId !== undefined ? dto.salaId : atual.salaId,
      responsavelId: dto.responsavelId !== undefined ? dto.responsavelId : atual.responsavelId,
    });
    const campos = { ...this.campos(dto), ...(dto.tipo && { tipo: dto.tipo.trim() }), ...(dto.status && { status: dto.status }), ...vinculos };

    const ativo = await this.salvar(() =>
      this.db.transaction(async (tx) => {
        const [novo] = await tx.update(ativos).set(campos).where(eq(ativos.id, id)).returning();

        // Histórico: transferência, status e demais campos em entradas separadas
        const mudouLocal =
          atual.responsavelId !== novo.responsavelId || atual.setorId !== novo.setorId || atual.salaId !== novo.salaId;
        if (mudouLocal) {
          const de = await this.descreverLocal(tx, atual);
          const para = await this.descreverLocal(tx, novo);
          await this.historico(tx, id, 'TRANSFERENCIA', `Transferido de ${de} para ${para}`, u.id, null, {
            de: { responsavelId: atual.responsavelId, setorId: atual.setorId, salaId: atual.salaId },
            para: { responsavelId: novo.responsavelId, setorId: novo.setorId, salaId: novo.salaId },
          });
          // Termo antigo deixa de valer se o equipamento mudou de mãos
          if (atual.responsavelId !== novo.responsavelId) {
            await tx
              .update(termos)
              .set({ canceladoEm: new Date() })
              .where(and(eq(termos.ativoId, id), isNull(termos.aceitoEm), isNull(termos.canceladoEm)));
          }
        }
        if (atual.status !== novo.status) {
          await this.historico(tx, id, 'STATUS', `Situação: ${NOMES_STATUS_ATIVO[atual.status]} → ${NOMES_STATUS_ATIVO[novo.status]}`, u.id, null, {
            de: atual.status,
            para: novo.status,
          });
        }
        const alterados = (Object.keys(ROTULOS) as (keyof Ativo)[]).filter((k) => String(atual[k] ?? '') !== String(novo[k] ?? ''));
        if (alterados.length) {
          await this.historico(tx, id, 'EDICAO', `Alterou ${alterados.map((k) => ROTULOS[k]).join(', ')}`, u.id, null, {
            antes: Object.fromEntries(alterados.map((k) => [k, atual[k]])),
            depois: Object.fromEntries(alterados.map((k) => [k, novo[k]])),
          });
        }
        return novo;
      }),
    );

    const descricao =
      ativo.status === 'DESCARTADO' && atual.status !== 'DESCARTADO' ? `Deu baixa (descarte) em ${this.nome(ativo)}` : `Atualizou ${this.nome(ativo)}`;
    await this.auditar(u.id, 'ATUALIZAR', ativo, descricao);
    if (atual.responsavelId !== ativo.responsavelId && ativo.responsavelId) {
      // Um aviso só: com termo, ele já leva direto para o aceite
      if (dto.gerarTermo) await this.gerarTermo(ativo.id, u);
      else {
        await this.notificacoes.notificar([ativo.responsavelId], {
          titulo: `Equipamento sob sua responsabilidade: ${this.nome(ativo)}`,
          link: `/patrimonio/${ativo.id}`,
        }, u.id);
      }
    }
    return this.detalhar(id, u);
  }

  /** Anotação manual de manutenção (troca de peça, formatação, limpeza…). */
  async anotar(id: string, texto: string, u: UsuarioAutenticado) {
    this.exigirTi(u);
    await this.buscar(id);
    await this.historico(this.db, id, 'MANUTENCAO', texto.trim(), u.id);
    return this.detalhar(id, u);
  }

  // =====================================================================
  // Termo de responsabilidade
  // =====================================================================

  async gerarTermo(ativoId: string, u: UsuarioAutenticado) {
    this.exigirTi(u);
    const ativo = await this.db.query.ativos.findFirst({
      where: eq(ativos.id, ativoId),
      with: {
        responsavel: true,
        setor: { with: { unidade: true } },
        sala: true,
      },
    });
    if (!ativo) throw new NotFoundException('Equipamento não encontrado');
    if (!ativo.responsavel) throw new BadRequestException('Defina o responsável antes de gerar o termo');
    const amb = await this.db.query.ambientes.findFirst({ where: eq(ambientes.id, this.ctx.atual()) });
    const org = amb && { nomeOrganizacao: amb.nome };

    const termo = await this.db.transaction(async (tx) => {
      // só um termo pendente por equipamento
      await tx
        .update(termos)
        .set({ canceladoEm: new Date() })
        .where(and(eq(termos.ativoId, ativoId), isNull(termos.aceitoEm), isNull(termos.canceladoEm)));
      const [t] = await tx
        .insert(termos)
        .values({
          ativoId,
          usuarioId: ativo.responsavel!.id,
          geradoPorId: u.id,
          conteudo: textoTermo({
            organizacao: org?.nomeOrganizacao ?? 'a organização',
            pessoa: ativo.responsavel!,
            ativo,
            codigo: codigoAtivo(ativo.codigo),
            local: [ativo.setor?.unidade.nome, ativo.setor?.nome, ativo.sala?.nome].filter(Boolean).join(' · '),
          }),
        })
        .returning();
      await this.historico(tx, ativoId, 'TERMO', `Termo de responsabilidade gerado para ${ativo.responsavel!.nome}`, u.id, null, { termoId: t.id });
      return t;
    });

    await this.notificacoes.notificar([ativo.responsavel.id], {
      titulo: 'Termo de responsabilidade para aceitar',
      texto: `${this.nome(ativo)} está sob sua responsabilidade. Leia e aceite o termo.`,
      link: `/termos/${termo.id}`,
    }, u.id);
    await this.auditar(u.id, 'TERMO', ativo, `Gerou o termo de ${this.nome(ativo)} para ${ativo.responsavel.nome}`);
    return { id: termo.id };
  }

  async obterTermo(id: string, u: UsuarioAutenticado) {
    const termo = await this.db.query.termos.findFirst({
      where: eq(termos.id, id),
      with: {
        usuario: { columns: { id: true, nome: true, email: true } },
        geradoPor: { columns: { nome: true } },
        ativo: { columns: { id: true, codigo: true, tipo: true, marca: true, modelo: true } },
      },
    });
    if (!termo) throw new NotFoundException('Termo não encontrado');
    if (!ehEquipeTi(u.perfil) && termo.usuarioId !== u.id) throw new ForbiddenException('Este termo não é seu');
    return termo;
  }

  async aceitarTermo(id: string, u: UsuarioAutenticado, ip?: string) {
    const termo = await this.db.query.termos.findFirst({ where: eq(termos.id, id) });
    if (!termo) throw new NotFoundException('Termo não encontrado');
    if (termo.usuarioId !== u.id) throw new ForbiddenException('Só a pessoa responsável pode aceitar o termo');
    if (termo.canceladoEm) throw new BadRequestException('Este termo foi substituído. Veja o termo mais recente.');
    if (termo.aceitoEm) return this.obterTermo(id, u);

    await this.db.transaction(async (tx) => {
      await tx.update(termos).set({ aceitoEm: new Date(), aceiteIp: ip ?? null }).where(and(eq(termos.id, id), isNull(termos.aceitoEm)));
      await this.historico(tx, termo.ativoId, 'TERMO', `${u.nome} aceitou o termo de responsabilidade`, u.id, null, { termoId: id, ip });
    });
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: 'ACEITAR_TERMO',
      entidade: 'Termo',
      entidadeId: id,
      descricao: 'Aceitou um termo de responsabilidade de equipamento',
      ip,
    });
    return this.obterTermo(id, u);
  }

  meusTermos(u: UsuarioAutenticado) {
    return this.db.query.termos.findMany({
      where: and(eq(termos.usuarioId, u.id), isNull(termos.canceladoEm)),
      orderBy: desc(termos.criadoEm),
      columns: { conteudo: false },
      with: { ativo: { columns: { id: true, codigo: true, tipo: true, marca: true, modelo: true } } },
    });
  }

  // =====================================================================
  // Auxiliares (usados também pela importação)
  // =====================================================================

  campos(dto: Partial<AtivoDto>) {
    return {
      patrimonio: limpar(dto.patrimonio),
      marca: limpar(dto.marca),
      modelo: limpar(dto.modelo),
      numeroSerie: limpar(dto.numeroSerie),
      hostname: limpar(dto.hostname),
      especificacoes: limpar(dto.especificacoes),
      observacoes: limpar(dto.observacoes),
      fornecedor: limpar(dto.fornecedor),
      notaFiscal: limpar(dto.notaFiscal),
      dataAquisicao: dto.dataAquisicao,
      valorAquisicao: dto.valorAquisicao,
      garantiaAte: dto.garantiaAte,
    };
  }

  /**
   * Coerência dos vínculos: setor do mesmo cliente, sala do setor (se só a sala vier,
   * o setor é deduzido) e responsável ativo do mesmo cliente (ou da equipe de TI).
   */
  async resolverVinculos(d: { clienteId?: string | null; setorId?: string | null; salaId?: string | null; responsavelId?: string | null }) {
    const clienteId = await this.clientes.resolverClienteId(d.clienteId);
    let setorId = d.setorId ?? null;
    const salaId = d.salaId ?? null;
    if (salaId) {
      const sala = await this.db.query.salas.findFirst({ where: eq(salas.id, salaId) });
      if (!sala) throw new NotFoundException('Sala não encontrada');
      if (setorId && sala.setorId !== setorId) throw new BadRequestException('A sala não pertence ao setor informado');
      setorId = sala.setorId;
    }
    if (setorId && (await this.org.clienteDoSetor(setorId)) !== clienteId) {
      throw new BadRequestException('O setor não pertence a este cliente');
    }
    const responsavelId = d.responsavelId ?? null;
    if (responsavelId) {
      const r = await this.db.query.usuarios.findFirst({ where: eq(usuarios.id, responsavelId) });
      if (!r?.ativo) throw new BadRequestException('Responsável não encontrado ou inativo');
      if (!ehEquipeTi(r.perfil) && r.clienteId !== clienteId) throw new BadRequestException('O responsável é de outro cliente');
    }
    return { clienteId, setorId, salaId, responsavelId };
  }

  async historico(
    tx: Tx | Db,
    ativoId: string,
    tipo: TipoHistorico,
    texto: string,
    autorId: string | null,
    chamadoId?: string | null,
    dados?: Record<string, unknown>,
  ) {
    await tx.insert(ativoHistorico).values({ ativoId, tipo, texto, autorId, chamadoId: chamadoId ?? null, dados });
  }

  /** "Maria Souza · Sede · RH · Sala 3" */
  async descreverLocal(tx: Tx | Db, a: Pick<Ativo, 'responsavelId' | 'setorId' | 'salaId'>) {
    const partes: string[] = [];
    if (a.responsavelId) {
      const r = await tx.query.usuarios.findFirst({ where: eq(usuarios.id, a.responsavelId), columns: { nome: true } });
      if (r) partes.push(r.nome);
    }
    if (a.setorId) {
      const [s] = await tx
        .select({ setor: setores.nome, unidade: unidades.nome })
        .from(setores)
        .innerJoin(unidades, eq(unidades.id, setores.unidadeId))
        .where(eq(setores.id, a.setorId));
      if (s) partes.push(s.unidade, s.setor);
    }
    if (a.salaId) {
      const s = await tx.query.salas.findFirst({ where: eq(salas.id, a.salaId), columns: { nome: true } });
      if (s) partes.push(s.nome);
    }
    return partes.length ? partes.join(' · ') : 'sem responsável/local';
  }

  nome(a: Pick<Ativo, 'codigo' | 'tipo' | 'marca' | 'modelo'>) {
    return `${codigoAtivo(a.codigo)} ${[a.tipo, a.marca, a.modelo].filter(Boolean).join(' ')}`;
  }

  async buscar(id: string) {
    const a = await this.db.query.ativos.findFirst({ where: eq(ativos.id, id) });
    if (!a) throw new NotFoundException('Equipamento não encontrado');
    return a;
  }

  exigirTi(u: UsuarioAutenticado) {
    if (!ehEquipeTi(u.perfil)) throw new ForbiddenException('Ação exclusiva da equipe de TI');
  }

  private async salvar<T>(fn: () => Promise<T>) {
    try {
      return await fn();
    } catch (e) {
      if (ehViolacaoUnica(e)) throw new ConflictException('Já existe um equipamento com esse número de patrimônio');
      throw e;
    }
  }

  auditar(usuarioId: string, acao: string, a: Ativo, descricao: string) {
    return this.auditoria.registrar({ usuarioId, acao, entidade: 'Ativo', entidadeId: a.id, descricao });
  }

  /** Garantias que vencem em até 30 dias (para listas e alertas). */
  garantiasVencendo() {
    return this.db.query.ativos.findMany({
      where: and(ne(ativos.status, 'DESCARTADO'), isNotNull(ativos.garantiaAte), lte(ativos.garantiaAte, sql`current_date + 30`)),
      columns: { id: true, codigo: true, tipo: true, marca: true, modelo: true, garantiaAte: true },
      orderBy: asc(ativos.garantiaAte),
    });
  }
}
