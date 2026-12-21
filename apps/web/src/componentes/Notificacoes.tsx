import { Bell } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Notificacao } from '../tipos';
import { useEvento } from '../tempoReal';
import { relativo } from './chamados';

export default function Notificacoes() {
  const navegar = useNavigate();
  const [aberto, setAberto] = useState(false);
  const [dados, setDados] = useState<{ itens: Notificacao[]; naoLidas: number }>({ itens: [], naoLidas: 0 });
  const ref = useRef<HTMLDivElement>(null);

  const carregar = useCallback(() => api<typeof dados>('/notificacoes').then(setDados).catch(() => {}), []);

  useEffect(() => {
    carregar();
    // O aviso chega na hora pelo tempo real; a consulta periódica é só uma rede de segurança
    const t = setInterval(carregar, 120_000);
    return () => clearInterval(t);
  }, [carregar]);
  useEvento('notificacao:nova', carregar, true);

  // fecha ao clicar fora
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setAberto(false);
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);

  async function abrir(n: Notificacao) {
    setAberto(false);
    if (!n.lida) await api(`/notificacoes/${n.id}/lida`, { metodo: 'PATCH' }).catch(() => {});
    carregar();
    if (n.link) navegar(n.link);
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => {
          setAberto(!aberto);
          if (!aberto) carregar();
        }}
        className="relative rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
        aria-label={`Notificações${dados.naoLidas ? ` (${dados.naoLidas} não lidas)` : ''}`}
      >
        <Bell size={19} />
        {dados.naoLidas > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">
            {dados.naoLidas > 9 ? '9+' : dados.naoLidas}
          </span>
        )}
      </button>

      {aberto && (
        <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-semibold text-slate-900">Notificações</p>
            {dados.naoLidas > 0 && (
              <button onClick={() => api('/notificacoes/ler-todas', { metodo: 'POST' }).then(carregar)} className="text-xs text-primaria hover:underline">
                Marcar todas como lidas
              </button>
            )}
          </div>
          <ul className="max-h-96 divide-y divide-slate-50 overflow-y-auto">
            {dados.itens.length === 0 && <li className="px-4 py-8 text-center text-sm text-slate-500">Nada por aqui.</li>}
            {dados.itens.map((n) => (
              <li key={n.id}>
                <button onClick={() => abrir(n)} className={`flex w-full gap-3 px-4 py-3 text-left hover:bg-slate-50 ${n.lida ? '' : 'bg-primaria/5'}`}>
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.lida ? 'bg-transparent' : 'bg-primaria'}`} />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-slate-800">{n.titulo}</span>
                    {n.texto && <span className="line-clamp-2 block text-xs text-slate-500">{n.texto}</span>}
                    <span className="block text-[11px] text-slate-500">{relativo(n.criadoEm)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
