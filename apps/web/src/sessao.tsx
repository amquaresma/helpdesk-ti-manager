import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  api,
  ErroApi,
  eventoSessaoExpirada,
  irPara,
  irParaLogin,
  lerTokenConta,
  lerTokenEspaco,
  sairDeTudo,
  salvarTokenConta,
  salvarTokenEspaco,
  salvarUltimoEspaco,
} from './api';
import { Conta, DadosConta, EspacoResumo, StatusSetup, Usuario } from './tipos';

/**
 * Sessão de DENTRO de um espaço (/e/<espaço>/…).
 * Entra sozinha com a conta (pede a sessão do espaço à API) e mantém o resto da tela igual a antes.
 */
interface Sessao {
  slug: string;
  config: StatusSetup | null;
  usuario: Usuario | null;
  conta: Conta | null;
  espacos: EspacoResumo[];
  carregando: boolean;
  /** Mantido por compatibilidade: troca a sessão do espaço (ex.: depois de trocar a senha). */
  entrar: (token: string, usuario: Usuario, slug?: string) => void;
  /** Sai da conta (de todos os espaços) */
  sair: () => void;
  recarregarUsuario: () => Promise<void>;
  recarregarConfig: (slug?: string | null) => Promise<void>;
  recarregarConta: () => Promise<void>;
}

const ContextoSessao = createContext<Sessao | null>(null);

export function ProvedorSessao({ slug, children }: { slug: string; children: ReactNode }) {
  const [config, setConfig] = useState<StatusSetup | null>(null);
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [conta, setConta] = useState<Conta | null>(null);
  const [espacos, setEspacos] = useState<EspacoResumo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const tentouDeNovo = useRef(false);

  /** Sessão do espaço a partir da sessão da conta. */
  const obterSessaoDoEspaco = useCallback(async () => {
    const tokenConta = lerTokenConta();
    if (!tokenConta) {
      irParaLogin();
      return false;
    }
    try {
      const r = await api<{ token: string }>(`/conta/espacos/${encodeURIComponent(slug)}/entrar`, { metodo: 'POST', token: tokenConta });
      salvarTokenEspaco(slug, r.token);
      return true;
    } catch (e) {
      if (e instanceof ErroApi && e.status === 401) {
        salvarTokenConta(null);
        irParaLogin();
      } else if (e instanceof ErroApi && e.status === 403 && /senha/i.test(e.message)) {
        irPara(`/criar-senha?volta=${encodeURIComponent(window.location.pathname)}`);
      } else {
        setErro((e as Error).message);
      }
      return false;
    }
  }, [slug]);

  const recarregarConfig = useCallback(async () => {
    const c = await api<StatusSetup>('/ambientes/atual');
    setConfig(c);
    if (c.corPrimaria) document.documentElement.style.setProperty('--cor-primaria', c.corPrimaria);
    document.title = c.nomeOrganizacao ? `${c.nomeOrganizacao} · Helpdesk TI` : 'Helpdesk TI';
  }, []);

  const recarregarUsuario = useCallback(async () => {
    try {
      setUsuario(await api<Usuario>('/auth/me'));
    } catch {
      setUsuario(null);
    }
  }, []);

  const recarregarConta = useCallback(async () => {
    try {
      const d = await api<DadosConta>('/conta');
      setConta(d.conta);
      setEspacos(d.espacos);
      if (d.conta.senhaProvisoria) irPara(`/criar-senha?volta=${encodeURIComponent(window.location.pathname)}`);
    } catch {
      /* o sino e o seletor de espaços ficam sem dados; o resto da tela continua */
    }
  }, []);

  const iniciar = useCallback(async () => {
    setCarregando(true);
    if (!lerTokenEspaco(slug) && !(await obterSessaoDoEspaco())) return;
    try {
      await Promise.all([recarregarConfig(), recarregarUsuario(), recarregarConta()]);
      salvarUltimoEspaco(slug);
    } catch (e) {
      if (!(e instanceof ErroApi && e.status === 401)) setErro((e as Error).message);
    } finally {
      setCarregando(false);
    }
  }, [slug, obterSessaoDoEspaco, recarregarConfig, recarregarUsuario, recarregarConta]);

  useEffect(() => {
    void iniciar();
    // Sessão do espaço expirou (ou a senha mudou em outra aba): tenta de novo com a conta, uma vez
    const aoExpirar = () => {
      if (tentouDeNovo.current) return irParaLogin();
      tentouDeNovo.current = true;
      void obterSessaoDoEspaco().then((ok) => ok && window.location.reload());
    };
    eventoSessaoExpirada.addEventListener('expirou', aoExpirar);
    return () => eventoSessaoExpirada.removeEventListener('expirou', aoExpirar);
  }, [iniciar, obterSessaoDoEspaco]);

  const entrar = (token: string, u: Usuario) => {
    salvarTokenEspaco(slug, token);
    setUsuario(u);
  };
  const sair = () => {
    sairDeTudo();
    irPara('/');
  };

  if (erro) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <p className="text-lg font-semibold text-slate-900">Não foi possível abrir este espaço</p>
          <p className="mt-2 text-sm text-slate-600">{erro}</p>
          <a href="/" className="mt-6 inline-block rounded-lg bg-primaria px-4 py-2 text-sm font-medium text-white">Ir para a página inicial</a>
        </div>
      </div>
    );
  }

  return (
    <ContextoSessao.Provider
      value={{ slug, config, usuario, conta, espacos, carregando, entrar, sair, recarregarUsuario, recarregarConfig, recarregarConta }}
    >
      {children}
    </ContextoSessao.Provider>
  );
}

export function useSessao() {
  const ctx = useContext(ContextoSessao);
  if (!ctx) throw new Error('useSessao fora do ProvedorSessao');
  return ctx;
}

/** Fora de um espaço (páginas públicas que também aparecem lá dentro): null em vez de erro. */
export function useSessaoOpcional() {
  return useContext(ContextoSessao);
}
