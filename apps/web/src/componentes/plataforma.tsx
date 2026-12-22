import { BellRing, ChevronDown, Eye, EyeOff, Headset, Home, Layers, LogOut, UserRound, Users } from 'lucide-react';
import { InputHTMLAttributes, ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Conta } from '../tipos';
import Notificacoes from './Notificacoes';

/** Logotipo da plataforma (fora dos espaços, que têm a cor e o nome de cada organização). */
export function Marca({ clara = false }: { clara?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold ${clara ? 'text-white' : 'text-slate-900'}`}>
      <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${clara ? 'bg-white/15' : 'bg-blue-600 text-white'}`}>
        <Headset size={18} />
      </span>
      Helpdesk TI
    </span>
  );
}

const DESTAQUES = [
  { icone: Layers, texto: 'Crie o espaço da sua equipe em minutos, ou quantos precisar.' },
  { icone: Users, texto: 'Entre nos espaços para os quais você foi convidado, com a mesma conta.' },
  { icone: BellRing, texto: 'Avisos de todos os espaços num lugar só.' },
];

/**
 * Tela de entrar / criar conta / senha: painel da marca à esquerda (some no celular) e formulário à direita.
 */
export function TelaAutenticacao({
  titulo,
  subtitulo,
  children,
  rodape,
  topo,
}: {
  titulo: string;
  subtitulo?: ReactNode;
  children: ReactNode;
  rodape?: ReactNode;
  /** Ex.: cartão do espaço do convite */
  topo?: ReactNode;
}) {
  return (
    <div className="flex min-h-screen bg-white">
      <aside className="relative hidden w-[44%] max-w-xl flex-col justify-between overflow-hidden bg-gradient-to-br from-blue-700 via-blue-700 to-indigo-800 p-10 text-white lg:flex">
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/10" />
        <div aria-hidden className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-white/5" />
        <Link to="/" className="relative">
          <Marca clara />
        </Link>
        <div className="relative">
          <p className="text-3xl font-semibold leading-tight">
            Uma conta.
            <br />
            Todos os seus helpdesks.
          </p>
          <ul className="mt-8 space-y-4">
            {DESTAQUES.map(({ icone: Icone, texto }) => (
              <li key={texto} className="flex items-start gap-3 text-blue-50">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15">
                  <Icone size={17} />
                </span>
                <span className="pt-1 text-sm leading-relaxed">{texto}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-blue-100">Chamados, patrimônio, chat e relatórios da sua TI.</p>
      </aside>

      <main className="flex flex-1 flex-col">
        <div className="p-5 lg:hidden">
          <Link to="/">
            <Marca />
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center px-5 pb-10 lg:p-10">
          <div className="w-full max-w-sm">
            {topo}
            <h1 className="text-2xl font-semibold text-slate-900">{titulo}</h1>
            {subtitulo && <p className="mt-1.5 text-sm text-slate-600">{subtitulo}</p>}
            <div className="mt-7">{children}</div>
            {rodape && <div className="mt-8 text-center text-sm text-slate-600">{rodape}</div>}
          </div>
        </div>
        <p className="pb-5 text-center text-xs text-slate-500">
          <Link to="/termos-de-uso" className="hover:text-slate-700 hover:underline">Termos de uso</Link>
          {' · '}
          <Link to="/privacidade" className="hover:text-slate-700 hover:underline">Privacidade</Link>
        </p>
      </main>
    </div>
  );
}

/** Quão forte é a senha (0 a 4), só para orientar: a regra é o mínimo de 8 caracteres. */
export function forcaSenha(s: string): number {
  if (s.length < 8) return s.length ? 1 : 0;
  let pontos = 1;
  if (s.length >= 12) pontos++;
  if (/[a-z]/.test(s) && /[A-Z]/.test(s)) pontos++;
  if (/\d/.test(s) && /[^A-Za-z0-9]/.test(s)) pontos++;
  return Math.min(4, pontos);
}

const NIVEIS = [
  { rotulo: '', cor: 'bg-slate-200' },
  { rotulo: 'Curta demais (mínimo 8)', cor: 'bg-red-500' },
  { rotulo: 'Fraca', cor: 'bg-amber-500' },
  { rotulo: 'Boa', cor: 'bg-emerald-500' },
  { rotulo: 'Forte', cor: 'bg-emerald-600' },
];

/** Campo de senha com mostrar/ocultar e, se pedir, o medidor de força. */
export function CampoSenha({
  rotulo,
  medidor = false,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { rotulo: string; medidor?: boolean }) {
  const [ver, setVer] = useState(false);
  const [maiusculas, setMaiusculas] = useState(false);
  const valor = String(props.value ?? '');
  const f = forcaSenha(valor);
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{rotulo}</span>
      <span className="relative block">
        <input
          {...props}
          type={ver ? 'text' : 'password'}
          onKeyUp={(e) => setMaiusculas(e.getModifierState?.('CapsLock') ?? false)}
          className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-3 pr-10 text-sm outline-none focus:border-primaria focus:ring-2 focus:ring-primaria/20"
        />
        <button
          type="button"
          onClick={() => setVer(!ver)}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-500 hover:text-slate-700"
          aria-label={ver ? 'Ocultar senha' : 'Mostrar senha'}
        >
          {ver ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </span>
      {maiusculas && <span className="mt-1 block text-xs text-amber-700">Caps Lock ligado</span>}
      {medidor && valor && (
        <span className="mt-2 block">
          <span className="flex gap-1" aria-hidden>
            {[1, 2, 3, 4].map((n) => (
              <span key={n} className={`h-1 flex-1 rounded-full ${f >= n ? NIVEIS[f].cor : 'bg-slate-200'}`} />
            ))}
          </span>
          <span className="mt-1 block text-xs text-slate-600">{NIVEIS[f].rotulo}</span>
        </span>
      )}
    </label>
  );
}

/** Campo de texto das telas de conta (um pouco maior que o dos formulários internos). */
export function CampoTexto({ rotulo, dica, ...props }: InputHTMLAttributes<HTMLInputElement> & { rotulo: string; dica?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{rotulo}</span>
      <input
        {...props}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-primaria focus:ring-2 focus:ring-primaria/20"
      />
      {dica && <span className="mt-1 block text-xs text-slate-500">{dica}</span>}
    </label>
  );
}

export function BotaoGrande({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 ${props.className ?? ''}`}
    >
      {children}
    </button>
  );
}

export function iniciais(nome: string) {
  const p = nome.trim().split(/\s+/);
  return ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}

/** Menu da pessoa: o mesmo na página inicial e dentro dos espaços. */
export function MenuConta({ conta, aoSair, extra }: { conta: Pick<Conta, 'nome' | 'email'>; aoSair: () => void; extra?: ReactNode }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setAberto(false);
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);
  const item = 'flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-50';
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setAberto(!aberto)} className="flex items-center gap-2 rounded-lg p-1 hover:bg-slate-100" aria-haspopup="menu" aria-expanded={aberto}>
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">{iniciais(conta.nome)}</span>
        <ChevronDown size={15} className="text-slate-500" />
      </button>
      {aberto && (
        <div role="menu" className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="truncate text-sm font-medium text-slate-900">{conta.nome}</p>
            <p className="truncate text-xs text-slate-500">{conta.email.endsWith('@sem-email.local') ? 'Conta de rede' : conta.email}</p>
          </div>
          <a href="/?inicio=1" className={item} role="menuitem"><Home size={16} /> Página inicial</a>
          <a href="/conta" className={item} role="menuitem"><UserRound size={16} /> Minha conta</a>
          {extra}
          <button onClick={aoSair} className={`${item} border-t border-slate-100`} role="menuitem"><LogOut size={16} /> Sair</button>
        </div>
      )}
    </div>
  );
}

/** Topo das páginas da plataforma (página inicial, minha conta…). */
export function CabecalhoPlataforma({ conta, aoSair }: { conta: Conta; aoSair: () => void }) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 lg:px-6">
        <a href="/">
          <Marca />
        </a>
        <div className="ml-auto flex items-center gap-3">
          <Notificacoes />
          <MenuConta conta={conta} aoSair={aoSair} />
        </div>
      </div>
    </header>
  );
}
