import {
  ArrowRight,
  BarChart3,
  Bell,
  CalendarClock,
  Check,
  ClipboardList,
  KeyRound,
  Map as MapaIcone,
  MessagesSquare,
  Monitor,
  MoreVertical,
  Plus,
  Sparkles,
  Ticket,
  UserPlus,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api, irPara, lerUltimoEspaco } from '../../api';
import { CabecalhoPlataforma, Marca } from '../../componentes/plataforma';
import { Alerta } from '../../componentes/ui';
import { useConta } from '../../contaSessao';
import { TempoRealProvider } from '../../tempoReal';
import { EQUIPE_TI, EspacoResumo, NOMES_PERFIL, Passo } from '../../tipos';
import Setup from '../Setup';

/** "/" : página inicial de quem entrou; landing de quem não entrou (ou a instalação, no modo único). */
export default function Inicio() {
  const { conta, status, espacos, carregando } = useConta();
  const [busca] = useSearchParams();

  if (carregando) return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Carregando…</div>;
  if (!status) {
    return <div className="flex min-h-screen items-center justify-center p-4 text-center text-sm text-slate-600">Não foi possível falar com a API.</div>;
  }
  if (!conta) {
    if (status.modoInstalacao === 'unico' && !status.setupConcluido) return <Setup />;
    return <Landing />;
  }
  if (conta.senhaProvisoria) return <Navigate to="/criar-senha" replace />;

  // Instalação de uma organização só (ou conta de rede): vai direto para o espaço
  const ativos = espacos.filter((e) => e.ativo);
  if ((status.modoInstalacao === 'unico' || conta.origem === 'LDAP') && ativos.length === 1 && !busca.get('inicio')) {
    irPara(`/e/${ativos[0].slug}`);
    return null;
  }
  return (
    <TempoRealProvider>
      <PaginaInicial />
    </TempoRealProvider>
  );
}

// =====================================================================
// Página inicial (logado)
// =====================================================================

function PaginaInicial() {
  const { conta, espacos, status, sair, recarregar } = useConta();
  const navegar = useNavigate();
  const [passos, setPassos] = useState<{ oculto: boolean; passos: Passo[]; concluidos: number } | null>(null);

  const carregarPassos = useCallback(() => api<typeof passos>('/conta/primeiros-passos').then(setPassos).catch(() => {}), []);
  useEffect(() => {
    carregarPassos();
  }, [carregarPassos]);

  if (!conta) return null;
  const podeCriar = !!status?.cadastroAberto && conta.origem === 'LOCAL';
  const primeiroNome = conta.nome.split(' ')[0];
  const ultimo = lerUltimoEspaco();
  const ordenados = [...espacos].sort((a, b) => Number(b.ativo) - Number(a.ativo));

  async function ocultarPassos(oculto: boolean) {
    await api('/conta', { metodo: 'PATCH', corpo: { passoAPassoOculto: oculto } }).catch(() => {});
    carregarPassos();
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <CabecalhoPlataforma conta={conta} aoSair={() => { sair(); navegar('/'); }} />
      <main className="mx-auto max-w-6xl px-4 py-8 lg:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Olá, {primeiroNome}</h1>
            <p className="mt-1 text-sm text-slate-600">
              {espacos.length ? 'Escolha um espaço para trabalhar, ou crie um novo.' : 'Para começar, crie o espaço da sua equipe ou entre em um com um convite.'}
            </p>
          </div>
          {passos?.oculto && (
            <button onClick={() => ocultarPassos(false)} className="inline-flex items-center gap-1.5 text-sm text-blue-700 hover:underline">
              <Sparkles size={15} /> Mostrar primeiros passos
            </button>
          )}
        </div>

        {passos && !passos.oculto && <PrimeirosPassos dados={passos} aoOcultar={() => ocultarPassos(true)} />}

        <section className="mt-8" aria-labelledby="titulo-espacos">
          <h2 id="titulo-espacos" className="text-sm font-semibold uppercase tracking-wide text-slate-500">Seus espaços</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ordenados.map((e) => (
              <CartaoEspaco key={e.slug} e={e} ultimo={e.slug === ultimo} aoMudar={recarregar} />
            ))}
            {podeCriar && (
              <Link
                to="/criar-espaco"
                className="group flex min-h-44 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 p-6 text-center hover:border-blue-500 hover:bg-white"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-50 text-blue-700 group-hover:bg-blue-600 group-hover:text-white">
                  <Plus size={22} />
                </span>
                <span className="font-semibold text-slate-900">Criar um espaço</span>
                <span className="text-sm text-slate-600">Um helpdesk novo, separado dos outros: da sua equipe, de um cliente, para testes…</span>
              </Link>
            )}
            <EntrarComConvite />
          </div>
        </section>
      </main>
    </div>
  );
}

function PrimeirosPassos({ dados, aoOcultar }: { dados: { passos: Passo[]; concluidos: number }; aoOcultar: () => void }) {
  const total = dados.passos.length;
  const proximo = dados.passos.find((p) => !p.feito);
  return (
    <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white" aria-labelledby="titulo-passos">
      <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 px-5 py-4">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><Sparkles size={20} /></span>
        <div className="min-w-0 flex-1">
          <h2 id="titulo-passos" className="font-semibold text-slate-900">Primeiros passos</h2>
          <p className="text-sm text-slate-600">
            {dados.concluidos} de {total} concluídos{proximo ? ` · próximo: ${proximo.titulo.toLowerCase()}` : ' · tudo pronto!'}
          </p>
        </div>
        <div className="hidden w-40 sm:block" aria-hidden>
          <div className="h-2 rounded-full bg-slate-100">
            <div className="h-2 rounded-full bg-blue-600 transition-all" style={{ width: `${(dados.concluidos / total) * 100}%` }} />
          </div>
        </div>
        <Link to="/boas-vindas" className="text-sm text-blue-700 hover:underline">Como funciona</Link>
        <button onClick={aoOcultar} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Ocultar primeiros passos" title="Ocultar">
          <X size={18} />
        </button>
      </div>
      <ol className="grid divide-y divide-slate-100 md:grid-cols-2 md:divide-y-0 lg:grid-cols-3">
        {dados.passos.map((p, i) => (
          <li key={p.id} className={`flex gap-3 p-5 ${p === proximo ? 'bg-blue-50/50' : ''}`}>
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                p.feito ? 'bg-emerald-600 text-white' : p === proximo ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
              }`}
              aria-hidden
            >
              {p.feito ? <Check size={15} /> : i + 1}
            </span>
            <div className="min-w-0">
              <p className={`text-sm font-semibold ${p.feito ? 'text-slate-500 line-through decoration-slate-300' : 'text-slate-900'}`}>
                {p.titulo}
                <span className="sr-only">{p.feito ? ' (concluído)' : ' (pendente)'}</span>
              </p>
              <p className="mt-0.5 text-sm text-slate-600">{p.texto}</p>
              {p.acao && !p.feito && (
                <a href={p.acao.href} className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:underline">
                  {p.acao.rotulo} <ArrowRight size={14} />
                </a>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function CartaoEspaco({ e, ultimo, aoMudar }: { e: EspacoResumo; ultimo: boolean; aoMudar: () => void }) {
  const [menu, setMenu] = useState(false);
  const [erro, setErro] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const fora = (ev: MouseEvent) => !ref.current?.contains(ev.target as Node) && setMenu(false);
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [menu]);

  const ti = e.perfil && EQUIPE_TI.includes(e.perfil);
  async function sairDoEspaco() {
    setMenu(false);
    if (!confirm(`Sair do espaço "${e.nome}"? Você deixa de ver os chamados e avisos de lá. Para voltar, precisa de um convite.`)) return;
    try {
      await api(`/conta/espacos/${e.slug}`, { metodo: 'DELETE' });
      aoMudar();
    } catch (err) {
      setErro((err as Error).message);
    }
  }

  return (
    <article className={`relative flex min-h-44 flex-col overflow-hidden rounded-2xl border bg-white transition ${e.ativo ? 'border-slate-200 hover:border-slate-300 hover:shadow-md' : 'border-slate-200 opacity-75'}`}>
      <div className="h-1.5" style={{ background: e.ativo ? e.corPrimaria : '#94a3b8' }} />
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start gap-3">
          {e.logoUrl ? (
            <img src={e.logoUrl} alt="" className="h-11 w-11 shrink-0 rounded-lg object-contain" />
          ) : (
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-sm font-semibold text-white" style={{ background: e.ativo ? e.corPrimaria : '#94a3b8' }} aria-hidden>
              {e.nome.slice(0, 2).toUpperCase()}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h3 className="truncate font-semibold text-slate-900">{e.nome}</h3>
            <p className="text-xs text-slate-600">
              {e.perfil ? NOMES_PERFIL[e.perfil] : 'Sem acesso'} · {e.modo === 'MSP' ? 'Prestador (MSP)' : 'TI interna'}
            </p>
          </div>
          <div ref={ref} className="relative">
            <button onClick={() => setMenu(!menu)} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100" aria-label={`Opções do espaço ${e.nome}`} aria-haspopup="menu">
              <MoreVertical size={17} />
            </button>
            {menu && (
              <div role="menu" className="absolute right-0 z-20 mt-1 w-48 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                {e.ativo && <a href={`/e/${e.slug}/perfil`} role="menuitem" className="block px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">Meu perfil neste espaço</a>}
                <button onClick={sairDoEspaco} role="menuitem" className="block w-full px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50">Sair do espaço</button>
              </div>
            )}
          </div>
        </div>

        {e.ativo ? (
          <ul className="mt-4 space-y-1.5 text-sm text-slate-700">
            <li className="flex items-center gap-2">
              <Bell size={15} className="text-slate-500" />
              {e.naoLidas ? <strong className="font-semibold text-slate-900">{e.naoLidas} aviso(s) não lido(s)</strong> : 'Nenhum aviso novo'}
            </li>
            <li className="flex items-center gap-2">
              <Ticket size={15} className="text-slate-500" />
              {e.chamadosAbertos} {ti ? 'chamado(s) em aberto no espaço' : 'chamado(s) seu(s) em aberto'}
            </li>
          </ul>
        ) : (
          <p className="mt-4 text-sm text-slate-600">Seu acesso foi desativado pelo administrador deste espaço.</p>
        )}
        {erro && <div className="mt-3"><Alerta>{erro}</Alerta></div>}

        <div className="mt-auto flex items-center justify-between pt-5">
          <span className="text-xs text-slate-500">{ultimo ? 'Último usado' : ''}</span>
          {e.ativo && (
            <a href={`/e/${e.slug}`} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800">
              Entrar <ArrowRight size={15} />
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

/** Aceita o link inteiro (https://…/convite/abc) ou só o código. */
function EntrarComConvite() {
  const navegar = useNavigate();
  const [valor, setValor] = useState('');
  function enviar(ev: FormEvent) {
    ev.preventDefault();
    const codigo = valor.trim().match(/convite\/([\w-]+)/)?.[1] ?? valor.trim();
    if (codigo) navegar(`/convite/${encodeURIComponent(codigo)}`);
  }
  return (
    <form onSubmit={enviar} className="flex min-h-44 flex-col justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-6">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-700"><UserPlus size={21} /></span>
      <div>
        <p className="font-semibold text-slate-900">Entrar com um convite</p>
        <p className="text-sm text-slate-600">Recebeu um link de outro espaço? Cole aqui.</p>
      </div>
      <div className="flex gap-2">
        <input
          value={valor}
          onChange={(ev) => setValor(ev.target.value)}
          placeholder="Link ou código do convite"
          aria-label="Link ou código do convite"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
        />
        <button type="submit" className="rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">Abrir</button>
      </div>
    </form>
  );
}

// =====================================================================
// Landing (sem login)
// =====================================================================

const COMO_FUNCIONA = [
  { icone: KeyRound, titulo: 'Crie a sua conta', texto: 'Só nome, e-mail e senha. A mesma conta serve para tudo na plataforma.' },
  { icone: Plus, titulo: 'Crie um espaço ou entre em um', texto: 'Cada espaço é um helpdesk separado. Crie o da sua equipe ou entre no de outra pelo link de convite.' },
  { icone: UserPlus, titulo: 'Chame a equipe e comece', texto: 'Convide pelo e-mail ou por link, organize setores e salas e abra o primeiro chamado.' },
];

const RECURSOS = [
  { icone: Ticket, titulo: 'Chamados com SLA', texto: 'Prazos por criticidade, fila da equipe, avaliação e armário de soluções.' },
  { icone: Monitor, titulo: 'Patrimônio e QR', texto: 'Equipamentos, termos de responsabilidade, licenças e estoque.' },
  { icone: MessagesSquare, titulo: 'Chat e comunicados', texto: 'Conversas em tempo real, avisos com confirmação de leitura e incidentes.' },
  { icone: CalendarClock, titulo: 'Preventivas e contratos', texto: 'Manutenções agendadas, fornecedores, contratos e escalação.' },
  { icone: BarChart3, titulo: 'Relatórios e horas', texto: 'Indicadores de atendimento, horas trabalhadas e pacotes por cliente.' },
  { icone: MapaIcone, titulo: 'Plantas', texto: 'Salas e equipamentos marcados na planta de cada andar.' },
];

function Landing() {
  const { status } = useConta();
  const aberto = !!status?.cadastroAberto;
  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-slate-100">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 lg:px-6">
          <Marca />
          <nav className="ml-auto flex items-center gap-2">
            <Link to="/entrar" className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">Entrar</Link>
            {aberto && <Link to="/criar-conta" className="rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-blue-700">Criar conta</Link>}
          </nav>
        </div>
      </header>

      <section className="relative overflow-hidden bg-gradient-to-b from-blue-50 to-white">
        <div className="mx-auto max-w-6xl px-4 py-20 text-center lg:px-6">
          <p className="mx-auto inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-medium text-blue-800 shadow-sm ring-1 ring-blue-100">
            <ClipboardList size={13} /> Gestão de TI completa
          </p>
          <h1 className="mx-auto mt-5 max-w-3xl text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">O helpdesk da sua TI, do jeito que a sua equipe trabalha</h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-slate-600">
            Chamados, patrimônio, chat e relatórios num lugar só. Com uma conta você cria o espaço da sua equipe e participa de quantos outros precisar.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {aberto && (
              <Link to="/criar-conta" className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700">
                Criar conta <ArrowRight size={16} />
              </Link>
            )}
            <Link to="/entrar" className="rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50">Já tenho conta</Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 lg:px-6" aria-labelledby="como-funciona">
        <h2 id="como-funciona" className="text-center text-2xl font-semibold text-slate-900">Como funciona</h2>
        <ol className="mt-10 grid gap-6 md:grid-cols-3">
          {COMO_FUNCIONA.map(({ icone: Icone, titulo, texto }, i) => (
            <li key={titulo} className="relative rounded-2xl border border-slate-200 p-6">
              <span className="absolute -top-3 left-6 rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">Passo {i + 1}</span>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-700"><Icone size={21} /></span>
              <p className="mt-4 font-semibold text-slate-900">{titulo}</p>
              <p className="mt-1 text-sm text-slate-600">{texto}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-t border-slate-100 bg-slate-50" aria-labelledby="recursos">
        <div className="mx-auto max-w-6xl px-4 py-16 lg:px-6">
          <h2 id="recursos" className="text-center text-2xl font-semibold text-slate-900">Tudo o que a TI usa no dia a dia</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {RECURSOS.map(({ icone: Icone, titulo, texto }) => (
              <div key={titulo} className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
                <Icone size={20} className="text-blue-700" />
                <p className="mt-3 font-semibold text-slate-900">{titulo}</p>
                <p className="mt-1 text-sm text-slate-600">{texto}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-100">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-6 text-sm text-slate-600 lg:px-6">
          <Marca />
          <span className="ml-auto flex gap-4">
            <Link to="/termos-de-uso" className="hover:underline">Termos de uso</Link>
            <Link to="/privacidade" className="hover:underline">Privacidade</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
