import { createContext, ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { lerToken } from './api';

/**
 * Conexão em tempo real com a API (chat, sino, chamado aberto, avisos).
 * Se cair, o socket.io reconecta sozinho; as telas também recarregam ao reconectar.
 */
const Contexto = createContext<{ socket: Socket | null; conectado: boolean }>({ socket: null, conectado: false });

export function TempoRealProvider({ children }: { children: ReactNode }) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [conectado, setConectado] = useState(false);

  useEffect(() => {
    const token = lerToken();
    if (!token) return;
    const s = io({ path: '/api/socket.io', auth: { token }, transports: ['websocket', 'polling'] });
    s.on('connect', () => setConectado(true));
    s.on('disconnect', () => setConectado(false));
    setSocket(s);
    return () => {
      s.disconnect();
      setSocket(null);
    };
  }, []);

  return <Contexto.Provider value={{ socket, conectado }}>{children}</Contexto.Provider>;
}

export function useTempoReal() {
  return useContext(Contexto);
}

/** Ouve um evento enquanto o componente estiver na tela (e ao reconectar, se pedir). */
export function useEvento<T = unknown>(evento: string, tratar: (dados: T) => void, tambemAoReconectar = false) {
  const { socket } = useTempoReal();
  const ref = useRef(tratar);
  ref.current = tratar;
  useEffect(() => {
    if (!socket) return;
    const f = (d: T) => ref.current(d);
    socket.on(evento, f);
    const reconectou = () => ref.current(undefined as T);
    if (tambemAoReconectar) socket.io.on('reconnect', reconectou);
    return () => {
      socket.off(evento, f);
      if (tambemAoReconectar) socket.io.off('reconnect', reconectou);
    };
  }, [socket, evento, tambemAoReconectar]);
}
