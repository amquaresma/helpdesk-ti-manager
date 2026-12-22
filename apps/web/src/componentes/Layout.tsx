import {
  BarChart3,
  BookOpen,
  Boxes,
  CalendarClock,
  Clock,
  FileText,
  Map as MapaIcone,
  Truck,
  KeyRound,
  Briefcase,
  Building2,
  LayoutDashboard,
  Check,
  ChevronsUpDown,
  Home,
  IdCard,
  Plus,
  Megaphone,
  Menu,
  MessagesSquare,
  Siren,
  Monitor,
  ScrollText,
  Settings,
  Ticket,
  Users,
} from 'lucide-react';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { api } from '../api';
import { TempoRealProvider, useEvento } from '../tempoReal';
import Avisos from './Avisos';
import Notificacoes from './Notificacoes';
import { MenuConta } from './plataforma';
import { useSessao } from '../sessao';
import { EQUIPE_TI, NOMES_PERFIL, Perfil, STATUS, StatusDisponibilidade } from '../tipos';

interface ItemMenu {
  rotulo: string;
  para?: string; // sem destino = módulo das próximas fases
  icone: typeof Ticket;
  perfis?: Perfil[];
  soMsp?: boolean;
}

const TI: Perfil[] = ['ADMIN', 'GESTOR_TI', 'TECNICO'];
const GESTAO_TI: Perfil[] = ['ADMIN', 'GESTOR_TI'];

const MENU: { secao?: string; itens: ItemMenu[] }[] = [
  {
    itens: [
      { rotulo: 'Painel', para: '/', icone: LayoutDashboard },
      { rotulo: 'Chamados', para: '/chamados', icone: Ticket },
      { rotulo: 'Armário digital', para: '/armario', icone: BookOpen },
    ],
  },
  {
    secao: 'Comunicação',
    itens: [
      { rotulo: 'Chat', para: '/chat', icone: MessagesSquare },
      { rotulo: 'Comunicados', para: '/comunicados', icone: Megaphone },
      { rotulo: 'Incidentes', para: '/incidentes', icone: Siren },
    ],
  },
  {
    secao: 'Recursos',
    itens: [
      { rotulo: 'Patrimônio', para: '/patrimonio', icone: Monitor },
      { rotulo: 'Plantas', para: '/plantas', icone: MapaIcone },
      { rotulo: 'Preventivas', para: '/preventivas', icone: CalendarClock, perfis: TI },
      { rotulo: 'Estoque', para: '/estoque', icone: Boxes, perfis: TI },
      { rotulo: 'Licenças', para: '/licencas', icone: KeyRound, perfis: TI },
    ],
  },
  {
    secao: 'Gestão',
    itens: [
      { rotulo: 'Relatórios', para: '/relatorios', icone: BarChart3, perfis: [...TI, 'GESTOR'] },
      { rotulo: 'Horas', para: '/horas', icone: Clock, perfis: TI },
      { rotulo: 'Contratos', para: '/contratos', icone: FileText, perfis: TI },
      { rotulo: 'Fornecedores', para: '/fornecedores', icone: Truck, perfis: TI },
    ],
  },
  {
    secao: 'Administração',
    itens: [
      { rotulo: 'Organização', para: '/organizacao', icone: Building2 },
      { rotulo: 'Usuários', para: '/usuarios', icone: Users, perfis: [...TI, 'GESTOR'] },
      { rotulo: 'Clientes', para: '/clientes', icone: Briefcase, perfis: GESTAO_TI, soMsp: true },
      { rotulo: 'Configurações', para: '/configuracoes', icone: Settings, perfis: GESTAO_TI },
      { rotulo: 'Auditoria', para: '/auditoria', icone: ScrollText, perfis: ['ADMIN'] },
    ],
  },
];

/** Mensagens de chat não lidas (selo do menu e título da aba). */
function useNaoLidasChat() {
  const [total, setTotal] = useState(0);
  const local = useLocation();
  const carregar = useCallback(() => {
    api<{ total: number }>('/chat/nao-lidas').then((r) => setTotal(r.total)).catch(() => {});
  }, []);
  useEffect(carregar, [carregar, local.pathname]);
  useEvento('chat:mensagem', carregar, true);
  useEvento('chat:conversas', carregar);
  useEffect(() => {
    window.addEventListener('chat:lido', carregar);
    return () => window.removeEventListener('chat:lido', carregar);
  }, [carregar]);
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, '');
    document.title = total ? `(${total}) ${base}` : base;
  }, [total]);
  return total;
}

export default function Layout() {
  return (
    <TempoRealProvider>
      <LayoutInterno />
    </TempoRealProvider>
  );
}

/** Topo do menu: o espaço atual e, ao clicar, os outros espaços da conta. */
function TrocarEspaco() {
  const { config, espacos, slug, conta } = useSessao();
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setAberto(false);
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);
  const outros = espacos.filter((e) => e.ativo);
  return (
    <div ref={ref} className="relative border-b border-slate-200">
      <button
        onClick={() => setAberto(!aberto)}
        className="flex h-16 w-full items-center gap-3 px-5 text-left hover:bg-slate-50"
        aria-haspopup="menu"
        aria-expanded={aberto}
        title="Trocar de espaço"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primaria text-sm font-bold text-white">{config?.nomeOrganizacao?.charAt(0)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-slate-900">{config?.nomeOrganizacao}</span>
          <span className="block text-xs text-slate-500">{config?.modo === 'MSP' ? 'Modo MSP' : 'TI interna'}</span>
        </span>
        <ChevronsUpDown size={16} className="shrink-0 text-slate-500" />
      </button>
      {aberto && (
        <div role="menu" className="absolute left-3 right-3 top-full z-50 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Seus espaços</p>
          {outros.map((e) => (
            <a key={e.slug} href={`/e/${e.slug}`} role="menuitem" className="flex items-center gap-2.5 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
              <span className="h-5 w-5 shrink-0 rounded" style={{ background: e.corPrimaria }} aria-hidden />
              <span className="min-w-0 flex-1 truncate">{e.nome}</span>
              {e.slug === slug ? <Check size={15} className="text-primaria" /> : e.naoLidas > 0 && <span className="rounded-full bg-red-500 px-1.5 text-[10px] font-semibold text-white">{e.naoLidas}</span>}
            </a>
          ))}
          <div className="mt-1 border-t border-slate-100 pt-1">
            <a href="/?inicio=1" role="menuitem" className="flex items-center gap-2.5 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"><Home size={16} /> Página inicial</a>
            {config?.cadastroAberto && conta?.origem === 'LOCAL' && (
              <a href="/criar-espaco" role="menuitem" className="flex items-center gap-2.5 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"><Plus size={16} /> Criar espaço</a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function LayoutInterno() {
  const { config, usuario, conta, sair, recarregarUsuario } = useSessao();
  const [menuAberto, setMenuAberto] = useState(false);
  const naoLidas = useNaoLidasChat();
  // O chat ocupa a tela inteira (lista + conversa), sem rolar a página
  const telaCheia = useLocation().pathname.startsWith('/chat');
  if (!usuario) return null;

  const secoes = MENU.map((g) => ({
    ...g,
    itens: g.itens
      .filter((i) => (!i.perfis || i.perfis.includes(usuario.perfil)) && (!i.soMsp || config?.modo === 'MSP'))
      // Colaborador vê "Meus equipamentos" no lugar de "Patrimônio"
      .map((i) => (i.para === '/patrimonio' && usuario.perfil === 'COLABORADOR' ? { ...i, rotulo: 'Meus equipamentos' } : i)),
  })).filter((g) => g.itens.length);

  async function mudarStatus(status: StatusDisponibilidade) {
    await api('/usuarios/me/status', { metodo: 'PATCH', corpo: { status } });
    await recarregarUsuario();
  }

  return (
    <div className={`flex ${telaCheia ? 'h-dvh overflow-hidden' : 'min-h-screen'}`}>
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 shrink-0 border-r border-slate-200 bg-white transition-transform print:hidden lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0 ${
          menuAberto ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <TrocarEspaco />
        <nav className="h-[calc(100%-4rem)] overflow-y-auto p-3">
          {secoes.map((g) => (
            <div key={g.secao ?? 'inicio'} className="mb-3 space-y-0.5">
              {g.secao && <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{g.secao}</p>}
              {g.itens.map(({ rotulo, para, icone: Icone }) =>
                para ? (
                  <NavLink
                    key={rotulo}
                    to={para}
                    end={para === '/'}
                    onClick={() => setMenuAberto(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${
                        isActive ? 'bg-primaria/10 font-medium text-slate-900 [&>svg]:text-primaria' : 'text-slate-600 hover:bg-slate-100'
                      }`
                    }
                  >
                    <Icone size={18} /> {rotulo}
                    {para === '/chat' && naoLidas > 0 && (
                      <span className="ml-auto rounded-full bg-primaria px-1.5 text-[11px] font-semibold text-white">
                        {naoLidas > 99 ? '99+' : naoLidas}
                      </span>
                    )}
                  </NavLink>
                ) : (
                  <div key={rotulo} className="flex cursor-default items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-500">
                    <Icone size={18} /> {rotulo}
                  </div>
                ),
              )}
            </div>
          ))}
        </nav>
      </aside>
      {menuAberto && <div className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden" onClick={() => setMenuAberto(false)} />}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center gap-4 border-b border-slate-200 bg-white px-4 print:hidden lg:px-8">
          <button className="text-slate-500 lg:hidden" onClick={() => setMenuAberto(true)} aria-label="Abrir menu">
            <Menu size={20} />
          </button>
          <div className="ml-auto flex items-center gap-4">
            <Notificacoes />
            {EQUIPE_TI.includes(usuario.perfil) && (
              <label className="flex items-center gap-2 text-sm">
                <span className={`h-2.5 w-2.5 rounded-full ${STATUS[usuario.status].cor}`} />
                <select
                  value={usuario.status}
                  onChange={(e) => mudarStatus(e.target.value as StatusDisponibilidade)}
                  className="rounded-md border border-slate-200 bg-white py-1 pl-2 pr-7 text-sm"
                  aria-label="Meu status"
                >
                  {Object.entries(STATUS).map(([valor, { nome }]) => (
                    <option key={valor} value={valor}>{nome}</option>
                  ))}
                </select>
              </label>
            )}
            <Link to="/perfil" className="hidden rounded-lg px-2 py-1 text-right hover:bg-slate-50 sm:block" title="Meu perfil neste espaço">
              <p className="text-sm font-medium text-slate-900">{usuario.nome}</p>
              <p className="text-xs text-slate-500">{NOMES_PERFIL[usuario.perfil]}</p>
            </Link>
            <MenuConta
              conta={conta ?? usuario}
              aoSair={sair}
              extra={
                <Link to="/perfil" className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-50" role="menuitem">
                  <IdCard size={16} /> Meu perfil neste espaço
                </Link>
              }
            />
          </div>
        </header>
        <main className={telaCheia ? 'flex min-h-0 flex-1 flex-col' : 'flex-1 p-4 print:p-0 lg:p-8'}>
          <Avisos compacto={telaCheia} />
          <Suspense fallback={<p className="text-sm text-slate-500" role="status">Carregando…</p>}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
