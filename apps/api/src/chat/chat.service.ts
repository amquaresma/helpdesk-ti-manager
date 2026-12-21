import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, ilike, inArray, lt, ne, or, sql } from 'drizzle-orm';
import { AnexosService } from '../anexos/anexos.module';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { ehEquipeTi, UsuarioAutenticado } from '../common/tipos';
import type { Perfil } from '../db/schema';
import { Db, ehViolacaoUnica, InjectDb } from '../db/db.module';
import { clientes, conversaMembros, conversas, mensagens, usuarios } from '../db/schema';
import { TempoReal } from '../tempo-real/tempo-real.service';
import { CriarCanalDto, EditarCanalDto } from './chat.dto';

type Conversa = typeof conversas.$inferSelect;
type Pessoa = { id: string; perfil: string; clienteId: string | null; ativo: boolean };

const MAX_TEXTO = 4000;
const POR_PAGINA = 50;

/**
 * Chat interno.
 * Quem vê o quê:
 *  - Canal público: equipe de TI vê todos; os demais, os do próprio cliente (#geral na TI interna).
 *  - Canal privado: só os membros. Nem o administrador do sistema lê sem ser membro.
 *  - Conversa direta: só as duas pessoas. Ninguém mais lê, nem o administrador.
 *  - Conversa direta só com quem é do mesmo cliente ou da equipe de TI.
 * A auditoria registra criação de canal e entrada/saída de pessoas, nunca o conteúdo das mensagens.
 */
@Injectable()
export class ChatService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly anexos: AnexosService,
    private readonly auditoria: AuditoriaService,
    private readonly tempoReal: TempoReal,
  ) {}

  // =====================================================================
  // Regras de acesso
  // =====================================================================

  /** Canal que a pessoa pode enxergar sem ser membro (público e do escopo dela). */
  private canalVisivel(c: Conversa, u: { perfil: string; clienteId: string | null }) {
    if (c.tipo !== 'CANAL' || c.privado) return false;
    if (ehEquipeTi(u.perfil as Perfil)) return true;
    return !!c.clienteId && c.clienteId === u.clienteId;
  }

  /** Pode participar de um canal com esse escopo (usado ao adicionar pessoas). */
  private cabeNoCanal(c: Conversa, p: Pessoa) {
    if (!p.ativo) return false;
    if (ehEquipeTi(p.perfil as Perfil)) return true;
    return !!c.clienteId && c.clienteId === p.clienteId;
  }

  private podeConversarCom(u: UsuarioAutenticado, p: Pessoa) {
    if (!p.ativo || p.id === u.id) return false;
    if (ehEquipeTi(u.perfil) || ehEquipeTi(p.perfil as Perfil)) return true;
    return !!u.clienteId && p.clienteId === u.clienteId;
  }

  private async membro(conversaId: string, usuarioId: string) {
    return this.db.query.conversaMembros.findFirst({
      where: and(eq(conversaMembros.conversaId, conversaId), eq(conversaMembros.usuarioId, usuarioId)),
    });
  }

  /** Para ler: membro, ou canal público visível. */
  private async paraLer(id: string, u: UsuarioAutenticado) {
    const c = await this.db.query.conversas.findFirst({ where: eq(conversas.id, id) });
    if (!c) throw new NotFoundException('Conversa não encontrada');
    const m = await this.membro(id, u.id);
    if (!m && !this.canalVisivel(c, u)) throw new NotFoundException('Conversa não encontrada');
    return { c, m };
  }

  /** Para escrever: só membro, e conversa não arquivada. */
  private async paraEscrever(id: string, u: UsuarioAutenticado) {
    const { c, m } = await this.paraLer(id, u);
    if (!m) throw new ForbiddenException('Entre no canal para mandar mensagens');
    if (c.arquivado) throw new BadRequestException('Este canal está arquivado');
    return { c, m };
  }

  /** Administrar canal: administrador do canal, ou ADMIN do sistema em canal público. */
  private async paraAdministrar(id: string, u: UsuarioAutenticado) {
    const { c, m } = await this.paraLer(id, u);
    if (c.tipo !== 'CANAL') throw new BadRequestException('Só canais têm administração');
    if (!m?.administrador && !(u.perfil === 'ADMIN' && !c.privado)) {
      throw new ForbiddenException('Só quem administra o canal pode fazer isso');
    }
    return c;
  }

  async idsMembros(conversaId: string) {
    const r = await this.db
      .select({ id: conversaMembros.usuarioId })
      .from(conversaMembros)
      .where(eq(conversaMembros.conversaId, conversaId));
    return r.map((x) => x.id);
  }

  /** Usado pelo "digitando…": só membro avisa, e só os membros recebem. */
  async membrosSeParticipa(conversaId: string, usuarioId: string) {
    if (!(await this.membro(conversaId, usuarioId))) return null;
    return this.idsMembros(conversaId);
  }

  // =====================================================================
  // Lista de conversas
  // =====================================================================

  async listar(u: UsuarioAutenticado) {
    const minhas = await this.db
      .select({ c: conversas, m: conversaMembros })
      .from(conversaMembros)
      .innerJoin(conversas, eq(conversas.id, conversaMembros.conversaId))
      .where(eq(conversaMembros.usuarioId, u.id));

    const idsMinhas = minhas.map((x) => x.c.id);
    // Canais públicos do meu escopo em que ainda não entrei
    const outros = (
      await this.db
        .select()
        .from(conversas)
        .where(
          and(
            eq(conversas.tipo, 'CANAL'),
            eq(conversas.privado, false),
            eq(conversas.arquivado, false),
            idsMinhas.length ? sql`${conversas.id} not in ${idsMinhas}` : undefined,
            ehEquipeTi(u.perfil) ? undefined : u.clienteId ? eq(conversas.clienteId, u.clienteId) : sql`false`,
          ),
        )
    ).filter((c) => this.canalVisivel(c, u));

    const naoLidas = await this.contarNaoLidas(u.id);
    const ultimas = await this.ultimasMensagens(idsMinhas);
    const outrosLados = await this.outroLadoDasDiretas(
      minhas.filter((x) => x.c.tipo === 'DIRETA').map((x) => x.c),
      u.id,
    );

    const lista = [
      ...minhas.map(({ c, m }) => ({
        ...this.resumo(c),
        participando: true,
        souAdministrador: m.administrador,
        silenciada: m.silenciada,
        naoLidas: naoLidas.get(c.id) ?? 0,
        ultimaMensagem: ultimas.get(c.id) ?? null,
        outro: outrosLados.get(c.id) ?? null,
      })),
      ...outros.map((c) => ({
        ...this.resumo(c),
        participando: false,
        souAdministrador: false,
        silenciada: false,
        naoLidas: 0,
        ultimaMensagem: null,
        outro: null,
      })),
    ];
    // Mais recentes primeiro; sem mensagem, pela data de criação
    return lista.sort(
      (a, b) =>
        +new Date(b.ultimaMensagemEm ?? b.criadoEm) - +new Date(a.ultimaMensagemEm ?? a.criadoEm),
    );
  }

  /** Total para o selo do menu (ignora conversas silenciadas). */
  async totalNaoLidas(usuarioId: string) {
    const mapa = await this.contarNaoLidas(usuarioId, true);
    let total = 0;
    mapa.forEach((n) => (total += n));
    return { total };
  }

  private resumo(c: Conversa) {
    return {
      id: c.id,
      tipo: c.tipo,
      nome: c.nome,
      descricao: c.descricao,
      privado: c.privado,
      clienteId: c.clienteId,
      arquivado: c.arquivado,
      ultimaMensagemEm: c.ultimaMensagemEm,
      criadoEm: c.criadoEm,
    };
  }

  private async contarNaoLidas(usuarioId: string, semSilenciadas = false) {
    const r = await this.db.execute<{ conversa_id: string; n: number }>(sql`
      select m.conversa_id, count(*)::int as n
        from ${mensagens} m
        join ${conversaMembros} cm on cm.conversa_id = m.conversa_id and cm.usuario_id = ${usuarioId}
       where m.criado_em > coalesce(cm.lido_ate, cm.entrou_em)
         and m.autor_id is not null          -- aviso automático ("Ana entrou") não conta
         and m.autor_id <> ${usuarioId}
         and m.apagada_em is null
         ${semSilenciadas ? sql`and not cm.silenciada` : sql``}
       group by m.conversa_id`);
    return new Map(r.rows.map((x) => [x.conversa_id, Number(x.n)]));
  }

  private async ultimasMensagens(ids: string[]) {
    if (!ids.length) return new Map<string, { texto: string; autorNome: string | null; criadoEm: Date }>();
    const r = await this.db.execute<{ conversa_id: string; texto: string; apagada_em: Date | null; autor_nome: string | null; criado_em: Date; anexos: number }>(sql`
      select distinct on (m.conversa_id) m.conversa_id, m.texto, m.apagada_em, u.nome as autor_nome, m.criado_em,
             (select count(*)::int from anexos a where a.mensagem_id = m.id) as anexos
        from ${mensagens} m
        left join ${usuarios} u on u.id = m.autor_id
       where m.conversa_id in ${ids}
       order by m.conversa_id, m.criado_em desc`);
    return new Map(
      r.rows.map((x) => [
        x.conversa_id,
        {
          texto: x.apagada_em ? 'Mensagem apagada' : x.texto || (x.anexos ? '📎 Arquivo' : ''),
          autorNome: x.autor_nome,
          criadoEm: x.criado_em,
        },
      ]),
    );
  }

  private async outroLadoDasDiretas(diretas: Conversa[], meuId: string) {
    const mapa = new Map<string, { id: string; nome: string; status: string; cargo: string | null }>();
    const ids = diretas.map((c) => c.chaveDireta!.split(':').find((x) => x !== meuId)!).filter(Boolean);
    if (!ids.length) return mapa;
    const pessoas = await this.db
      .select({ id: usuarios.id, nome: usuarios.nome, status: usuarios.status, cargo: usuarios.cargo })
      .from(usuarios)
      .where(inArray(usuarios.id, ids));
    const porId = new Map(pessoas.map((p) => [p.id, p]));
    for (const c of diretas) {
      const outro = porId.get(c.chaveDireta!.split(':').find((x) => x !== meuId)!);
      if (outro) mapa.set(c.id, outro);
    }
    return mapa;
  }

  async detalhe(id: string, u: UsuarioAutenticado) {
    const { c, m } = await this.paraLer(id, u);
    const [{ total }] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(conversaMembros)
      .where(eq(conversaMembros.conversaId, id));
    const outro = c.tipo === 'DIRETA' ? (await this.outroLadoDasDiretas([c], u.id)).get(c.id) ?? null : null;
    return {
      ...this.resumo(c),
      participando: !!m,
      souAdministrador: !!m?.administrador || (u.perfil === 'ADMIN' && c.tipo === 'CANAL' && !c.privado),
      silenciada: !!m?.silenciada,
      totalMembros: total,
      outro,
    };
  }

  // =====================================================================
  // Pessoas (nova conversa / adicionar no canal)
  // =====================================================================

  async pessoas(u: UsuarioAutenticado, busca?: string, canalId?: string) {
    let canal: Conversa | undefined;
    if (canalId) canal = await this.paraAdministrar(canalId, u);
    const lista = await this.db
      .select({
        id: usuarios.id,
        nome: usuarios.nome,
        email: usuarios.email,
        perfil: usuarios.perfil,
        cargo: usuarios.cargo,
        status: usuarios.status,
        clienteId: usuarios.clienteId,
        ativo: usuarios.ativo,
        cliente: clientes.nome,
      })
      .from(usuarios)
      .leftJoin(clientes, eq(clientes.id, usuarios.clienteId))
      .where(
        and(
          eq(usuarios.ativo, true),
          ne(usuarios.id, u.id),
          busca ? or(ilike(usuarios.nome, `%${busca}%`), ilike(usuarios.email, `%${busca}%`)) : undefined,
        ),
      )
      .orderBy(asc(usuarios.nome))
      .limit(200);
    return lista
      .filter((p) => (canal ? this.cabeNoCanal(canal, p) : this.podeConversarCom(u, p)))
      .slice(0, 50)
      .map(({ ativo: _a, ...p }) => p);
  }

  // =====================================================================
  // Canais
  // =====================================================================

  async criarCanal(dto: CriarCanalDto, u: UsuarioAutenticado) {
    if (u.perfil === 'COLABORADOR') throw new ForbiddenException('Só gestores e a equipe de TI criam canais');
    let clienteId = dto.clienteId ?? null;
    if (dto.organizacao && !clienteId) {
      if (u.clienteId) clienteId = u.clienteId;
      else {
        const principal = await this.db.query.clientes.findFirst({ where: eq(clientes.principal, true), columns: { id: true } });
        if (!principal) throw new BadRequestException('Escolha o cliente do canal');
        clienteId = principal.id;
      }
    }
    if (u.perfil === 'GESTOR' && clienteId !== u.clienteId) {
      throw new ForbiddenException('Você só pode criar canais da sua organização');
    }
    if (clienteId) {
      const cl = await this.db.query.clientes.findFirst({ where: eq(clientes.id, clienteId) });
      if (!cl) throw new BadRequestException('Cliente inválido');
    }
    const nome = this.normalizarNome(dto.nome);

    let canal: Conversa;
    try {
      [canal] = await this.db
        .insert(conversas)
        .values({ tipo: 'CANAL', nome, descricao: dto.descricao?.trim() || null, privado: !!dto.privado, clienteId, criadoPorId: u.id })
        .returning();
    } catch (e) {
      if (ehViolacaoUnica(e)) throw new BadRequestException(`Já existe um canal #${nome}`);
      throw e;
    }
    await this.db.insert(conversaMembros).values({ conversaId: canal.id, usuarioId: u.id, administrador: true });
    await this.sistema(canal.id, `${u.nome} criou o canal #${nome}`);
    if (dto.membros?.length) await this.incluir(canal, dto.membros, u, false);

    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: 'CRIAR',
      entidade: 'Canal',
      entidadeId: canal.id,
      descricao: `Criou o canal ${canal.privado ? 'privado ' : ''}#${nome}`,
    });
    this.tempoReal.paraUsuarios(await this.idsMembros(canal.id), 'chat:conversas');
    if (!canal.privado) clienteId ? this.tempoReal.paraAmbiente('chat:conversas') : this.tempoReal.paraEquipeTi('chat:conversas');
    return this.detalhe(canal.id, u);
  }

  private normalizarNome(nome: string) {
    const n = nome
      .trim()
      .replace(/^#/, '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    if (n.length < 2) throw new BadRequestException('Nome do canal muito curto');
    return n;
  }

  async editarCanal(id: string, dto: EditarCanalDto, u: UsuarioAutenticado) {
    const c = await this.paraAdministrar(id, u);
    const nome = dto.nome !== undefined ? this.normalizarNome(dto.nome) : undefined;
    try {
      await this.db
        .update(conversas)
        .set({ nome, descricao: dto.descricao === undefined ? undefined : dto.descricao.trim() || null, arquivado: dto.arquivado })
        .where(eq(conversas.id, id));
    } catch (e) {
      if (ehViolacaoUnica(e)) throw new BadRequestException(`Já existe um canal #${nome}`);
      throw e;
    }
    if (dto.arquivado !== undefined && dto.arquivado !== c.arquivado) {
      await this.sistema(id, `${u.nome} ${dto.arquivado ? 'arquivou' : 'reabriu'} o canal`);
      await this.auditoria.registrar({
        usuarioId: u.id,
        acao: 'ATUALIZAR',
        entidade: 'Canal',
        entidadeId: id,
        descricao: `${dto.arquivado ? 'Arquivou' : 'Reabriu'} o canal #${c.nome}`,
      });
    } else if (nome && nome !== c.nome) {
      await this.sistema(id, `${u.nome} renomeou o canal para #${nome}`);
    }
    this.tempoReal.paraUsuarios(await this.idsMembros(id), 'chat:conversas');
    return this.detalhe(id, u);
  }

  async entrar(id: string, u: UsuarioAutenticado) {
    const { c, m } = await this.paraLer(id, u);
    if (m) return this.detalhe(id, u);
    if (c.arquivado) throw new BadRequestException('Este canal está arquivado');
    await this.db.insert(conversaMembros).values({ conversaId: id, usuarioId: u.id }).onConflictDoNothing();
    await this.sistema(id, `${u.nome} entrou no canal`);
    this.tempoReal.paraUsuarios(await this.idsMembros(id), 'chat:conversas');
    return this.detalhe(id, u);
  }

  async sair(id: string, u: UsuarioAutenticado) {
    const { c, m } = await this.paraLer(id, u);
    if (c.tipo !== 'CANAL') throw new BadRequestException('Não dá para sair de uma conversa direta');
    if (!m) return { ok: true };
    await this.remover(c, u.id, u, `${u.nome} saiu do canal`);
    return { ok: true };
  }

  async membros(id: string, u: UsuarioAutenticado) {
    await this.paraLer(id, u);
    return this.db
      .select({
        id: usuarios.id,
        nome: usuarios.nome,
        cargo: usuarios.cargo,
        perfil: usuarios.perfil,
        status: usuarios.status,
        administrador: conversaMembros.administrador,
      })
      .from(conversaMembros)
      .innerJoin(usuarios, eq(usuarios.id, conversaMembros.usuarioId))
      .where(eq(conversaMembros.conversaId, id))
      .orderBy(desc(conversaMembros.administrador), asc(usuarios.nome));
  }

  async adicionar(id: string, usuarioIds: string[], u: UsuarioAutenticado) {
    const c = await this.paraAdministrar(id, u);
    if (c.arquivado) throw new BadRequestException('Este canal está arquivado');
    await this.incluir(c, usuarioIds, u, true);
    return this.membros(id, u);
  }

  private async incluir(c: Conversa, usuarioIds: string[], u: UsuarioAutenticado, auditar: boolean) {
    const ids = [...new Set(usuarioIds)].filter((x) => x !== u.id);
    if (!ids.length) return;
    const pessoas = await this.db
      .select({ id: usuarios.id, nome: usuarios.nome, perfil: usuarios.perfil, clienteId: usuarios.clienteId, ativo: usuarios.ativo })
      .from(usuarios)
      .where(inArray(usuarios.id, ids));
    if (pessoas.length !== ids.length || pessoas.some((p) => !this.cabeNoCanal(c, p))) {
      throw new BadRequestException('Alguma pessoa escolhida não pode participar deste canal');
    }
    const novos = await this.db
      .insert(conversaMembros)
      .values(pessoas.map((p) => ({ conversaId: c.id, usuarioId: p.id })))
      .onConflictDoNothing()
      .returning({ id: conversaMembros.usuarioId });
    if (!novos.length) return;
    const nomes = pessoas.filter((p) => novos.some((n) => n.id === p.id)).map((p) => p.nome);
    await this.sistema(c.id, `${u.nome} adicionou ${nomes.join(', ')}`);
    if (auditar) {
      await this.auditoria.registrar({
        usuarioId: u.id,
        acao: 'ATUALIZAR',
        entidade: 'Canal',
        entidadeId: c.id,
        descricao: `Adicionou ${nomes.join(', ')} ao canal #${c.nome}`,
      });
    }
    this.tempoReal.paraUsuarios(await this.idsMembros(c.id), 'chat:conversas');
  }

  async removerMembro(id: string, usuarioId: string, u: UsuarioAutenticado) {
    if (usuarioId === u.id) return this.sair(id, u);
    const c = await this.paraAdministrar(id, u);
    const alvo = await this.db.query.usuarios.findFirst({ where: eq(usuarios.id, usuarioId), columns: { nome: true } });
    if (!alvo || !(await this.membro(id, usuarioId))) throw new NotFoundException('Essa pessoa não está no canal');
    await this.remover(c, usuarioId, u, `${u.nome} removeu ${alvo.nome}`);
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: 'ATUALIZAR',
      entidade: 'Canal',
      entidadeId: id,
      descricao: `Removeu ${alvo.nome} do canal #${c.nome}`,
    });
    return this.membros(id, u);
  }

  private async remover(c: Conversa, usuarioId: string, u: UsuarioAutenticado, texto: string) {
    const antes = await this.idsMembros(c.id);
    await this.db
      .delete(conversaMembros)
      .where(and(eq(conversaMembros.conversaId, c.id), eq(conversaMembros.usuarioId, usuarioId)));
    // Canal não fica sem administrador: o mais antigo assume
    const [restaAdmin] = await this.db
      .select({ id: conversaMembros.usuarioId })
      .from(conversaMembros)
      .where(and(eq(conversaMembros.conversaId, c.id), eq(conversaMembros.administrador, true)))
      .limit(1);
    if (!restaAdmin) {
      const [maisAntigo] = await this.db
        .select({ id: conversaMembros.usuarioId })
        .from(conversaMembros)
        .where(eq(conversaMembros.conversaId, c.id))
        .orderBy(asc(conversaMembros.entrouEm))
        .limit(1);
      if (maisAntigo) {
        await this.db
          .update(conversaMembros)
          .set({ administrador: true })
          .where(and(eq(conversaMembros.conversaId, c.id), eq(conversaMembros.usuarioId, maisAntigo.id)));
      }
    }
    await this.sistema(c.id, texto);
    this.tempoReal.paraUsuarios(antes, 'chat:conversas');
    void u;
  }

  // =====================================================================
  // Conversa direta
  // =====================================================================

  async direta(usuarioId: string, u: UsuarioAutenticado) {
    const alvo = await this.db.query.usuarios.findFirst({
      where: eq(usuarios.id, usuarioId),
      columns: { id: true, perfil: true, clienteId: true, ativo: true },
    });
    if (!alvo || !this.podeConversarCom(u, alvo)) throw new BadRequestException('Não é possível conversar com essa pessoa');
    const chave = [u.id, alvo.id].sort().join(':');
    const existente = await this.db.query.conversas.findFirst({ where: eq(conversas.chaveDireta, chave) });
    if (existente) return this.detalhe(existente.id, u);

    const [c] = await this.db
      .insert(conversas)
      .values({ tipo: 'DIRETA', chaveDireta: chave, criadoPorId: u.id })
      .onConflictDoNothing()
      .returning();
    // Duas pessoas abrindo a conversa ao mesmo tempo: usa a que foi criada primeiro
    if (!c) {
      const outra = await this.db.query.conversas.findFirst({ where: eq(conversas.chaveDireta, chave) });
      return this.detalhe(outra!.id, u);
    }
    await this.db.insert(conversaMembros).values([
      { conversaId: c.id, usuarioId: u.id },
      { conversaId: c.id, usuarioId: alvo.id },
    ]);
    return this.detalhe(c.id, u);
  }

  // =====================================================================
  // Mensagens
  // =====================================================================

  async mensagensDe(id: string, u: UsuarioAutenticado, antes?: string) {
    await this.paraLer(id, u);
    const linhas = await this.db.query.mensagens.findMany({
      where: and(eq(mensagens.conversaId, id), antes ? lt(mensagens.criadoEm, new Date(antes)) : undefined),
      orderBy: desc(mensagens.criadoEm),
      limit: POR_PAGINA + 1,
      with: {
        autor: { columns: { id: true, nome: true } },
        respostaA: { columns: { id: true, texto: true, apagadaEm: true }, with: { autor: { columns: { nome: true } } } },
        anexos: { columns: { id: true, nomeOriginal: true, mimeType: true, tamanho: true } },
      },
    });
    const temMais = linhas.length > POR_PAGINA;
    return { mensagens: linhas.slice(0, POR_PAGINA).reverse().map((m) => this.formatar(m)), temMais };
  }

  private formatar(m: {
    id: string;
    conversaId: string;
    texto: string;
    autor: { id: string; nome: string } | null;
    respostaA?: { id: string; texto: string; apagadaEm: Date | null; autor: { nome: string } | null } | null;
    anexos?: { id: string; nomeOriginal: string; mimeType: string; tamanho: number }[];
    editadaEm: Date | null;
    apagadaEm: Date | null;
    criadoEm: Date;
  }) {
    const apagada = !!m.apagadaEm;
    return {
      id: m.id,
      conversaId: m.conversaId,
      texto: apagada ? '' : m.texto,
      autor: m.autor,
      sistema: !m.autor,
      respostaA: m.respostaA
        ? {
            id: m.respostaA.id,
            autorNome: m.respostaA.autor?.nome ?? null,
            texto: m.respostaA.apagadaEm ? 'Mensagem apagada' : m.respostaA.texto.slice(0, 140),
          }
        : null,
      anexos: apagada ? [] : (m.anexos ?? []),
      editadaEm: m.editadaEm,
      apagadaEm: m.apagadaEm,
      criadoEm: m.criadoEm,
    };
  }

  private async buscarFormatada(id: string) {
    const m = await this.db.query.mensagens.findFirst({
      where: eq(mensagens.id, id),
      with: {
        autor: { columns: { id: true, nome: true } },
        respostaA: { columns: { id: true, texto: true, apagadaEm: true }, with: { autor: { columns: { nome: true } } } },
        anexos: { columns: { id: true, nomeOriginal: true, mimeType: true, tamanho: true } },
      },
    });
    return this.formatar(m!);
  }

  async enviar(
    id: string,
    dados: { texto?: string; respostaAId?: string },
    arquivos: Express.Multer.File[] | undefined,
    u: UsuarioAutenticado,
  ) {
    await this.paraEscrever(id, u);
    const texto = (dados.texto ?? '').trim();
    if (!texto && !arquivos?.length) throw new BadRequestException('Mensagem vazia');
    if (texto.length > MAX_TEXTO) throw new BadRequestException(`Mensagem com mais de ${MAX_TEXTO} caracteres`);
    if (dados.respostaAId) {
      const r = await this.db.query.mensagens.findFirst({ where: eq(mensagens.id, dados.respostaAId), columns: { conversaId: true } });
      if (r?.conversaId !== id) throw new BadRequestException('Mensagem respondida inválida');
    }

    const agora = new Date();
    const [m] = await this.db
      .insert(mensagens)
      .values({ conversaId: id, autorId: u.id, texto, respostaAId: dados.respostaAId || null, criadoEm: agora })
      .returning({ id: mensagens.id });
    if (arquivos?.length) await this.anexos.salvar(arquivos, { mensagemId: m.id }, u.id);
    await this.db.update(conversas).set({ ultimaMensagemEm: agora }).where(eq(conversas.id, id));
    await this.db
      .update(conversaMembros)
      .set({ lidoAte: agora })
      .where(and(eq(conversaMembros.conversaId, id), eq(conversaMembros.usuarioId, u.id)));

    const msg = await this.buscarFormatada(m.id);
    this.tempoReal.paraUsuarios(await this.idsMembros(id), 'chat:mensagem', msg);
    return msg;
  }

  async editar(mensagemId: string, texto: string, u: UsuarioAutenticado) {
    const m = await this.db.query.mensagens.findFirst({ where: eq(mensagens.id, mensagemId) });
    if (!m) throw new NotFoundException('Mensagem não encontrada');
    await this.paraEscrever(m.conversaId, u);
    if (m.autorId !== u.id) throw new ForbiddenException('Só quem escreveu pode editar');
    if (m.apagadaEm) throw new BadRequestException('Mensagem apagada');
    const t = texto.trim();
    if (!t) throw new BadRequestException('Mensagem vazia');
    if (t.length > MAX_TEXTO) throw new BadRequestException(`Mensagem com mais de ${MAX_TEXTO} caracteres`);
    await this.db.update(mensagens).set({ texto: t, editadaEm: new Date() }).where(eq(mensagens.id, mensagemId));
    const msg = await this.buscarFormatada(mensagemId);
    this.tempoReal.paraUsuarios(await this.idsMembros(m.conversaId), 'chat:mensagem-alterada', msg);
    return msg;
  }

  /** Apaga para todos. Quem escreveu, ou quem administra o canal. Os arquivos saem do storage. */
  async apagar(mensagemId: string, u: UsuarioAutenticado) {
    const m = await this.db.query.mensagens.findFirst({ where: eq(mensagens.id, mensagemId) });
    if (!m || !m.autorId) throw new NotFoundException('Mensagem não encontrada');
    const { c, m: eu } = await this.paraLer(m.conversaId, u);
    const podeModerar = c.tipo === 'CANAL' && (eu?.administrador || (u.perfil === 'ADMIN' && !c.privado));
    if (m.autorId !== u.id && !podeModerar) throw new ForbiddenException('Você não pode apagar esta mensagem');
    if (m.apagadaEm) return this.buscarFormatada(mensagemId);
    await this.db.update(mensagens).set({ apagadaEm: new Date(), texto: '' }).where(eq(mensagens.id, mensagemId));
    await this.anexos.removerDaMensagem(mensagemId);
    const msg = await this.buscarFormatada(mensagemId);
    this.tempoReal.paraUsuarios(await this.idsMembros(m.conversaId), 'chat:mensagem-alterada', msg);
    return msg;
  }

  async marcarLida(id: string, u: UsuarioAutenticado) {
    await this.db
      .update(conversaMembros)
      .set({ lidoAte: new Date() })
      .where(and(eq(conversaMembros.conversaId, id), eq(conversaMembros.usuarioId, u.id)));
    return { ok: true };
  }

  async silenciar(id: string, silenciada: boolean, u: UsuarioAutenticado) {
    const r = await this.db
      .update(conversaMembros)
      .set({ silenciada })
      .where(and(eq(conversaMembros.conversaId, id), eq(conversaMembros.usuarioId, u.id)))
      .returning();
    if (!r.length) throw new NotFoundException('Você não participa desta conversa');
    return { silenciada };
  }

  /** Mensagem automática ("Ana entrou no canal"). */
  private async sistema(conversaId: string, texto: string) {
    const agora = new Date();
    const [m] = await this.db.insert(mensagens).values({ conversaId, autorId: null, texto, criadoEm: agora }).returning({ id: mensagens.id });
    await this.db.update(conversas).set({ ultimaMensagemEm: agora }).where(eq(conversas.id, conversaId));
    const msg = await this.buscarFormatada(m.id);
    this.tempoReal.paraUsuarios(await this.idsMembros(conversaId), 'chat:mensagem', msg);
  }
}
