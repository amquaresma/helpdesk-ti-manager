import { ArrowLeft, Building2, Check, Network, X } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { api, irPara, salvarTokenConta, salvarTokenEspaco } from '../api';
import { CabecalhoPlataforma, CampoSenha, Marca } from '../componentes/plataforma';
import { Alerta, Botao, Campo, Cartao, Entrada } from '../componentes/ui';
import { useConta } from '../contaSessao';
import { TempoRealProvider } from '../tempoReal';
import { ModoOperacao } from '../tipos';

const MODOS: { valor: ModoOperacao; titulo: string; texto: string; icone: typeof Building2 }[] = [
  {
    valor: 'INTERNO',
    titulo: 'TI interna',
    texto: 'O setor de TI atende a própria organização (unidades, setores e salas).',
    icone: Building2,
  },
  {
    valor: 'MSP',
    titulo: 'Prestador de serviços (MSP)',
    texto: 'Sua equipe atende várias empresas clientes, com dados separados por cliente.',
    icone: Network,
  },
];

/** "Prefeitura de São Paulo" → "prefeitura-de-sao-paulo" (igual à API) */
function gerarSlug(texto: string) {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
}

/** Modo único: assistente da primeira execução (a instalação), que cria também a conta do administrador. */
export default function Setup() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-4">
      <div className="mb-6"><Marca /></div>
      <Assistente instalacao />
    </div>
  );
}

/** "Criar espaço" de quem já tem conta (página inicial). */
export function CriarEspaco() {
  const { conta, status, carregando, sair } = useConta();
  if (carregando) return null;
  if (!conta) return <Navigate to="/entrar?volta=/criar-espaco" replace />;
  if (!status?.cadastroAberto || conta.origem !== 'LOCAL') return <Navigate to="/" replace />;
  return (
    <TempoRealProvider>
      <div className="min-h-screen bg-slate-50">
        <CabecalhoPlataforma conta={conta} aoSair={() => { sair(); irPara('/'); }} />
        <main className="flex justify-center px-4 py-10">
          <div className="w-full max-w-xl">
            <Link to="/" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft size={15} /> Página inicial</Link>
            <Assistente instalacao={false} />
          </div>
        </main>
      </div>
    </TempoRealProvider>
  );
}

function Assistente({ instalacao }: { instalacao: boolean }) {
  const { status } = useConta();
  const multi = status?.modoInstalacao === 'multi';
  const totalPassos = instalacao ? 3 : 2;
  const [passo, setPasso] = useState(1);
  const [nomeOrganizacao, setNomeOrganizacao] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEditado, setSlugEditado] = useState(false);
  const [disponivel, setDisponivel] = useState<{ slug: string; disponivel: boolean; motivo?: string } | null>(null);
  const [corPrimaria, setCorPrimaria] = useState('#2563eb');
  const [modo, setModo] = useState<ModoOperacao>('INTERNO');
  const [admin, setAdmin] = useState({ nome: '', email: '', senha: '', confirmacao: '' });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [aceite, setAceite] = useState(false);

  // Sugere o endereço a partir do nome, até a pessoa mexer nele
  useEffect(() => {
    if (!slugEditado) setSlug(gerarSlug(nomeOrganizacao));
  }, [nomeOrganizacao, slugEditado]);

  // Confere se o endereço está livre (espera a pessoa parar de digitar)
  useEffect(() => {
    if (!multi || !slug) return setDisponivel(null);
    const t = setTimeout(() => {
      api<{ slug: string; disponivel: boolean; motivo?: string }>(`/ambientes/disponivel/${encodeURIComponent(slug)}`, { token: null })
        .then(setDisponivel)
        .catch(() => setDisponivel(null));
    }, 350);
    return () => clearTimeout(t);
  }, [multi, slug]);

  async function concluir(e: FormEvent) {
    e.preventDefault();
    if (instalacao && admin.senha !== admin.confirmacao) return setErro('As senhas não conferem');
    setErro('');
    setEnviando(true);
    const espaco = { nomeOrganizacao, corPrimaria, modo, ...(multi && { slug, aceiteTermos: aceite }) };
    try {
      if (instalacao) {
        const { confirmacao: _c, ...dadosAdmin } = admin;
        const r = await api<{ token: string; tokenConta: string; slug: string }>('/setup', { metodo: 'POST', token: null, corpo: { ...espaco, admin: dadosAdmin } });
        salvarTokenConta(r.tokenConta);
        salvarTokenEspaco(r.slug, r.token);
        irPara(`/e/${r.slug}`);
      } else {
        const r = await api<{ token: string; slug: string }>('/conta/espacos', { metodo: 'POST', corpo: espaco });
        salvarTokenEspaco(r.slug, r.token);
        irPara(`/e/${r.slug}`);
      }
    } catch (e) {
      setErro((e as Error).message);
      setEnviando(false);
    }
  }

  const termos = multi && (
    <label className="flex items-start gap-2 text-sm text-slate-700">
      <input type="checkbox" required checked={aceite} onChange={(e) => setAceite(e.target.checked)} className="mt-0.5" />
      <span>
        Li e aceito os{' '}
        <a href="/termos-de-uso" target="_blank" rel="noreferrer" className="text-primaria underline underline-offset-2">termos de uso</a> e a{' '}
        <a href="/privacidade" target="_blank" rel="noreferrer" className="text-primaria underline underline-offset-2">política de privacidade</a>.
      </span>
    </label>
  );

  return (
    <Cartao className="w-full max-w-xl p-8">
      <p className="text-sm font-medium text-primaria">
        {instalacao ? 'Configuração inicial' : 'Novo espaço'} · passo {passo} de {totalPassos}
      </p>
      <h1 className="mt-1 text-2xl font-semibold text-slate-900">{instalacao ? 'Bem-vindo ao Helpdesk TI' : 'Um helpdesk novo, só desta equipe'}</h1>
      {!instalacao && passo === 1 && (
        <p className="mt-1 text-sm text-slate-600">Os chamados, equipamentos e pessoas deste espaço ficam separados dos seus outros espaços. Você será o administrador.</p>
      )}

      {passo === 1 && (
        <form
          className="mt-6 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (multi && !disponivel?.disponivel) return;
            setPasso(2);
          }}
        >
          <Campo rotulo="Nome da organização" dica="Aparece no topo do sistema e nos relatórios.">
            <Entrada required minLength={2} value={nomeOrganizacao} onChange={(e) => setNomeOrganizacao(e.target.value)} autoFocus />
          </Campo>
          {multi && (
            <Campo rotulo="Endereço do espaço" dica="Aparece no link de cada tela. Letras minúsculas, números e hífen.">
              <div className="flex items-center rounded-lg border border-slate-300 bg-white focus-within:border-primaria focus-within:ring-2 focus-within:ring-primaria/20">
                <span className="pl-3 text-sm text-slate-500">
                  <span className="hidden sm:inline">{window.location.host}</span>/e/
                </span>
                <input
                  required
                  value={slug}
                  onChange={(e) => {
                    setSlugEditado(true);
                    setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                  }}
                  className="min-w-0 flex-1 rounded-r-lg bg-transparent py-2 pr-3 text-sm outline-none"
                  aria-label="Endereço do espaço"
                />
              </div>
              {disponivel?.slug === slug && (
                <p className={`mt-1 flex items-center gap-1 text-xs ${disponivel.disponivel ? 'text-emerald-700' : 'text-red-700'}`}>
                  {disponivel.disponivel ? <Check size={14} /> : <X size={14} />}
                  {disponivel.disponivel ? 'Disponível' : disponivel.motivo}
                </p>
              )}
            </Campo>
          )}
          <Campo rotulo="Cor principal">
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={corPrimaria}
                onChange={(e) => {
                  setCorPrimaria(e.target.value);
                  document.documentElement.style.setProperty('--cor-primaria', e.target.value);
                }}
                className="h-10 w-14 cursor-pointer rounded border border-slate-300"
                aria-label="Cor principal"
              />
              <span className="text-sm text-slate-600">{corPrimaria}</span>
            </div>
          </Campo>
          <div className="flex justify-end">
            <Botao type="submit" disabled={multi && !(disponivel?.slug === slug && disponivel.disponivel)}>Continuar</Botao>
          </div>
        </form>
      )}

      {passo === 2 && (
        <form className="mt-6 space-y-4" onSubmit={instalacao ? (e) => { e.preventDefault(); setPasso(3); } : concluir}>
          <p className="text-sm text-slate-600">Como a equipe de TI deste espaço trabalha?</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {MODOS.map(({ valor, titulo, texto, icone: Icone }) => (
              <button
                key={valor}
                type="button"
                onClick={() => setModo(valor)}
                aria-pressed={modo === valor}
                className={`rounded-xl border-2 p-4 text-left transition ${modo === valor ? 'border-primaria bg-primaria/5' : 'border-slate-200 hover:border-slate-300'}`}
              >
                <Icone className="text-primaria" size={22} />
                <p className="mt-2 font-medium text-slate-900">{titulo}</p>
                <p className="mt-1 text-sm text-slate-600">{texto}</p>
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500">O modo não pode ser alterado depois.</p>
          {!instalacao && termos}
          {!instalacao && <Alerta>{erro}</Alerta>}
          <div className="flex justify-between">
            <Botao type="button" variante="secundario" onClick={() => setPasso(1)}>Voltar</Botao>
            <Botao type="submit" disabled={!instalacao && (enviando || (multi && !aceite))}>
              {instalacao ? 'Continuar' : enviando ? 'Criando…' : 'Criar espaço'}
            </Botao>
          </div>
        </form>
      )}

      {passo === 3 && instalacao && (
        <form className="mt-6 space-y-4" onSubmit={concluir}>
          <p className="text-sm text-slate-600">Crie a conta do administrador. Ela serve para entrar no sistema.</p>
          <Campo rotulo="Nome">
            <Entrada required minLength={2} value={admin.nome} onChange={(e) => setAdmin({ ...admin, nome: e.target.value })} autoFocus />
          </Campo>
          <Campo rotulo="E-mail">
            <Entrada type="email" required value={admin.email} onChange={(e) => setAdmin({ ...admin, email: e.target.value })} />
          </Campo>
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoSenha rotulo="Senha" required minLength={8} medidor autoComplete="new-password" value={admin.senha} onChange={(e) => setAdmin({ ...admin, senha: e.target.value })} />
            <CampoSenha rotulo="Confirmar senha" required autoComplete="new-password" value={admin.confirmacao} onChange={(e) => setAdmin({ ...admin, confirmacao: e.target.value })} />
          </div>
          {termos}
          <Alerta>{erro}</Alerta>
          <div className="flex justify-between">
            <Botao type="button" variante="secundario" onClick={() => setPasso(2)}>Voltar</Botao>
            <Botao type="submit" disabled={enviando || (multi && !aceite)}>{enviando ? 'Configurando…' : 'Concluir instalação'}</Botao>
          </div>
        </form>
      )}
    </Cartao>
  );
}
