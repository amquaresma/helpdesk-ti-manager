import { ChevronDown, Eye, EyeOff, Github, Home, Linkedin, LogOut, UserRound } from 'lucide-react';
import { InputHTMLAttributes, ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AUTOR } from '../autor';
import { Conta } from '../tipos';
import Notificacoes from './Notificacoes';
import { TicketDeAtendimento } from './Ticket';

/** Logotipo da plataforma: um canhoto de senha de atendimento (fora dos espaços, que têm a cor de cada organização). */
export function Marca({ clara = false }: { clara?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2.5 text-[17px] font-semibold tracking-tight ${clara ? 'text-white' : 'text-tinta'}`}>
      <svg viewBox="0 0 30 22" className="h-[22px] w-[30px]" aria-hidden>
        <path
          d="M3 1h24a2 2 0 0 1 2 2v5a3 3 0 0 0 0 6v5a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2v-5a3 3 0 0 0 0-6V3a2 2 0 0 1 2-2Z"
          className={clara ? 'fill-white' : 'fill-tinta'}
        />
        <path d="M20 4v14" strokeDasharray="2 2" strokeWidth="1.5" className={clara ? 'stroke-tinta' : 'stroke-white'} />
        <rect x="6" y="8" width="9" height="6" rx="1" className="fill-etiqueta" />
      </svg>
      Helpdesk TI
    </span>
  );
}

const MOTIVOS = [
  'Crie o helpdesk da sua equipe, ou quantos precisar, cada um separado.',
  'Entre nos helpdesks para os quais foi convidado, sem outra senha.',
  'Os avisos de todos eles chegam num sino só.',
];

/**
 * Tela de entrar / criar conta / senha: painel escuro com o ticket à esquerda (some no celular) e o formulário à direita.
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
      <aside className="hidden w-[42%] max-w-xl flex-col bg-tinta px-10 py-9 text-white lg:flex">
        <Link to="/" className="self-start">
          <Marca clara />
        </Link>
        <div className="flex flex-1 items-center justify-center py-14">
          <TicketDeAtendimento compacto />
        </div>
        <p className="max-w-sm text-2xl font-semibold leading-snug tracking-tight">Uma conta para todos os helpdesks em que você trabalha.</p>
        <ul className="mt-6 max-w-sm text-[15px] text-slate-300">
          {MOTIVOS.map((m) => (
            <li key={m} className="border-t border-white/15 py-3">{m}</li>
          ))}
        </ul>
      </aside>

      <main className="flex flex-1 flex-col">
        <div className="px-6 py-5 lg:hidden">
          <Link to="/">
            <Marca />
          </Link>
        </div>
        <div className="flex flex-1 items-center px-6 pb-10 sm:justify-center lg:px-12">
          <div className="w-full max-w-sm">
            {topo}
            <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-tinta">{titulo}</h1>
            {subtitulo && <p className="mt-2 text-[15px] leading-relaxed text-slate-600">{subtitulo}</p>}
            <div className="mt-8">{children}</div>
            {rodape && <div className="mt-8 border-t border-slate-200 pt-5 text-sm text-slate-600">{rodape}</div>}
          </div>
        </div>
        <RodapeCompacto />
      </main>
    </div>
  );
}

function LinksAutor({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-4 ${className}`}>
      <a href={AUTOR.linkedin} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-tinta hover:underline">
        <Linkedin size={15} aria-hidden /> LinkedIn
      </a>
      <a href={AUTOR.github} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-tinta hover:underline">
        <Github size={15} aria-hidden /> GitHub
      </a>
    </span>
  );
}

/** Rodapé de uma linha (telas de conta e passo a passo). */
export function RodapeCompacto() {
  return (
    <footer className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-slate-100 px-6 py-4 text-xs text-slate-600 lg:px-12">
      <span>
        Feito por <span className="font-medium text-slate-800">{AUTOR.nome}</span>
      </span>
      <LinksAutor />
      <span className="flex gap-4 sm:ml-auto">
        <Link to="/termos-de-uso" className="hover:text-tinta hover:underline">Termos de uso</Link>
        <Link to="/privacidade" className="hover:text-tinta hover:underline">Privacidade</Link>
      </span>
    </footer>
  );
}

/** Rodapé completo (apresentação e página inicial), com quem fez a plataforma. */
export function RodapePlataforma() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-12 md:grid-cols-[1.3fr_1fr_0.8fr] lg:px-8">
        <div>
          <Marca />
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-slate-600">
            Chamados, patrimônio e a rotina da TI, com um helpdesk separado para cada equipe.
          </p>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-tinta">Feito por</h2>
          <p className="mt-3 text-[15px] font-medium text-slate-900">{AUTOR.nome}</p>
          <p className="text-sm text-slate-600">{AUTOR.papel}, {AUTOR.cidade}</p>
          <LinksAutor className="mt-3 text-sm text-slate-700" />
        </div>
        <div>
          <h2 className="text-sm font-semibold text-tinta">A plataforma</h2>
          <ul className="mt-3 space-y-2 text-sm text-slate-700">
            <li><a href={AUTOR.repositorio} target="_blank" rel="noreferrer" className="hover:text-tinta hover:underline">Código-fonte</a></li>
            <li><Link to="/termos-de-uso" className="hover:text-tinta hover:underline">Termos de uso</Link></li>
            <li><Link to="/privacidade" className="hover:text-tinta hover:underline">Privacidade</Link></li>
          </ul>
        </div>
      </div>
      <p className="mx-auto max-w-6xl border-t border-slate-100 px-6 py-5 text-xs text-slate-500 lg:px-8">
        © {new Date().getFullYear()} {AUTOR.nome}. Código aberto no GitHub.
      </p>
    </footer>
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
          className="w-full rounded-md border border-slate-300 bg-white py-2.5 pl-3 pr-10 text-[15px] text-tinta outline-none focus:border-caneta focus:ring-2 focus:ring-caneta/20"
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
        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-[15px] text-tinta outline-none focus:border-caneta focus:ring-2 focus:ring-caneta/20"
      />
      {dica && <span className="mt-1 block text-xs text-slate-500">{dica}</span>}
    </label>
  );
}

export function BotaoGrande({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`flex w-full items-center justify-center gap-2 rounded-md bg-caneta px-4 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-caneta-escura disabled:cursor-not-allowed disabled:opacity-60 ${props.className ?? ''}`}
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
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-tinta text-xs font-semibold text-white">{iniciais(conta.nome)}</span>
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
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-6 lg:px-8">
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
