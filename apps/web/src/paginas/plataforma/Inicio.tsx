import { Check, MoreHorizontal, Plus } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api, irPara, lerUltimoEspaco } from '../../api';
import { CabecalhoPlataforma, Marca, RodapePlataforma } from '../../componentes/plataforma';
import { TicketDeAtendimento } from '../../componentes/Ticket';
import { Alerta } from '../../componentes/ui';
import { useConta } from '../../contaSessao';
import { TempoRealProvider } from '../../tempoReal';
import { EQUIPE_TI, EspacoResumo, NOMES_PERFIL, Passo } from '../../tipos';
import Setup from '../Setup';

/** "/" : página inicial de quem entrou; landing de quem não entrou (ou a instalação, no modo único). */
export default function Inicio() {
  const { conta, status, espacos, carregando } = useConta();
  const [busca] = useSearchParams();

  if (carregando) return <div className="flex min-h-screen items-center justify-center text-sm text-slate-600">Carregando…</div>;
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

function saudacao() {
  const h = new Date().getHours();
  return h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite';
}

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
  const ordenados = [...espacos].sort((a, b) => Number(b.ativo) - Number(a.ativo) || Number(b.slug === ultimo) - Number(a.slug === ultimo));

  async function ocultarPassos(oculto: boolean) {
    await api('/conta', { metodo: 'PATCH', corpo: { passoAPassoOculto: oculto } }).catch(() => {});
    carregarPassos();
  }

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <CabecalhoPlataforma conta={conta} aoSair={() => { sair(); navegar('/'); }} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 pb-16 pt-10 lg:px-8">
        <h1 className="text-[32px] font-semibold leading-tight tracking-tight text-tinta">
          {saudacao()}, {primeiroNome}
        </h1>
        <p className="mt-1.5 text-[15px] text-slate-600">
          {espacos.length
            ? 'Escolha o helpdesk em que vai trabalhar agora.'
            : 'Para começar, crie o helpdesk da sua equipe ou entre em um com o convite que recebeu.'}
        </p>

        <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1fr)_300px]">
          <section aria-labelledby="titulo-espacos">
            <div className="flex items-baseline justify-between gap-4 border-b-2 border-tinta pb-3">
              <h2 id="titulo-espacos" className="text-lg font-semibold text-tinta">Seus espaços</h2>
              {podeCriar && espacos.length > 0 && (
                <Link to="/criar-espaco" className="inline-flex items-center gap-1.5 text-sm font-semibold text-caneta hover:underline">
                  <Plus size={16} aria-hidden /> Criar espaço
                </Link>
              )}
            </div>

            {ordenados.length ? (
              <ul>
                {ordenados.map((e) => (
                  <LinhaEspaco key={e.slug} e={e} ultimo={e.slug === ultimo} aoMudar={recarregar} />
                ))}
              </ul>
            ) : (
              <div className="border-b border-slate-200 py-10">
                <p className="text-[17px] font-medium text-tinta">Você ainda não está em nenhum espaço.</p>
                <p className="mt-1 max-w-lg text-[15px] text-slate-600">
                  Um espaço é um helpdesk completo e separado dos outros. Crie o da sua equipe, ou cole abaixo o convite que alguém te mandou.
                </p>
                {podeCriar && (
                  <Link to="/criar-espaco" className="mt-5 inline-flex items-center gap-2 rounded-md bg-caneta px-4 py-2.5 text-[15px] font-semibold text-white hover:bg-caneta-escura">
                    <Plus size={17} aria-hidden /> Criar meu espaço
                  </Link>
                )}
              </div>
            )}

            <EntrarComConvite />
          </section>

          <aside className="lg:border-l lg:border-slate-200 lg:pl-8">
            {passos && !passos.oculto ? (
              <PrimeirosPassos dados={passos} aoOcultar={() => ocultarPassos(true)} />
            ) : (
              passos && (
                <div>
                  <h2 className="text-lg font-semibold text-tinta">Primeiros passos</h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Você ocultou a lista. {passos.concluidos} de {passos.passos.length} feitos.
                  </p>
                  <button onClick={() => ocultarPassos(false)} className="mt-3 text-sm font-semibold text-caneta hover:underline">
                    Mostrar de novo
                  </button>
                </div>
              )
            )}
            <div className="mt-8 border-t border-slate-200 pt-5">
              <p className="text-sm font-semibold text-tinta">Como a plataforma funciona</p>
              <p className="mt-1 text-sm text-slate-600">Conta, espaços, convites e avisos, em quatro telas.</p>
              <Link to="/boas-vindas" className="mt-2 inline-block text-sm font-semibold text-caneta hover:underline">
                Ver o passo a passo
              </Link>
            </div>
          </aside>
        </div>
      </main>
      <RodapePlataforma />
    </div>
  );
}

function PrimeirosPassos({ dados, aoOcultar }: { dados: { passos: Passo[]; concluidos: number }; aoOcultar: () => void }) {
  const total = dados.passos.length;
  const proximo = dados.passos.find((p) => !p.feito);
  return (
    <section aria-labelledby="titulo-passos">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="titulo-passos" className="text-lg font-semibold text-tinta">Primeiros passos</h2>
        <button onClick={aoOcultar} className="text-sm text-slate-600 hover:text-tinta hover:underline">
          Ocultar
        </button>
      </div>
      <p className="mt-1 text-sm text-slate-600">
        {proximo ? `${dados.concluidos} de ${total} feitos` : 'Tudo pronto. Pode ocultar esta lista.'}
      </p>
      <div className="mt-3 flex gap-1" aria-hidden>
        {dados.passos.map((p) => (
          <span key={p.id} className={`h-1.5 flex-1 rounded-full ${p.feito ? 'bg-feito' : 'bg-slate-200'}`} />
        ))}
      </div>
      <ol className="mt-5">
        {dados.passos.map((p) => {
          const agora = p === proximo;
          return (
            <li key={p.id} className="flex gap-3 border-t border-slate-200 py-3.5">
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                  p.feito ? 'bg-feito text-white' : agora ? 'border-2 border-caneta' : 'border-2 border-slate-300'
                }`}
                aria-hidden
              >
                {p.feito && <Check size={13} strokeWidth={3} />}
              </span>
              <div className="min-w-0">
                <p className={`text-[15px] leading-snug ${p.feito ? 'text-slate-500 line-through decoration-slate-300' : agora ? 'font-semibold text-tinta' : 'text-slate-800'}`}>
                  {p.titulo}
                  <span className="sr-only">{p.feito ? ' (feito)' : ' (a fazer)'}</span>
                </p>
                {agora && <p className="mt-1 text-sm leading-relaxed text-slate-600">{p.texto}</p>}
                {agora && p.acao && (
                  <a href={p.acao.href} className="mt-2.5 inline-block rounded-md bg-caneta px-3 py-1.5 text-sm font-semibold text-white hover:bg-caneta-escura">
                    {p.acao.rotulo}
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function LinhaEspaco({ e, ultimo, aoMudar }: { e: EspacoResumo; ultimo: boolean; aoMudar: () => void }) {
  const [menu, setMenu] = useState(false);
  const [erro, setErro] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const fora = (ev: MouseEvent) => !ref.current?.contains(ev.target as Node) && setMenu(false);
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [menu]);

  const ti = !!e.perfil && EQUIPE_TI.includes(e.perfil);
  const cor = e.ativo ? e.corPrimaria : '#94a3b8';
  const rotuloChamados = ti ? 'Chamados abertos' : 'Seus chamados';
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
    <li className="border-b border-slate-200 py-4">
      <div className="flex items-center gap-4">
        <span className="h-11 w-1 shrink-0 rounded-full" style={{ background: cor }} aria-hidden />
        {e.logoUrl ? (
          <img src={e.logoUrl} alt="" className="h-10 w-10 shrink-0 rounded object-contain" />
        ) : (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded text-sm font-semibold text-white" style={{ background: cor }} aria-hidden>
            {e.nome.slice(0, 2).toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2">
            {e.ativo ? (
              <a href={`/e/${e.slug}`} className="truncate text-base font-semibold text-tinta hover:underline">{e.nome}</a>
            ) : (
              <span className="truncate text-base font-semibold text-slate-600">{e.nome}</span>
            )}
            {ultimo && e.ativo && <span className="shrink-0 rounded-sm bg-papel px-1.5 py-0.5 text-xs text-slate-700">Último usado</span>}
          </p>
          <p className="truncate text-sm text-slate-600">
            {e.ativo
              ? `${e.perfil ? NOMES_PERFIL[e.perfil] : 'Sem acesso'}, ${e.modo === 'MSP' ? 'prestador (MSP)' : 'TI interna'}`
              : 'Seu acesso foi desativado pelo administrador'}
          </p>
          {e.ativo && (
            <p className="mt-0.5 text-sm text-slate-600 sm:hidden">
              {e.naoLidas} avisos novos, {e.chamadosAbertos} {ti ? 'chamados abertos' : 'chamados seus'}
            </p>
          )}
        </div>

        {e.ativo && (
          <dl className="hidden shrink-0 gap-7 text-right sm:flex">
            <div>
              <dt className="text-xs text-slate-600">Avisos novos</dt>
              <dd className={`text-lg font-semibold tabular-nums ${e.naoLidas ? 'text-caneta' : 'text-slate-400'}`}>{e.naoLidas}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-600">{rotuloChamados}</dt>
              <dd className="text-lg font-semibold tabular-nums text-tinta">{e.chamadosAbertos}</dd>
            </div>
          </dl>
        )}

        {e.ativo && (
          <a
            href={`/e/${e.slug}`}
            className="hidden shrink-0 rounded-md border border-slate-300 px-3.5 py-2 text-sm font-semibold text-tinta hover:border-tinta md:inline-block"
            aria-label={`Entrar em ${e.nome}`}
          >
            Entrar
          </a>
        )}
        <div ref={ref} className="relative shrink-0">
          <button
            onClick={() => setMenu(!menu)}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-tinta"
            aria-label={`Opções do espaço ${e.nome}`}
            aria-haspopup="menu"
            aria-expanded={menu}
          >
            <MoreHorizontal size={18} />
          </button>
          {menu && (
            <div role="menu" className="absolute right-0 z-20 mt-1 w-52 overflow-hidden rounded-md border border-slate-200 bg-white py-1 shadow-lg">
              {e.ativo && <a href={`/e/${e.slug}/perfil`} role="menuitem" className="block px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">Meu perfil neste espaço</a>}
              <button onClick={sairDoEspaco} role="menuitem" className="block w-full px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50">Sair do espaço</button>
            </div>
          )}
        </div>
      </div>
      {erro && <div className="mt-3 pl-5"><Alerta>{erro}</Alerta></div>}
    </li>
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
    <form onSubmit={enviar} className="mt-8">
      <label htmlFor="convite" className="text-[15px] font-semibold text-tinta">Recebeu um convite?</label>
      <p className="mt-0.5 text-sm text-slate-600">Cole o link ou o código que mandaram para você entrar no espaço de outra equipe.</p>
      <div className="mt-3 flex max-w-lg gap-2">
        <input
          id="convite"
          value={valor}
          onChange={(ev) => setValor(ev.target.value)}
          placeholder="https://…/convite/…"
          className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-2 text-[15px] text-tinta outline-none focus:border-caneta focus:ring-2 focus:ring-caneta/20"
        />
        <button type="submit" className="rounded-md bg-tinta px-4 text-sm font-semibold text-white hover:bg-slate-800">Abrir convite</button>
      </div>
    </form>
  );
}

// =====================================================================
// Apresentação (sem login)
// =====================================================================

const PASSOS = [
  { titulo: 'Crie a sua conta', texto: 'Nome, e-mail e senha. É a mesma conta para tudo na plataforma.' },
  { titulo: 'Crie um espaço, ou entre em um', texto: 'Cada espaço é um helpdesk separado. Crie o da sua equipe ou abra o convite de outra.' },
  { titulo: 'Chame a equipe', texto: 'Convide por e-mail ou por link, cadastre setores e salas e abra o primeiro chamado.' },
];

const EXEMPLOS = [
  { nome: 'TI da Procuradoria', papel: 'Administrador', cor: '#1d4ed8', n: 7 },
  { nome: 'Escritório Lima', papel: 'Técnico, prestador (MSP)', cor: '#1e7a4c', n: 2 },
  { nome: 'Laboratório de testes', papel: 'Administrador', cor: '#b45309', n: 0 },
];

const MODULOS = [
  { titulo: 'Chamados com prazo', texto: 'SLA por criticidade, fila da equipe, avaliação no fim e um armário com as soluções que já deram certo.' },
  { titulo: 'Patrimônio com etiqueta QR', texto: 'Cada equipamento com etiqueta: quem usa, onde está, termo de responsabilidade, licenças e estoque.' },
  { titulo: 'Chat e comunicados', texto: 'Conversa em tempo real com quem abriu o chamado, avisos com confirmação de leitura e registro de incidentes.' },
  { titulo: 'Preventivas e contratos', texto: 'Manutenções agendadas que viram chamado sozinhas, fornecedores, contratos e a quem escalar.' },
  { titulo: 'Relatórios e horas', texto: 'Tempo de atendimento, chamados por setor, horas trabalhadas e pacotes de horas por cliente.' },
  { titulo: 'Plantas dos andares', texto: 'Salas e equipamentos marcados na planta, para achar a impressora do 3º andar sem perguntar.' },
];

function Landing() {
  const { status } = useConta();
  const aberto = !!status?.cadastroAberto;
  return (
    <div className="min-h-screen bg-white text-tinta">
      <header className="border-b border-slate-200">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-6 lg:px-8">
          <Marca />
          <nav className="ml-auto flex items-center gap-1" aria-label="Conta">
            <Link to="/entrar" className="rounded-md px-3 py-2 text-[15px] font-medium text-slate-700 hover:text-tinta hover:underline">Entrar</Link>
            {aberto && <Link to="/criar-conta" className="rounded-md bg-caneta px-4 py-2 text-[15px] font-semibold text-white hover:bg-caneta-escura">Criar conta</Link>}
          </nav>
        </div>
      </header>

      <main>
        <section className="border-b border-slate-200">
          {/* O texto alinha com o resto da página (6xl); o painel do ticket vai até a borda direita */}
          <div className="grid lg:grid-cols-[1.15fr_0.85fr]">
            <div className="px-6 pb-16 pt-14 lg:pb-24 lg:pl-[max(2rem,calc((100vw-72rem)/2+2rem))] lg:pr-12 lg:pt-24">
              <h1 className="max-w-xl text-[40px] font-semibold leading-[1.08] tracking-[-0.02em] sm:text-[52px]">
                Todo chamado com número, prazo e alguém cuidando.
              </h1>
              <p className="mt-6 max-w-lg text-lg leading-relaxed text-slate-600">
                O helpdesk da TI da sua organização: chamados com SLA, patrimônio com etiqueta QR, chat, comunicados e relatórios. Com uma conta você cria o helpdesk da sua equipe e participa dos de outras.
              </p>
              <div className="mt-9 flex flex-wrap items-center gap-3">
                {aberto && (
                  <Link to="/criar-conta" className="rounded-md bg-caneta px-5 py-3 text-base font-semibold text-white hover:bg-caneta-escura">
                    Criar conta grátis
                  </Link>
                )}
                <Link to="/entrar" className="rounded-md border border-slate-300 px-5 py-3 text-base font-semibold hover:border-tinta">
                  Já tenho conta
                </Link>
              </div>
              <p className="mt-5 text-sm text-slate-600">Código aberto. Sem cartão, sem período de teste.</p>
            </div>
            <div className="flex items-center justify-center border-slate-200 bg-papel px-6 pb-24 pt-14 lg:border-l lg:py-20">
              <TicketDeAtendimento />
            </div>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-12 px-6 py-20 lg:grid-cols-[0.9fr_1.1fr] lg:px-8" aria-labelledby="como-comecar">
          <div>
            <h2 id="como-comecar" className="text-3xl font-semibold tracking-tight">Uma conta, vários helpdesks</h2>
            <p className="mt-3 max-w-md text-[17px] leading-relaxed text-slate-600">
              Atende a TI da sua empresa e um cliente por fora? Cada um fica no seu espaço, com chamados, equipamentos e equipe separados. Você troca de um para o outro sem sair.
            </p>
            <div className="mt-8 max-w-md border-t-2 border-tinta" aria-label="Exemplo da lista de espaços de uma conta" role="img">
              {EXEMPLOS.map((x) => (
                <div key={x.nome} className="flex items-center gap-3 border-b border-slate-200 py-3">
                  <span className="h-8 w-1 rounded-full" style={{ background: x.cor }} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold">{x.nome}</p>
                    <p className="truncate text-[13px] text-slate-600">{x.papel}</p>
                  </div>
                  <p className="text-right text-[13px] text-slate-600">
                    <span className="block text-base font-semibold tabular-nums text-tinta">{x.n}</span>
                    abertos
                  </p>
                </div>
              ))}
            </div>
          </div>

          <ol className="self-start border-t border-slate-200">
            {PASSOS.map((p, i) => (
              <li key={p.titulo} className="grid grid-cols-[3rem_1fr] gap-2 border-b border-slate-200 py-7">
                <span className="text-[32px] font-semibold leading-none tabular-nums text-caneta" aria-hidden>{i + 1}</span>
                <div>
                  <h3 className="text-xl font-semibold">{p.titulo}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-slate-600">{p.texto}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="bg-papel" aria-labelledby="modulos">
          <div className="mx-auto max-w-6xl px-6 py-20 lg:px-8">
            <h2 id="modulos" className="max-w-xl text-3xl font-semibold tracking-tight">O que vem em cada espaço</h2>
            <p className="mt-3 max-w-xl text-[17px] text-slate-600">Tudo ligado: o chamado sabe qual equipamento é, o equipamento sabe em que sala está.</p>
            <dl className="mt-12 grid gap-x-12 md:grid-cols-2">
              {MODULOS.map((m) => (
                <div key={m.titulo} className="border-t border-slate-300 py-6">
                  <dt className="text-lg font-semibold">{m.titulo}</dt>
                  <dd className="mt-1.5 max-w-md text-[15px] leading-relaxed text-slate-600">{m.texto}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="bg-tinta text-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-10 gap-y-6 px-6 py-16 lg:px-8">
            <div className="max-w-xl">
              <h2 className="text-3xl font-semibold tracking-tight">Comece pelo helpdesk da sua equipe.</h2>
              <p className="mt-2 text-[17px] text-slate-300">Leva uns cinco minutos. Dá para convidar o resto da equipe depois.</p>
            </div>
            <div className="flex flex-wrap gap-3 lg:ml-auto">
              {aberto && (
                <Link to="/criar-conta" className="rounded-md bg-white px-5 py-3 text-base font-semibold text-tinta hover:bg-slate-100">Criar conta</Link>
              )}
              <Link to="/entrar" className="rounded-md border border-white/40 px-5 py-3 text-base font-semibold text-white hover:border-white">Entrar</Link>
            </div>
          </div>
        </section>
      </main>

      <RodapePlataforma />
    </div>
  );
}
