import {
  BookOpen,
  Boxes,
  KeyRound,
  Briefcase,
  Building2,
  LayoutDashboard,
  LogOut,
  Menu,
  MessagesSquare,
  Monitor,
  ScrollText,
  Settings,
  Ticket,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { api } from '../api';
import Notificacoes from './Notificacoes';
import { useSessao } from '../sessao';
import { EQUIPE_TI, NOMES_PERFIL, Perfil, STATUS, StatusDisponibilidade } from '../tipos';

interface ItemMenu {
  rotulo: string;
  para?: string; // sem destino = módulo das próximas fases
  icone: typeof Ticket;
  perfis?: Perfil[];
  soMsp?: boolean;
}

const MENU: ItemMenu[] = [
  { rotulo: 'Painel', para: '/', icone: LayoutDashboard },
  { rotulo: 'Chamados', para: '/chamados', icone: Ticket },
  { rotulo: 'Armário digital', para: '/armario', icone: BookOpen },
  { rotulo: 'Patrimônio', para: '/patrimonio', icone: Monitor },
  { rotulo: 'Estoque', para: '/estoque', icone: Boxes, perfis: ['ADMIN', 'GESTOR_TI', 'TECNICO'] },
  { rotulo: 'Licenças', para: '/licencas', icone: KeyRound, perfis: ['ADMIN', 'GESTOR_TI', 'TECNICO'] },
  { rotulo: 'Chat', icone: MessagesSquare },
  { rotulo: 'Organização', para: '/organizacao', icone: Building2 },
  { rotulo: 'Usuários', para: '/usuarios', icone: Users, perfis: ['ADMIN', 'GESTOR_TI', 'TECNICO', 'GESTOR'] },
  { rotulo: 'Clientes', para: '/clientes', icone: Briefcase, perfis: ['ADMIN', 'GESTOR_TI'], soMsp: true },
  { rotulo: 'Configurações', para: '/configuracoes', icone: Settings, perfis: ['ADMIN', 'GESTOR_TI'] },
  { rotulo: 'Auditoria', para: '/auditoria', icone: ScrollText, perfis: ['ADMIN'] },
];

export default function Layout() {
  const { config, usuario, sair, recarregarUsuario } = useSessao();
  const [menuAberto, setMenuAberto] = useState(false);
  if (!usuario) return null;

  const itens = MENU.filter(
    (i) => (!i.perfis || i.perfis.includes(usuario.perfil)) && (!i.soMsp || config?.modo === 'MSP'),
  ).map((i) =>
    // Colaborador vê "Meus equipamentos" no lugar de "Patrimônio"
    i.para === '/patrimonio' && usuario.perfil === 'COLABORADOR' ? { ...i, rotulo: 'Meus equipamentos' } : i,
  );

  async function mudarStatus(status: StatusDisponibilidade) {
    await api('/usuarios/me/status', { metodo: 'PATCH', corpo: { status } });
    await recarregarUsuario();
  }

  return (
    <div className="flex min-h-screen">
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 border-r border-slate-200 bg-white transition-transform print:hidden lg:static lg:translate-x-0 ${
          menuAberto ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center gap-3 border-b border-slate-200 px-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primaria text-sm font-bold text-white">
            {config?.nomeOrganizacao?.charAt(0)}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">{config?.nomeOrganizacao}</p>
            <p className="text-xs text-slate-500">{config?.modo === 'MSP' ? 'Modo MSP' : 'TI interna'}</p>
          </div>
        </div>
        <nav className="space-y-0.5 p-3">
          {itens.map(({ rotulo, para, icone: Icone }) =>
            para ? (
              <NavLink
                key={rotulo}
                to={para}
                end={para === '/'}
                onClick={() => setMenuAberto(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${
                    isActive ? 'bg-primaria/10 font-medium text-primaria' : 'text-slate-600 hover:bg-slate-100'
                  }`
                }
              >
                <Icone size={18} /> {rotulo}
              </NavLink>
            ) : (
              <div key={rotulo} className="flex cursor-default items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-400">
                <Icone size={18} /> {rotulo}
                <span className="ml-auto rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase tracking-wide">em breve</span>
              </div>
            ),
          )}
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
            <Link to="/conta" className="hidden rounded-lg px-2 py-1 text-right hover:bg-slate-50 sm:block" title="Minha conta">
              <p className="text-sm font-medium text-slate-900">{usuario.nome}</p>
              <p className="text-xs text-slate-500">{NOMES_PERFIL[usuario.perfil]}</p>
            </Link>
            <button onClick={sair} className="text-slate-400 hover:text-slate-600" title="Sair" aria-label="Sair">
              <LogOut size={18} />
            </button>
          </div>
        </header>
        <main className="flex-1 p-4 print:p-0 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
