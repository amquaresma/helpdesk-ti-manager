import { Bell, Check, Link2 } from 'lucide-react';
import { ReactNode, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Marca, RodapeCompacto } from '../../componentes/plataforma';
import { useConta } from '../../contaSessao';

/** Miniaturas das telas de verdade, para mostrar onde cada coisa fica. */
function Moldura({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="w-full max-w-sm overflow-hidden rounded-md border border-slate-300 bg-white shadow-[0_16px_40px_-12px_rgba(22,33,58,0.25)]">
      <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-2.5">
        <span className="flex gap-1" aria-hidden>
          <span className="h-2 w-2 rounded-full bg-slate-300" />
          <span className="h-2 w-2 rounded-full bg-slate-300" />
          <span className="h-2 w-2 rounded-full bg-slate-300" />
        </span>
        <span className="text-xs text-slate-600">{titulo}</span>
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

const ESPACOS = [
  { nome: 'TI da Procuradoria', papel: 'Administrador', cor: '#1d4ed8' },
  { nome: 'Escritório Lima', papel: 'Técnico', cor: '#1e7a4c' },
  { nome: 'Laboratório de testes', papel: 'Administrador', cor: '#b45309' },
];

function MiniConta({ nome, email }: { nome: string; email: string }) {
  return (
    <Moldura titulo="Minha conta">
      <p className="text-xs text-slate-600">Nome</p>
      <p className="text-[15px] font-semibold text-tinta">{nome}</p>
      <p className="mt-3 text-xs text-slate-600">E-mail</p>
      <p className="truncate text-[15px] text-tinta">{email}</p>
      <p className="mt-4 border-t border-slate-200 pt-3 text-xs text-slate-600">Vale em todos os seus espaços</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {ESPACOS.slice(0, 2).map((e) => (
          <span key={e.nome} className="rounded-sm bg-papel px-2 py-1 text-xs text-slate-700">{e.nome}</span>
        ))}
      </div>
    </Moldura>
  );
}

function MiniEspacos() {
  return (
    <Moldura titulo="Página inicial">
      <p className="border-b-2 border-tinta pb-2 text-sm font-semibold text-tinta">Seus espaços</p>
      {ESPACOS.map((e) => (
        <div key={e.nome} className="flex items-center gap-3 border-b border-slate-200 py-2.5">
          <span className="h-7 w-1 rounded-full" style={{ background: e.cor }} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-tinta">{e.nome}</p>
            <p className="text-xs text-slate-600">{e.papel}</p>
          </div>
          <span className="rounded border border-slate-300 px-2 py-1 text-xs font-semibold text-tinta">Entrar</span>
        </div>
      ))}
    </Moldura>
  );
}

function MiniConvite() {
  return (
    <Moldura titulo="Convite">
      <div className="flex items-center gap-2 rounded border border-slate-300 px-3 py-2 text-xs text-slate-700">
        <Link2 size={14} className="shrink-0 text-slate-500" />
        <span className="truncate">helpdesk…/convite/k3x9-lima</span>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded text-xs font-semibold text-white" style={{ background: '#1e7a4c' }}>EL</span>
        <div>
          <p className="text-sm font-semibold text-tinta">Escritório Lima</p>
          <p className="text-xs text-slate-600">te convidou como Técnico</p>
        </div>
      </div>
      <span className="mt-4 block rounded bg-caneta py-2 text-center text-sm font-semibold text-white">Entrar no espaço</span>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-feito">
        <Check size={13} strokeWidth={3} /> Ou o administrador adiciona o seu e-mail
      </p>
    </Moldura>
  );
}

function MiniAvisos() {
  const avisos = [
    { espaco: 'TI da Procuradoria', cor: '#1d4ed8', texto: 'Chamado 128 foi atribuído a você', quando: 'agora' },
    { espaco: 'Escritório Lima', cor: '#1e7a4c', texto: 'Nova mensagem no chamado 41', quando: '12 min' },
    { espaco: 'TI da Procuradoria', cor: '#1d4ed8', texto: 'Comunicado: troca de senhas na sexta', quando: '1 h' },
  ];
  return (
    <Moldura titulo="Avisos">
      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
        <span className="text-sm font-semibold text-tinta">Avisos</span>
        <span className="relative text-slate-600">
          <Bell size={17} />
          <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-caneta px-1 text-[10px] font-semibold text-white">3</span>
        </span>
      </div>
      {avisos.map((a) => (
        <div key={a.texto} className="border-b border-slate-200 py-2.5 last:border-0">
          <p className="flex items-center gap-1.5 text-[11px] text-slate-600">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: a.cor }} />
            {a.espaco}
            <span className="ml-auto">{a.quando}</span>
          </p>
          <p className="mt-0.5 text-sm text-tinta">{a.texto}</p>
        </div>
      ))}
    </Moldura>
  );
}

/** Passo a passo de boas-vindas (aparece depois de criar a conta; dá para rever pela página inicial). */
export default function BoasVindas() {
  const { conta, status } = useConta();
  const navegar = useNavigate();
  const [i, setI] = useState(0);
  const podeCriar = !!status?.cadastroAberto && conta?.origem !== 'LDAP';
  const primeiroNome = conta?.nome.split(' ')[0];

  const telas = [
    {
      curto: 'Sua conta',
      titulo: primeiroNome ? `Pronto, ${primeiroNome}. Sua conta é uma só.` : 'Sua conta é uma só.',
      texto: 'O e-mail e a senha que você criou valem na plataforma inteira. Mudou o nome ou a senha em "Minha conta"? Muda em todos os espaços de uma vez.',
      figura: <MiniConta nome={conta?.nome ?? 'Ana Ribeiro'} email={conta?.email ?? 'ana@exemplo.com.br'} />,
    },
    {
      curto: 'Espaços',
      titulo: 'Cada espaço é um helpdesk separado.',
      texto: 'Um espaço tem os seus chamados, equipamentos, chat e relatórios, que não se misturam com os dos outros. Crie um para a sua equipe, outro para um cliente, outro só para testar.',
      figura: <MiniEspacos />,
    },
    {
      curto: 'Convites',
      titulo: 'Entre no espaço de outra equipe.',
      texto: 'Recebeu um link de convite? Abra e entre com esta mesma conta. Se um administrador cadastrar o seu e-mail, o espaço aparece sozinho na sua página inicial.',
      figura: <MiniConvite />,
    },
    {
      curto: 'Avisos',
      titulo: 'Os avisos de todos chegam num sino só.',
      texto: 'O sino mostra o que acontece em todos os seus espaços e diz de qual é cada aviso. Clicou, foi direto para o chamado, no espaço certo.',
      figura: <MiniAvisos />,
    },
  ];
  const t = telas[i];
  const ultima = i === telas.length - 1;

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea')) return;
      if (e.key === 'ArrowRight') setI((n) => Math.min(n + 1, telas.length - 1));
      if (e.key === 'ArrowLeft') setI((n) => Math.max(n - 1, 0));
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [telas.length]);

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-6 lg:px-8">
        <Link to="/"><Marca /></Link>
        <Link to="/" className="text-sm text-slate-600 hover:text-tinta hover:underline">Pular e ir para a página inicial</Link>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-6 pb-16 pt-6 lg:grid-cols-2 lg:px-8">
        <section aria-labelledby="titulo-tela">
          <nav aria-label="Passos">
            <ol className="flex gap-2">
              {telas.map((x, n) => (
                <li key={x.curto} className="flex-1">
                  <button
                    onClick={() => setI(n)}
                    aria-current={n === i ? 'step' : undefined}
                    className="group block w-full text-left"
                  >
                    <span className={`block h-1 rounded-full ${n <= i ? 'bg-caneta' : 'bg-slate-200 group-hover:bg-slate-300'}`} />
                    <span className={`mt-2 block text-xs ${n === i ? 'font-semibold text-tinta' : 'text-slate-600'}`}>{x.curto}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>

          <div aria-live="polite">
            <p className="mt-12 text-sm text-slate-600">Passo {i + 1} de {telas.length}</p>
            <h1 id="titulo-tela" className="mt-2 max-w-md text-[34px] font-semibold leading-[1.12] tracking-tight text-tinta">{t.titulo}</h1>
            <p className="mt-4 max-w-md text-[17px] leading-relaxed text-slate-600">{t.texto}</p>
          </div>

          {ultima ? (
            <div className="mt-10 flex flex-wrap gap-3">
              {podeCriar && (
                <button onClick={() => navegar('/criar-espaco')} className="rounded-md bg-caneta px-5 py-3 text-[15px] font-semibold text-white hover:bg-caneta-escura">
                  Criar meu espaço
                </button>
              )}
              <button onClick={() => navegar('/')} className="rounded-md border border-slate-300 px-5 py-3 text-[15px] font-semibold text-tinta hover:border-tinta">
                {podeCriar ? 'Tenho um convite' : 'Ir para a página inicial'}
              </button>
            </div>
          ) : (
            <div className="mt-10 flex items-center gap-3">
              <button onClick={() => setI(i + 1)} className="rounded-md bg-caneta px-5 py-3 text-[15px] font-semibold text-white hover:bg-caneta-escura">
                Continuar
              </button>
              {i > 0 && (
                <button onClick={() => setI(i - 1)} className="rounded-md px-4 py-3 text-[15px] font-medium text-slate-700 hover:text-tinta hover:underline">
                  Voltar
                </button>
              )}
            </div>
          )}
          <p className="mt-6 hidden text-xs text-slate-500 lg:block">Dá para usar as setas do teclado.</p>
        </section>

        <div className="flex min-h-[420px] items-center justify-center bg-papel px-6 py-12" aria-hidden>
          {t.figura}
        </div>
      </main>
      <RodapeCompacto />
    </div>
  );
}
