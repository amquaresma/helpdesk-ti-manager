import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api, eventoSessaoExpirada, lerToken, salvarToken } from './api';
import { StatusSetup, Usuario } from './tipos';

interface Sessao {
  config: StatusSetup | null;
  usuario: Usuario | null;
  carregando: boolean;
  entrar: (token: string, usuario: Usuario) => void;
  sair: () => void;
  recarregarUsuario: () => Promise<void>;
  recarregarConfig: () => Promise<void>;
}

const ContextoSessao = createContext<Sessao | null>(null);

export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<StatusSetup | null>(null);
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregando, setCarregando] = useState(true);

  const recarregarConfig = useCallback(async () => {
    const c = await api<StatusSetup>('/setup/status');
    setConfig(c);
    if (c.corPrimaria) document.documentElement.style.setProperty('--cor-primaria', c.corPrimaria);
    document.title = c.nomeOrganizacao ? `${c.nomeOrganizacao} · Helpdesk TI` : 'Helpdesk TI';
  }, []);

  const recarregarUsuario = useCallback(async () => {
    if (!lerToken()) return setUsuario(null);
    try {
      setUsuario(await api<Usuario>('/auth/me'));
    } catch {
      setUsuario(null);
    }
  }, []);

  useEffect(() => {
    Promise.all([recarregarConfig(), recarregarUsuario()]).finally(() => setCarregando(false));
    const aoExpirar = () => setUsuario(null);
    eventoSessaoExpirada.addEventListener('expirou', aoExpirar);
    return () => eventoSessaoExpirada.removeEventListener('expirou', aoExpirar);
  }, [recarregarConfig, recarregarUsuario]);

  const entrar = (token: string, u: Usuario) => {
    salvarToken(token);
    setUsuario(u);
  };
  const sair = () => {
    salvarToken(null);
    setUsuario(null);
  };

  return (
    <ContextoSessao.Provider
      value={{ config, usuario, carregando, entrar, sair, recarregarUsuario, recarregarConfig }}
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
