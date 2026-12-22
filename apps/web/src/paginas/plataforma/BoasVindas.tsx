import { ArrowLeft, ArrowRight, BellRing, KeyRound, Layers, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Marca } from '../../componentes/plataforma';
import { useConta } from '../../contaSessao';

const TELAS = [
  {
    icone: KeyRound,
    cor: 'bg-blue-600',
    titulo: 'Sua conta é uma só',
    texto: 'O e-mail e a senha que você acabou de criar valem para a plataforma inteira. Nome, e-mail e senha você muda em "Minha conta", e muda em todo lugar.',
  },
  {
    icone: Layers,
    cor: 'bg-indigo-600',
    titulo: 'Cada espaço é um helpdesk',
    texto: 'Um espaço tem os seus próprios chamados, equipamentos, chat e relatórios, separados dos outros. Crie um para a sua equipe, outro para um cliente, outro para testar…',
  },
  {
    icone: UserPlus,
    cor: 'bg-emerald-600',
    titulo: 'Entre nos espaços dos outros',
    texto: 'Recebeu um link de convite? Abra e pronto. Se um administrador adicionar o seu e-mail, o espaço aparece sozinho na sua página inicial.',
  },
  {
    icone: BellRing,
    cor: 'bg-amber-600',
    titulo: 'Avisos de todos num lugar só',
    texto: 'O sino mostra o que acontece em todos os seus espaços, dizendo de qual é cada aviso. Clique e vá direto para ele.',
  },
];

/** Passo a passo de boas-vindas (aparece depois de criar a conta; dá para rever pela página inicial). */
export default function BoasVindas() {
  const { conta, status } = useConta();
  const navegar = useNavigate();
  const [i, setI] = useState(0);
  const t = TELAS[i];
  const ultima = i === TELAS.length - 1;
  const podeCriar = !!status?.cadastroAberto;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="flex h-16 items-center justify-between px-5">
        <Marca />
        <Link to="/" className="text-sm text-slate-600 hover:text-slate-900 hover:underline">Pular</Link>
      </header>
      <main className="flex flex-1 items-center justify-center px-5 pb-12">
        <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-10" aria-live="polite">
          <p className="text-sm font-medium text-slate-500">
            {conta && i === 0 ? `Bem-vindo, ${conta.nome.split(' ')[0]}!` : `Passo ${i + 1} de ${TELAS.length}`}
          </p>
          <span className={`mx-auto mt-5 flex h-16 w-16 items-center justify-center rounded-2xl text-white ${t.cor}`}>
            <t.icone size={30} />
          </span>
          <h1 className="mt-6 text-2xl font-semibold text-slate-900">{t.titulo}</h1>
          <p className="mt-3 text-slate-600">{t.texto}</p>

          <div className="mt-8 flex justify-center gap-2" role="tablist" aria-label="Telas do passo a passo">
            {TELAS.map((x, n) => (
              <button
                key={x.titulo}
                role="tab"
                aria-selected={n === i}
                aria-label={`Tela ${n + 1}: ${x.titulo}`}
                onClick={() => setI(n)}
                className={`h-2 rounded-full transition-all ${n === i ? 'w-6 bg-blue-600' : 'w-2 bg-slate-300 hover:bg-slate-400'}`}
              />
            ))}
          </div>

          {ultima ? (
            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              {podeCriar && (
                <button onClick={() => navegar('/criar-espaco')} className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
                  Criar meu espaço
                </button>
              )}
              <button
                onClick={() => navegar('/')}
                className={`rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 ${podeCriar ? '' : 'sm:col-span-2'}`}
              >
                {podeCriar ? 'Tenho um convite' : 'Ir para a página inicial'}
              </button>
            </div>
          ) : (
            <div className="mt-8 flex items-center justify-between">
              <button
                onClick={() => setI(i - 1)}
                disabled={i === 0}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:invisible"
              >
                <ArrowLeft size={16} /> Voltar
              </button>
              <button onClick={() => setI(i + 1)} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
                Próximo <ArrowRight size={16} />
              </button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
