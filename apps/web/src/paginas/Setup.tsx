import { Building2, Network } from 'lucide-react';
import { Check, X } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Alerta, Botao, Campo, Cartao, Entrada } from '../componentes/ui';
import { useSessao } from '../sessao';
import { ModoOperacao, Usuario } from '../tipos';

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

/**
 * Modo único: assistente da primeira execução (a instalação).
 * Modo multi: "Criar meu ambiente" — qualquer equipe de TI cria o seu.
 */
export default function Setup() {
  const { config, entrar } = useSessao();
  const navegar = useNavigate();
  const multi = config?.modoInstalacao === 'multi';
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
      api<{ slug: string; disponivel: boolean; motivo?: string }>(`/ambientes/disponivel/${encodeURIComponent(slug)}`)
        .then(setDisponivel)
        .catch(() => setDisponivel(null));
    }, 350);
    return () => clearTimeout(t);
  }, [multi, slug]);

  async function concluir(e: FormEvent) {
    e.preventDefault();
    if (admin.senha !== admin.confirmacao) return setErro('As senhas não conferem');
    setErro('');
    setEnviando(true);
    try {
      const { confirmacao: _c, ...dadosAdmin } = admin;
      const r = await api<{ token: string; usuario: Usuario; slug: string }>('/setup', {
        metodo: 'POST',
        corpo: { nomeOrganizacao, corPrimaria, modo, admin: dadosAdmin, ...(multi && { slug, aceiteTermos: aceite }) },
      });
      entrar(r.token, r.usuario, r.slug);
      navegar('/', { replace: true });
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Cartao className="w-full max-w-xl p-8">
        <p className="text-sm font-medium text-primaria">
          {multi ? 'Criar meu ambiente' : 'Configuração inicial'} · passo {passo} de 3
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">
          {multi ? 'Um Helpdesk só da sua equipe' : 'Bem-vindo ao Helpdesk TI'}
        </h1>
        {multi && passo === 1 && (
          <p className="mt-1 text-sm text-slate-500">
            Seus dados ficam separados dos outros ambientes. Já tem um?{' '}
            <Link to="/?trocar=1" className="text-primaria hover:underline">Entrar</Link>
          </p>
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
              <Campo rotulo="Endereço do ambiente" dica="É por ele que a sua equipe entra. Letras minúsculas, números e hífen.">
                <div className="flex items-center rounded-lg border border-slate-300 bg-white focus-within:border-primaria focus-within:ring-2 focus-within:ring-primaria/20">
                  <span className="pl-3 text-sm text-slate-500">
                    <span className="hidden sm:inline">{window.location.host}</span>/entrar/
                  </span>
                  <input
                    required
                    value={slug}
                    onChange={(e) => {
                      setSlugEditado(true);
                      setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                    }}
                    className="min-w-0 flex-1 rounded-r-lg bg-transparent py-2 pr-3 text-sm outline-none"
                    aria-label="Endereço do ambiente"
                  />
                </div>
                {disponivel?.slug === slug && (
                  <p className={`mt-1 flex items-center gap-1 text-xs ${disponivel.disponivel ? 'text-emerald-600' : 'text-red-600'}`}>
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
                />
                <span className="text-sm text-slate-500">{corPrimaria}</span>
              </div>
            </Campo>
            <div className="flex justify-end">
              <Botao type="submit" disabled={multi && !(disponivel?.slug === slug && disponivel.disponivel)}>Continuar</Botao>
            </div>
          </form>
        )}

        {passo === 2 && (
          <div className="mt-6 space-y-4">
            <p className="text-sm text-slate-600">Como a sua equipe de TI trabalha?</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {MODOS.map(({ valor, titulo, texto, icone: Icone }) => (
                <button
                  key={valor}
                  type="button"
                  onClick={() => setModo(valor)}
                  className={`rounded-xl border-2 p-4 text-left transition ${
                    modo === valor ? 'border-primaria bg-primaria/5' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <Icone className="text-primaria" size={22} />
                  <p className="mt-2 font-medium text-slate-900">{titulo}</p>
                  <p className="mt-1 text-sm text-slate-500">{texto}</p>
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500">O modo não pode ser alterado depois.</p>
            <div className="flex justify-between">
              <Botao variante="secundario" onClick={() => setPasso(1)}>Voltar</Botao>
              <Botao onClick={() => setPasso(3)}>Continuar</Botao>
            </div>
          </div>
        )}

        {passo === 3 && (
          <form className="mt-6 space-y-4" onSubmit={concluir}>
            <p className="text-sm text-slate-600">
              {multi ? 'Crie a sua conta de administrador deste ambiente.' : 'Crie a conta do administrador do sistema.'}
            </p>
            <Campo rotulo="Nome">
              <Entrada required minLength={2} value={admin.nome} onChange={(e) => setAdmin({ ...admin, nome: e.target.value })} autoFocus />
            </Campo>
            <Campo rotulo="E-mail">
              <Entrada type="email" required value={admin.email} onChange={(e) => setAdmin({ ...admin, email: e.target.value })} />
            </Campo>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Senha" dica="Mínimo de 8 caracteres">
                <Entrada type="password" required minLength={8} value={admin.senha} onChange={(e) => setAdmin({ ...admin, senha: e.target.value })} />
              </Campo>
              <Campo rotulo="Confirmar senha">
                <Entrada type="password" required value={admin.confirmacao} onChange={(e) => setAdmin({ ...admin, confirmacao: e.target.value })} />
              </Campo>
            </div>
            {multi && (
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" required checked={aceite} onChange={(e) => setAceite(e.target.checked)} className="mt-0.5" />
                <span>
                  Li e aceito os{' '}
                  <a href="/termos-de-uso" target="_blank" rel="noreferrer" className="text-primaria hover:underline">termos de uso</a> e a{' '}
                  <a href="/privacidade" target="_blank" rel="noreferrer" className="text-primaria hover:underline">política de privacidade</a>.
                </span>
              </label>
            )}
            <Alerta>{erro}</Alerta>
            <div className="flex justify-between">
              <Botao type="button" variante="secundario" onClick={() => setPasso(2)}>Voltar</Botao>
              <Botao type="submit" disabled={enviando || (multi && !aceite)}>{enviando ? 'Configurando…' : multi ? 'Criar ambiente' : 'Concluir instalação'}</Botao>
            </div>
          </form>
        )}
      </Cartao>
    </div>
  );
}
