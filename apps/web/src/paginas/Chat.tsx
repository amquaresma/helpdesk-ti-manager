import {
  ArrowLeft,
  Archive,
  BellOff,
  Bell,
  CornerUpLeft,
  FileText,
  Hash,
  Lock,
  LogOut,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { FormEvent, KeyboardEvent, ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, baixarBlob, enviarArquivos, LIMITE_ARQUIVO } from '../api';
import { Alerta, Botao, Campo, Entrada, Modal, Selecao } from '../componentes/ui';
import { useSessao } from '../sessao';
import { useEvento, useTempoReal } from '../tempoReal';
import { AnexoMensagem, Cliente, Conversa, EQUIPE_TI, Mensagem, PessoaChat, STATUS } from '../tipos';

// ---------------------------------------------------------------------
// Auxiliares de exibição
// ---------------------------------------------------------------------

function nomeConversa(c: Pick<Conversa, 'tipo' | 'nome' | 'outro'>) {
  return c.tipo === 'CANAL' ? `#${c.nome}` : (c.outro?.nome ?? 'Conversa');
}

function hora(iso: string) {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function dia(iso: string) {
  const d = new Date(iso);
  const hoje = new Date();
  const ontem = new Date(hoje.getTime() - 86_400_000);
  if (d.toDateString() === hoje.toDateString()) return 'Hoje';
  if (d.toDateString() === ontem.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
}

function quando(iso: string) {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? hora(iso) : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

const CORES = ['bg-sky-600', 'bg-emerald-600', 'bg-violet-600', 'bg-amber-600', 'bg-rose-600', 'bg-teal-600', 'bg-indigo-600'];
function Avatar({ nome, tamanho = 'h-9 w-9 text-sm' }: { nome: string; tamanho?: string }) {
  let h = 0;
  for (const c of nome) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const iniciais = nome
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
  return (
    <div className={`flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${tamanho} ${CORES[h % CORES.length]}`}>
      {iniciais}
    </div>
  );
}

/** Texto com quebras de linha e links clicáveis (sem HTML). */
function TextoMensagem({ texto }: { texto: string }) {
  const partes = texto.split(/(https?:\/\/[^\s<]+)/g);
  return (
    <p className="whitespace-pre-wrap break-words text-sm text-slate-800">
      {partes.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noreferrer noopener" className="text-primaria underline">
            {p}
          </a>
        ) : (
          p
        ),
      )}
    </p>
  );
}

function tamanhoLegivel(b: number) {
  return b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`;
}

/** Imagem vira miniatura; o resto, um botão de download (o arquivo exige o token). */
function AnexoChat({ a }: { a: AnexoMensagem }) {
  const [url, setUrl] = useState<string | null>(null);
  const imagem = a.mimeType.startsWith('image/');
  useEffect(() => {
    if (!imagem) return;
    let u: string | null = null;
    baixarBlob(`/anexos/${a.id}`)
      .then((b) => setUrl((u = URL.createObjectURL(b))))
      .catch(() => {});
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [a.id, imagem]);

  async function baixar() {
    const b = await baixarBlob(`/anexos/${a.id}`);
    const u = URL.createObjectURL(b);
    const link = document.createElement('a');
    link.href = u;
    link.download = a.nomeOriginal;
    link.click();
    setTimeout(() => URL.revokeObjectURL(u), 10_000);
  }

  if (imagem && url) {
    return (
      <a href={url} target="_blank" rel="noreferrer" className="mt-1 block">
        <img src={url} alt={a.nomeOriginal} className="max-h-60 max-w-xs rounded-lg border border-slate-200 object-contain" />
      </a>
    );
  }
  return (
    <button onClick={baixar} className="mt-1 flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-sm hover:bg-slate-50">
      <FileText size={18} className="text-slate-500" />
      <span className="min-w-0">
        <span className="block truncate font-medium text-slate-700">{a.nomeOriginal}</span>
        <span className="text-xs text-slate-500">{tamanhoLegivel(a.tamanho)}</span>
      </span>
    </button>
  );
}

// ---------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------

export default function Chat() {
  const { id } = useParams();
  const navegar = useNavigate();
  const { usuario } = useSessao();
  const [conversas, setConversas] = useState<Conversa[]>([]);
  const [filtro, setFiltro] = useState('');
  const [modal, setModal] = useState<'conversa' | 'canal' | null>(null);
  const espera = useRef<number | undefined>(undefined);

  const carregarConversas = useCallback(() => {
    api<Conversa[]>('/chat/conversas').then(setConversas).catch(() => {});
  }, []);
  // Várias mensagens seguidas: recarrega a lista uma vez só
  const recarregarLogo = useCallback(() => {
    window.clearTimeout(espera.current);
    espera.current = window.setTimeout(carregarConversas, 300);
  }, [carregarConversas]);

  useEffect(carregarConversas, [carregarConversas]);
  useEvento('chat:mensagem', recarregarLogo, true);
  useEvento('chat:mensagem-alterada', recarregarLogo);
  useEvento('chat:conversas', recarregarLogo);

  const visiveis = conversas.filter((c) => !filtro || nomeConversa(c).toLowerCase().includes(filtro.toLowerCase()));
  const canais = visiveis.filter((c) => c.tipo === 'CANAL' && c.participando && !c.arquivado);
  const diretas = visiveis.filter((c) => c.tipo === 'DIRETA');
  const outros = visiveis.filter((c) => c.tipo === 'CANAL' && (!c.participando || c.arquivado));
  const podeCriarCanal = !!usuario && usuario.perfil !== 'COLABORADOR';

  return (
    <div className="relative flex min-h-0 flex-1 overflow-hidden bg-white">
      {/* Lista de conversas */}
      <aside className={`${id ? 'hidden md:flex' : 'flex'} w-full flex-col border-r border-slate-200 md:w-72 lg:w-80`}>
        <div className="flex items-center gap-2 border-b border-slate-200 p-3">
          <div className="relative flex-1">
            <Search size={16} className="pointer-events-none absolute left-2.5 top-2.5 text-slate-500" />
            <input
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              placeholder="Buscar conversa"
              className="w-full rounded-lg border border-slate-200 py-2 pl-8 pr-2 text-sm outline-none focus:border-primaria"
            />
          </div>
          <button onClick={() => setModal('conversa')} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" title="Nova conversa">
            <Plus size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          <Secao titulo="Canais" acao={podeCriarCanal ? { rotulo: 'Novo canal', fazer: () => setModal('canal') } : undefined}>
            {canais.map((c) => (
              <ItemConversa key={c.id} c={c} ativo={c.id === id} />
            ))}
          </Secao>
          <Secao titulo="Conversas diretas" acao={{ rotulo: 'Nova conversa', fazer: () => setModal('conversa') }}>
            {diretas.map((c) => (
              <ItemConversa key={c.id} c={c} ativo={c.id === id} />
            ))}
            {!diretas.length && <p className="px-3 py-1 text-xs text-slate-500">Nenhuma ainda</p>}
          </Secao>
          {outros.length > 0 && (
            <Secao titulo="Outros canais">
              {outros.map((c) => (
                <ItemConversa key={c.id} c={c} ativo={c.id === id} />
              ))}
            </Secao>
          )}
        </div>
      </aside>

      {/* Conversa aberta */}
      <section className={`${id ? 'flex' : 'hidden md:flex'} min-w-0 flex-1 flex-col`}>
        {id ? (
          <ConversaAberta key={id} id={id} aoMudarLista={carregarConversas} />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-slate-500">
            <Users size={40} className="text-slate-300" />
            <p className="text-sm">Escolha uma conversa ou comece uma nova.</p>
          </div>
        )}
      </section>

      <NovaConversa aberto={modal === 'conversa'} aoFechar={() => setModal(null)} aoCriar={(c) => navegar(`/chat/${c}`)} />
      <NovoCanal aberto={modal === 'canal'} aoFechar={() => setModal(null)} aoCriar={(c) => navegar(`/chat/${c}`)} />
    </div>
  );
}

function Secao({ titulo, acao, children }: { titulo: string; acao?: { rotulo: string; fazer: () => void }; children: ReactNode }) {
  return (
    <div className="mb-3">
      <div className="flex items-center justify-between px-3 py-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{titulo}</p>
        {acao && (
          <button onClick={acao.fazer} className="text-slate-500 hover:text-primaria" title={acao.rotulo} aria-label={acao.rotulo}>
            <Plus size={14} />
          </button>
        )}
      </div>
      {children}
    </div>
  );
}

function ItemConversa({ c, ativo }: { c: Conversa; ativo: boolean }) {
  const naoLidas = c.naoLidas ?? 0;
  return (
    <Link
      to={`/chat/${c.id}`}
      className={`flex items-center gap-2.5 rounded-lg px-3 py-2 ${ativo ? 'bg-primaria/10' : 'hover:bg-slate-50'}`}
    >
      {c.tipo === 'DIRETA' && c.outro ? (
        <div className="relative">
          <Avatar nome={c.outro.nome} tamanho="h-7 w-7 text-xs" />
          <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${STATUS[c.outro.status].cor}`} />
        </div>
      ) : (
        <span className="flex h-7 w-7 items-center justify-center text-slate-500">{c.privado ? <Lock size={15} /> : <Hash size={16} />}</span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <p className={`truncate text-sm ${naoLidas && !c.silenciada ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>
            {c.tipo === 'CANAL' ? c.nome : c.outro?.nome}
          </p>
          {c.ultimaMensagem && <span className="ml-auto shrink-0 text-[11px] text-slate-500">{quando(c.ultimaMensagem.criadoEm)}</span>}
        </div>
        <p className="truncate text-xs text-slate-500">
          {!c.participando
            ? 'Canal público · entre para participar'
            : c.ultimaMensagem
              ? `${c.ultimaMensagem.autorNome && c.tipo === 'CANAL' ? `${c.ultimaMensagem.autorNome.split(' ')[0]}: ` : ''}${c.ultimaMensagem.texto}`
              : c.descricao ?? ''}
        </p>
      </div>
      {c.silenciada && <BellOff size={13} className="text-slate-300" />}
      {naoLidas > 0 && (
        <span className={`rounded-full px-1.5 text-[11px] font-semibold text-white ${c.silenciada ? 'bg-slate-300' : 'bg-primaria'}`}>{naoLidas}</span>
      )}
    </Link>
  );
}

// ---------------------------------------------------------------------
// Conversa aberta
// ---------------------------------------------------------------------

function ConversaAberta({ id, aoMudarLista }: { id: string; aoMudarLista: () => void }) {
  const { usuario } = useSessao();
  const { socket } = useTempoReal();
  const navegar = useNavigate();
  const [conversa, setConversa] = useState<Conversa | null>(null);
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [temMais, setTemMais] = useState(false);
  const [erro, setErro] = useState('');
  const [digitando, setDigitando] = useState<Record<string, { nome: string; ate: number }>>({});
  const [resposta, setResposta] = useState<Mensagem | null>(null);
  const [editando, setEditando] = useState<Mensagem | null>(null);
  const [painel, setPainel] = useState(false);
  const lista = useRef<HTMLDivElement>(null);
  const noFim = useRef(true);
  const alturaAntes = useRef<number | null>(null);

  const marcarLida = useCallback(() => {
    api(`/chat/conversas/${id}/lida`, { metodo: 'POST' })
      .then(() => window.dispatchEvent(new Event('chat:lido')))
      .catch(() => {});
  }, [id]);

  const carregar = useCallback(async () => {
    try {
      const [c, m] = await Promise.all([
        api<Conversa>(`/chat/conversas/${id}`),
        api<{ mensagens: Mensagem[]; temMais: boolean }>(`/chat/conversas/${id}/mensagens`),
      ]);
      setConversa(c);
      setMensagens(m.mensagens);
      setTemMais(m.temMais);
      noFim.current = true;
      if (c.participando) marcarLida();
    } catch (e) {
      setErro((e as Error).message);
    }
  }, [id, marcarLida]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const recarregarDetalhe = useCallback(() => {
    api<Conversa>(`/chat/conversas/${id}`).then(setConversa).catch(() => navegar('/chat'));
  }, [id, navegar]);

  // ---------- tempo real ----------
  useEvento<Mensagem>('chat:mensagem', (m) => {
    if (!m) return void carregar(); // reconectou: recarrega tudo
    if (m.conversaId !== id) return;
    setMensagens((atual) => (atual.some((x) => x.id === m.id) ? atual : [...atual, m]));
    const autorId = m.autor?.id;
    if (autorId) setDigitando(({ [autorId]: _sai, ...resto }) => resto);
    if (document.hasFocus() && conversa?.participando) marcarLida();
  }, true);
  useEvento<Mensagem>('chat:mensagem-alterada', (m) => {
    if (m.conversaId === id) setMensagens((atual) => atual.map((x) => (x.id === m.id ? m : x)));
  });
  useEvento('chat:conversas', recarregarDetalhe);
  useEvento<{ conversaId: string; usuario: { id: string; nome: string } }>('chat:digitando', (d) => {
    if (d.conversaId !== id) return;
    setDigitando((atual) => ({ ...atual, [d.usuario.id]: { nome: d.usuario.nome, ate: Date.now() + 4000 } }));
  });
  useEffect(() => {
    const t = setInterval(() => {
      setDigitando((atual) => {
        const agora = Date.now();
        const resto = Object.fromEntries(Object.entries(atual).filter(([, v]) => v.ate > agora));
        return Object.keys(resto).length === Object.keys(atual).length ? atual : resto;
      });
    }, 1000);
    return () => clearInterval(t);
  }, []);
  // Voltou para a aba: o que chegou enquanto estava fora conta como lido
  useEffect(() => {
    const foco = () => conversa?.participando && marcarLida();
    window.addEventListener('focus', foco);
    return () => window.removeEventListener('focus', foco);
  }, [conversa?.participando, marcarLida]);

  // ---------- rolagem ----------
  useLayoutEffect(() => {
    const el = lista.current;
    if (!el) return;
    if (alturaAntes.current !== null) {
      el.scrollTop = el.scrollHeight - alturaAntes.current; // carregou anteriores: fica onde estava
      alturaAntes.current = null;
    } else if (noFim.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [mensagens]);

  function aoRolar() {
    const el = lista.current!;
    noFim.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  async function carregarAnteriores() {
    const primeira = mensagens[0];
    if (!primeira) return;
    alturaAntes.current = lista.current?.scrollHeight ?? null;
    const r = await api<{ mensagens: Mensagem[]; temMais: boolean }>(
      `/chat/conversas/${id}/mensagens?antes=${encodeURIComponent(primeira.criadoEm)}`,
    );
    setMensagens((atual) => [...r.mensagens, ...atual]);
    setTemMais(r.temMais);
  }

  async function apagar(m: Mensagem) {
    if (!confirm('Apagar esta mensagem para todos?')) return;
    const r = await api<Mensagem>(`/chat/mensagens/${m.id}`, { metodo: 'DELETE' });
    setMensagens((atual) => atual.map((x) => (x.id === r.id ? r : x)));
  }

  async function entrar() {
    await api(`/chat/canais/${id}/entrar`, { metodo: 'POST' });
    aoMudarLista();
    await carregar();
  }

  if (erro) {
    return (
      <div className="p-6">
        <Alerta>{erro}</Alerta>
        <Link to="/chat" className="mt-3 inline-block text-sm text-primaria">Voltar</Link>
      </div>
    );
  }
  if (!conversa) return <div className="flex-1" />;

  const quemDigita = Object.values(digitando).map((d) => d.nome.split(' ')[0]);
  const podeModerar = conversa.tipo === 'CANAL' && conversa.souAdministrador;

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Cabeçalho */}
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 px-4">
          <Link to="/chat" className="text-slate-500 md:hidden" aria-label="Voltar">
            <ArrowLeft size={18} />
          </Link>
          {conversa.tipo === 'DIRETA' && conversa.outro ? (
            <Avatar nome={conversa.outro.nome} tamanho="h-8 w-8 text-xs" />
          ) : (
            <span className="text-slate-500">{conversa.privado ? <Lock size={18} /> : <Hash size={18} />}</span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-slate-900">{conversa.tipo === 'CANAL' ? conversa.nome : conversa.outro?.nome}</p>
            <p className="truncate text-xs text-slate-500">
              {conversa.tipo === 'DIRETA'
                ? [conversa.outro && STATUS[conversa.outro.status].nome, conversa.outro?.cargo].filter(Boolean).join(' · ')
                : conversa.descricao || `${conversa.totalMembros} participante(s)`}
            </p>
          </div>
          {conversa.participando && (
            <button
              onClick={async () => {
                await api(`/chat/conversas/${id}/preferencias`, { metodo: 'PATCH', corpo: { silenciada: !conversa.silenciada } });
                recarregarDetalhe();
                aoMudarLista();
              }}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              title={conversa.silenciada ? 'Voltar a contar mensagens novas' : 'Silenciar (não conta no selo)'}
            >
              {conversa.silenciada ? <BellOff size={18} /> : <Bell size={18} />}
            </button>
          )}
          {conversa.tipo === 'CANAL' && (
            <button
              onClick={() => setPainel((p) => !p)}
              className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm ${painel ? 'bg-slate-100 text-slate-900' : 'text-slate-500 hover:bg-slate-100'}`}
              title="Participantes"
            >
              <Users size={18} /> {conversa.totalMembros}
            </button>
          )}
        </header>

        {/* Mensagens */}
        <div ref={lista} onScroll={aoRolar} className="flex-1 overflow-y-auto px-4 py-3">
          {temMais && (
            <div className="mb-3 text-center">
              <button onClick={carregarAnteriores} className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600 hover:bg-slate-50">
                Carregar mensagens anteriores
              </button>
            </div>
          )}
          {!mensagens.length && <p className="py-10 text-center text-sm text-slate-500">Nenhuma mensagem ainda. Diga oi!</p>}
          {mensagens.map((m, i) => {
            const anterior = mensagens[i - 1];
            const novoDia = !anterior || new Date(anterior.criadoEm).toDateString() !== new Date(m.criadoEm).toDateString();
            const agrupada =
              !novoDia &&
              !!anterior &&
              !m.sistema &&
              !anterior.sistema &&
              anterior.autor?.id === m.autor?.id &&
              +new Date(m.criadoEm) - +new Date(anterior.criadoEm) < 5 * 60_000;
            return (
              <div key={m.id}>
                {novoDia && (
                  <div className="my-3 flex items-center gap-3 text-xs text-slate-500">
                    <span className="h-px flex-1 bg-slate-100" />
                    <span className="first-letter:uppercase">{dia(m.criadoEm)}</span>
                    <span className="h-px flex-1 bg-slate-100" />
                  </div>
                )}
                <LinhaMensagem
                  m={m}
                  agrupada={agrupada}
                  minha={m.autor?.id === usuario?.id}
                  podeModerar={podeModerar}
                  podeAgir={conversa.participando && !conversa.arquivado}
                  aoResponder={() => setResposta(m)}
                  aoEditar={() => setEditando(m)}
                  aoApagar={() => apagar(m)}
                />
              </div>
            );
          })}
        </div>

        <div className="h-5 px-4 text-xs text-slate-500">
          {quemDigita.length > 0 && `${quemDigita.join(', ')} ${quemDigita.length > 1 ? 'estão' : 'está'} digitando…`}
        </div>

        {/* Rodapé: escrever, entrar ou canal arquivado */}
        {conversa.arquivado ? (
          <div className="flex items-center justify-center gap-2 border-t border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
            <Archive size={16} /> Canal arquivado: só leitura.
          </div>
        ) : !conversa.participando ? (
          <div className="flex items-center justify-center gap-3 border-t border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
            Você está vendo #{conversa.nome}. <Botao onClick={entrar}>Entrar no canal</Botao>
          </div>
        ) : (
          <Compositor
            conversaId={id}
            nomeConversa={nomeConversa(conversa)}
            resposta={resposta}
            editando={editando}
            aoCancelar={() => {
              setResposta(null);
              setEditando(null);
            }}
            aoEnviar={(m) => {
              noFim.current = true;
              setMensagens((atual) => (atual.some((x) => x.id === m.id) ? atual.map((x) => (x.id === m.id ? m : x)) : [...atual, m]));
              setResposta(null);
              setEditando(null);
            }}
            aoDigitar={() => socket?.emit('chat:digitando', id)}
          />
        )}
      </div>

      {painel && conversa.tipo === 'CANAL' && (
        <PainelCanal conversa={conversa} aoFechar={() => setPainel(false)} aoMudar={() => { recarregarDetalhe(); aoMudarLista(); }} />
      )}
    </div>
  );
}

function LinhaMensagem({
  m,
  agrupada,
  minha,
  podeModerar,
  podeAgir,
  aoResponder,
  aoEditar,
  aoApagar,
}: {
  m: Mensagem;
  agrupada: boolean;
  minha: boolean;
  podeModerar: boolean;
  podeAgir: boolean;
  aoResponder: () => void;
  aoEditar: () => void;
  aoApagar: () => void;
}) {
  if (m.sistema) {
    return <p className="my-2 text-center text-xs text-slate-500">{m.texto} · {hora(m.criadoEm)}</p>;
  }
  const apagada = !!m.apagadaEm;
  return (
    <div className={`group relative flex gap-3 rounded-lg px-2 py-0.5 hover:bg-slate-50 ${agrupada ? '' : 'mt-2'}`}>
      <div className="w-9 shrink-0">
        {!agrupada && <Avatar nome={m.autor?.nome ?? '?'} />}
        {agrupada && <span className="hidden pt-1 text-[10px] text-slate-500 group-hover:block">{hora(m.criadoEm)}</span>}
      </div>
      <div className="min-w-0 flex-1">
        {!agrupada && (
          <p className="text-sm">
            <span className="font-semibold text-slate-900">{m.autor?.nome}</span>{' '}
            <span className="text-xs text-slate-500">{hora(m.criadoEm)}</span>
          </p>
        )}
        {m.respostaA && (
          <div className="mb-1 border-l-2 border-slate-300 pl-2 text-xs text-slate-500">
            <span className="font-medium">{m.respostaA.autorNome}</span>: {m.respostaA.texto}
          </div>
        )}
        {apagada ? (
          <p className="text-sm italic text-slate-500">Mensagem apagada</p>
        ) : (
          <>
            {m.texto && <TextoMensagem texto={m.texto} />}
            {m.anexos.map((a) => (
              <AnexoChat key={a.id} a={a} />
            ))}
            {m.editadaEm && <span className="text-[11px] text-slate-500">(editada)</span>}
          </>
        )}
      </div>
      {podeAgir && !apagada && (
        <div className="absolute -top-3 right-2 hidden gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5 shadow-sm group-hover:flex">
          <BotaoAcao titulo="Responder" aoClicar={aoResponder}><CornerUpLeft size={15} /></BotaoAcao>
          {minha && m.texto && <BotaoAcao titulo="Editar" aoClicar={aoEditar}><Pencil size={15} /></BotaoAcao>}
          {(minha || podeModerar) && <BotaoAcao titulo="Apagar" aoClicar={aoApagar}><Trash2 size={15} /></BotaoAcao>}
        </div>
      )}
    </div>
  );
}

function BotaoAcao({ titulo, aoClicar, children }: { titulo: string; aoClicar: () => void; children: ReactNode }) {
  return (
    <button onClick={aoClicar} title={titulo} aria-label={titulo} className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
      {children}
    </button>
  );
}

function Compositor({
  conversaId,
  nomeConversa,
  resposta,
  editando,
  aoCancelar,
  aoEnviar,
  aoDigitar,
}: {
  conversaId: string;
  nomeConversa: string;
  resposta: Mensagem | null;
  editando: Mensagem | null;
  aoCancelar: () => void;
  aoEnviar: (m: Mensagem) => void;
  aoDigitar: () => void;
}) {
  const [texto, setTexto] = useState('');
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const campo = useRef<HTMLTextAreaElement>(null);
  const seletor = useRef<HTMLInputElement>(null);
  const ultimoAviso = useRef(0);

  useEffect(() => {
    if (editando) setTexto(editando.texto);
    if (editando || resposta) campo.current?.focus();
  }, [editando, resposta]);

  // cresce com o texto, até um limite
  useLayoutEffect(() => {
    const el = campo.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [texto]);

  async function enviar(e?: FormEvent) {
    e?.preventDefault();
    const t = texto.trim();
    if ((!t && !arquivos.length) || enviando) return;
    setEnviando(true);
    setErro('');
    try {
      let m: Mensagem;
      if (editando) {
        m = await api<Mensagem>(`/chat/mensagens/${editando.id}`, { metodo: 'PATCH', corpo: { texto: t } });
      } else if (arquivos.length) {
        m = await enviarArquivos<Mensagem>(`/chat/conversas/${conversaId}/mensagens`, arquivos, {
          texto: t,
          ...(resposta && { respostaAId: resposta.id }),
        });
      } else {
        m = await api<Mensagem>(`/chat/conversas/${conversaId}/mensagens`, {
          metodo: 'POST',
          corpo: { texto: t, ...(resposta && { respostaAId: resposta.id }) },
        });
      }
      setTexto('');
      setArquivos([]);
      aoEnviar(m);
      campo.current?.focus();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  function tecla(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void enviar();
    } else if (e.key === 'Escape' && (editando || resposta)) {
      setTexto('');
      aoCancelar();
    }
  }

  function escolher(lista: FileList | null) {
    const novos = Array.from(lista ?? []);
    const grande = novos.find((f) => f.size > LIMITE_ARQUIVO);
    if (grande) return setErro(`${grande.name} passa de 10 MB`);
    setArquivos((atual) => [...atual, ...novos].slice(0, 10));
  }

  return (
    <form onSubmit={enviar} className="border-t border-slate-200 p-3">
      {(resposta || editando) && (
        <div className="mb-2 flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
          {editando ? <Pencil size={13} /> : <CornerUpLeft size={13} />}
          <span className="min-w-0 flex-1 truncate">
            {editando ? 'Editando mensagem' : `Respondendo a ${resposta!.autor?.nome}: ${resposta!.texto || 'arquivo'}`}
          </span>
          <button type="button" onClick={() => { setTexto(''); aoCancelar(); }} aria-label="Cancelar">
            <X size={14} />
          </button>
        </div>
      )}
      {arquivos.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {arquivos.map((a, i) => (
            <span key={i} className="flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-700">
              <Paperclip size={12} /> {a.name}
              <button type="button" onClick={() => setArquivos((x) => x.filter((_, j) => j !== i))} aria-label={`Tirar ${a.name}`}>
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      {erro && <p className="mb-2 text-xs text-red-600">{erro}</p>}
      <div className="flex items-end gap-2 rounded-xl border border-slate-300 px-2 py-1.5 focus-within:border-primaria">
        {!editando && (
          <>
            <button type="button" onClick={() => seletor.current?.click()} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" title="Anexar arquivo">
              <Paperclip size={18} />
            </button>
            <input ref={seletor} type="file" multiple className="hidden" onChange={(e) => { escolher(e.target.files); e.target.value = ''; }} />
          </>
        )}
        <textarea
          ref={campo}
          rows={1}
          value={texto}
          maxLength={4000}
          onChange={(e) => {
            setTexto(e.target.value);
            if (Date.now() - ultimoAviso.current > 3000) {
              ultimoAviso.current = Date.now();
              aoDigitar();
            }
          }}
          onKeyDown={tecla}
          placeholder={`Mensagem para ${nomeConversa}`}
          className="max-h-44 flex-1 resize-none bg-transparent py-1.5 text-sm outline-none"
          aria-label="Mensagem"
        />
        <button
          type="submit"
          disabled={enviando || (!texto.trim() && !arquivos.length)}
          className="rounded-lg bg-primaria p-2 text-white disabled:opacity-40"
          title="Enviar (Enter)"
          aria-label="Enviar"
        >
          <Send size={16} />
        </button>
      </div>
      <p className="mt-1 hidden text-[11px] text-slate-500 sm:block">Enter envia · Shift+Enter quebra a linha</p>
    </form>
  );
}

// ---------------------------------------------------------------------
// Participantes do canal
// ---------------------------------------------------------------------

interface Membro {
  id: string;
  nome: string;
  cargo: string | null;
  status: keyof typeof STATUS;
  administrador: boolean;
}

function PainelCanal({ conversa, aoFechar, aoMudar }: { conversa: Conversa; aoFechar: () => void; aoMudar: () => void }) {
  const { usuario } = useSessao();
  const navegar = useNavigate();
  const [membros, setMembros] = useState<Membro[]>([]);
  const [adicionando, setAdicionando] = useState(false);
  const carregar = useCallback(() => {
    api<Membro[]>(`/chat/canais/${conversa.id}/membros`).then(setMembros).catch(() => {});
  }, [conversa.id]);
  useEffect(carregar, [carregar, conversa.totalMembros]);

  async function remover(m: Membro) {
    if (!confirm(`Tirar ${m.nome} do canal?`)) return;
    setMembros(await api<Membro[]>(`/chat/canais/${conversa.id}/membros/${m.id}`, { metodo: 'DELETE' }));
    aoMudar();
  }
  async function sair() {
    if (!confirm(`Sair de #${conversa.nome}?`)) return;
    await api(`/chat/canais/${conversa.id}/sair`, { metodo: 'POST' });
    aoMudar();
    navegar('/chat');
  }
  async function arquivar() {
    const arquivar = !conversa.arquivado;
    if (arquivar && !confirm(`Arquivar #${conversa.nome}? Ninguém mais poderá escrever nele.`)) return;
    await api(`/chat/canais/${conversa.id}`, { metodo: 'PATCH', corpo: { arquivado: arquivar } });
    aoMudar();
  }

  return (
    <aside className="absolute inset-y-0 right-0 z-10 flex w-72 flex-col border-l border-slate-200 bg-white shadow-lg lg:static lg:shadow-none">
      <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
        <p className="font-semibold text-slate-900">Participantes</p>
        <button onClick={aoFechar} className="text-slate-500 hover:text-slate-600" aria-label="Fechar">
          <X size={18} />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-2">
        {conversa.souAdministrador && !conversa.arquivado && (
          <button onClick={() => setAdicionando(true)} className="mb-2 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-primaria hover:bg-primaria/5">
            <UserPlus size={16} /> Adicionar pessoas
          </button>
        )}
        {membros.map((m) => (
          <div key={m.id} className="group flex items-center gap-2.5 rounded-lg px-3 py-1.5 hover:bg-slate-50">
            <div className="relative">
              <Avatar nome={m.nome} tamanho="h-7 w-7 text-xs" />
              <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white ${STATUS[m.status].cor}`} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-slate-800">{m.nome}{m.id === usuario?.id && ' (você)'}</p>
              <p className="truncate text-xs text-slate-500">{m.administrador ? 'Administra o canal' : (m.cargo ?? '')}</p>
            </div>
            {conversa.souAdministrador && m.id !== usuario?.id && (
              <button onClick={() => remover(m)} className="hidden text-slate-500 hover:text-red-600 group-hover:block" title={`Tirar ${m.nome}`}>
                <X size={15} />
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="space-y-1 border-t border-slate-200 p-2">
        {conversa.souAdministrador && (
          <button onClick={arquivar} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-50">
            <Archive size={16} /> {conversa.arquivado ? 'Reabrir canal' : 'Arquivar canal'}
          </button>
        )}
        {conversa.participando && (
          <button onClick={sair} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50">
            <LogOut size={16} /> Sair do canal
          </button>
        )}
      </div>
      <EscolherPessoas
        aberto={adicionando}
        titulo={`Adicionar em #${conversa.nome}`}
        canalId={conversa.id}
        varias
        jaEstao={membros.map((m) => m.id)}
        aoFechar={() => setAdicionando(false)}
        aoEscolher={async (ids) => {
          setMembros(await api<Membro[]>(`/chat/canais/${conversa.id}/membros`, { metodo: 'POST', corpo: { usuarioIds: ids } }));
          setAdicionando(false);
          aoMudar();
        }}
      />
    </aside>
  );
}

// ---------------------------------------------------------------------
// Modais
// ---------------------------------------------------------------------

function EscolherPessoas({
  aberto,
  titulo,
  canalId,
  varias,
  jaEstao = [],
  aoFechar,
  aoEscolher,
}: {
  aberto: boolean;
  titulo: string;
  canalId?: string;
  varias?: boolean;
  jaEstao?: string[];
  aoFechar: () => void;
  aoEscolher: (ids: string[]) => Promise<void> | void;
}) {
  const [busca, setBusca] = useState('');
  const [pessoas, setPessoas] = useState<PessoaChat[]>([]);
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!aberto) return;
    const t = setTimeout(() => {
      const q = new URLSearchParams({ ...(busca && { busca }), ...(canalId && { canal: canalId }) });
      api<PessoaChat[]>(`/chat/pessoas?${q}`).then(setPessoas).catch((e) => setErro(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [aberto, busca, canalId]);
  useEffect(() => {
    if (!aberto) {
      setBusca('');
      setMarcadas([]);
      setErro('');
    }
  }, [aberto]);

  const lista = useMemo(() => pessoas.filter((p) => !jaEstao.includes(p.id)), [pessoas, jaEstao]);

  async function escolher(ids: string[]) {
    try {
      await aoEscolher(ids);
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  return (
    <Modal titulo={titulo} aberto={aberto} aoFechar={aoFechar}>
      <Entrada placeholder="Buscar por nome ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
      <div className="mt-3 max-h-72 overflow-y-auto">
        {lista.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => (varias ? setMarcadas((m) => (m.includes(p.id) ? m.filter((x) => x !== p.id) : [...m, p.id])) : escolher([p.id]))}
            className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-slate-50 ${marcadas.includes(p.id) ? 'bg-primaria/10' : ''}`}
          >
            <Avatar nome={p.nome} tamanho="h-8 w-8 text-xs" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-slate-800">{p.nome}</span>
              <span className="block truncate text-xs text-slate-500">{[p.cargo, p.cliente].filter(Boolean).join(' · ') || p.email}</span>
            </span>
            {varias && <input type="checkbox" readOnly checked={marcadas.includes(p.id)} className="accent-[var(--cor-primaria)]" />}
          </button>
        ))}
        {!lista.length && <p className="py-6 text-center text-sm text-slate-500">Ninguém encontrado</p>}
      </div>
      <Alerta>{erro}</Alerta>
      {varias && (
        <div className="mt-4 flex justify-end gap-2">
          <Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao>
          <Botao disabled={!marcadas.length} onClick={() => escolher(marcadas)}>
            Adicionar {marcadas.length || ''}
          </Botao>
        </div>
      )}
    </Modal>
  );
}

function NovaConversa({ aberto, aoFechar, aoCriar }: { aberto: boolean; aoFechar: () => void; aoCriar: (id: string) => void }) {
  return (
    <EscolherPessoas
      aberto={aberto}
      titulo="Nova conversa"
      aoFechar={aoFechar}
      aoEscolher={async ([usuarioId]) => {
        const c = await api<Conversa>('/chat/diretas', { metodo: 'POST', corpo: { usuarioId } });
        aoFechar();
        aoCriar(c.id);
      }}
    />
  );
}

function NovoCanal({ aberto, aoFechar, aoCriar }: { aberto: boolean; aoFechar: () => void; aoCriar: (id: string) => void }) {
  const { usuario, config } = useSessao();
  const ti = !!usuario && EQUIPE_TI.includes(usuario.perfil);
  const msp = config?.modo === 'MSP';
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [privado, setPrivado] = useState(false);
  const [escopo, setEscopo] = useState(ti ? 'ti' : 'org'); // 'ti' | 'org' | <clienteId>
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (aberto && ti && msp) api<Cliente[]>('/clientes').then(setClientes).catch(() => {});
  }, [aberto, ti, msp]);

  async function criar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    try {
      const c = await api<Conversa>('/chat/canais', {
        metodo: 'POST',
        corpo: {
          nome,
          descricao: descricao || undefined,
          privado,
          ...(escopo === 'org' ? { organizacao: true } : escopo !== 'ti' ? { clienteId: escopo } : {}),
        },
      });
      setNome('');
      setDescricao('');
      setPrivado(false);
      aoFechar();
      aoCriar(c.id);
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  return (
    <Modal titulo="Novo canal" aberto={aberto} aoFechar={aoFechar}>
      <form onSubmit={criar} className="space-y-4">
        <Campo rotulo="Nome" dica="Vira minúsculas com hífen: “Avisos do RH” → #avisos-do-rh">
          <Entrada required minLength={2} maxLength={40} value={nome} onChange={(e) => setNome(e.target.value)} autoFocus />
        </Campo>
        <Campo rotulo="Descrição (opcional)">
          <Entrada maxLength={300} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </Campo>
        {ti && (
          <Campo rotulo="Quem pode participar">
            <Selecao value={escopo} onChange={(e) => setEscopo(e.target.value)}>
              <option value="ti">Só a equipe de TI</option>
              {msp ? clientes.map((c) => <option key={c.id} value={c.id}>Cliente: {c.nome}</option>) : <option value="org">Toda a organização</option>}
            </Selecao>
          </Campo>
        )}
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={privado} onChange={(e) => setPrivado(e.target.checked)} className="mt-0.5" />
          <span>
            <span className="font-medium">Privado</span>
            <span className="block text-xs text-slate-500">Só quem for adicionado vê o canal. Nem o administrador do sistema lê sem ser membro.</span>
          </span>
        </label>
        <Alerta>{erro}</Alerta>
        <div className="flex justify-end gap-2">
          <Botao type="button" variante="secundario" onClick={aoFechar}>Cancelar</Botao>
          <Botao type="submit">Criar canal</Botao>
        </div>
      </form>
    </Modal>
  );
}
