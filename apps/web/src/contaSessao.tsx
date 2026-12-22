import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api, eventoSessaoExpirada, lerTokenConta, sairDeTudo, salvarTokenConta } from './api';
import { Conta, DadosConta, EspacoResumo, StatusSetup } from './tipos';

/** Sessão da PLATAFORMA (fora de um espaço): página inicial, minha conta, login, cadastro. */
interface SessaoConta {
  status: StatusSetup | null;
  conta: Conta | null;
  espacos: EspacoResumo[];
  carregando: boolean;
  /** Guarda a sessão da conta recebida no login/cadastro */
  entrarConta: (tokenConta: string, dados?: DadosConta) => Promise<void>;
  sair: () => void;
  recarregar: () => Promise<void>;
}

const Contexto = createContext<SessaoConta | null>(null);

export function ProvedorConta({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<StatusSetup | null>(null);
  const [dados, setDados] = useState<DadosConta | null>(null);
  const [carregando, setCarregando] = useState(true);

  const recarregar = useCallback(async () => {
    if (!lerTokenConta()) return setDados(null);
    try {
      setDados(await api<DadosConta>('/conta'));
    } catch {
      setDados(null);
    }
  }, []);

  useEffect(() => {
    Promise.all([
      api<StatusSetup>('/setup/status').then(setStatus).catch(() => setStatus(null)),
      recarregar(),
    ]).finally(() => setCarregando(false));
    document.documentElement.style.setProperty('--cor-primaria', '#2563eb');
    const aoExpirar = () => setDados(null);
    eventoSessaoExpirada.addEventListener('expirou', aoExpirar);
    return () => eventoSessaoExpirada.removeEventListener('expirou', aoExpirar);
  }, [recarregar]);

  const entrarConta = async (tokenConta: string, d?: DadosConta) => {
    salvarTokenConta(tokenConta);
    if (d?.conta) setDados({ conta: d.conta, espacos: d.espacos });
    else await recarregar();
  };
  const sair = () => {
    sairDeTudo();
    setDados(null);
  };

  return (
    <Contexto.Provider value={{ status, conta: dados?.conta ?? null, espacos: dados?.espacos ?? [], carregando, entrarConta, sair, recarregar }}>
      {children}
    </Contexto.Provider>
  );
}

export function useConta() {
  const c = useContext(Contexto);
  if (!c) throw new Error('useConta fora do ProvedorConta');
  return c;
}

export function useContaOpcional() {
  return useContext(Contexto);
}
