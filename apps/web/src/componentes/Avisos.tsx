import { Megaphone, Siren } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useSessao } from '../sessao';
import { useEvento } from '../tempoReal';
import { EQUIPE_TI, STATUS_INCIDENTE, StatusIncidente } from '../tipos';

interface IncidenteAtivo {
  id: string;
  titulo: string;
  status: StatusIncidente;
}
interface Pendente {
  id: string;
  titulo: string;
  importancia: string;
  exigeConfirmacao: boolean;
}

/**
 * Faixas no topo de todas as telas:
 *  - problema conhecido (incidente em andamento) — evita chamado repetido;
 *  - comunicado esperando confirmação, ou urgente ainda não lido.
 */
export default function Avisos({ compacto = false }: { compacto?: boolean }) {
  const { usuario } = useSessao();
  const local = useLocation();
  const navegar = useNavigate();
  const [incidentes, setIncidentes] = useState<IncidenteAtivo[]>([]);
  const [pendentes, setPendentes] = useState<Pendente[]>([]);
  const [enviando, setEnviando] = useState<string | null>(null);

  const carregarIncidentes = useCallback(() => {
    api<IncidenteAtivo[]>('/incidentes/ativos').then(setIncidentes).catch(() => {});
  }, []);
  const carregarPendentes = useCallback(() => {
    api<Pendente[]>('/comunicados/pendentes').then(setPendentes).catch(() => {});
  }, []);
  useEffect(carregarIncidentes, [carregarIncidentes]);
  useEffect(carregarPendentes, [carregarPendentes, local.pathname]);
  useEvento('incidentes:alterados', carregarIncidentes, true);
  useEvento('comunicados:alterados', carregarPendentes, true);

  const ti = !!usuario && EQUIPE_TI.includes(usuario.perfil);

  async function meAfeta(id: string) {
    setEnviando(id);
    try {
      const r = await api<{ id: string }>(`/incidentes/${id}/me-afeta`, { metodo: 'POST' });
      navegar(`/chamados/${r.id}`);
    } finally {
      setEnviando(null);
    }
  }

  if (!incidentes.length && !pendentes.length) return null;
  // Compacto (chat): uma linha por aviso, colado no topo
  const caixa = compacto ? 'space-y-1 border-b border-slate-200 bg-white px-3 py-2 lg:px-4' : 'mb-5 space-y-2';
  const linha = compacto ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-sm';
  return (
    <div className={`${caixa} print:hidden`}>
      {incidentes.map((i) => (
        <div key={i.id} className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-red-200 bg-red-50 ${linha}`}>
          <Siren size={compacto ? 15 : 18} className="shrink-0 text-red-600" />
          <p className={`min-w-0 flex-1 text-red-900 ${compacto ? 'truncate' : 'min-w-[12rem]'}`}>
            <span className="font-semibold">Problema conhecido:</span>{' '}
            {compacto ? <Link to={`/incidentes/${i.id}`} className="underline">{i.titulo}</Link> : i.titulo}
            <span className={`ml-2 rounded px-1.5 py-0.5 text-xs ${STATUS_INCIDENTE[i.status].cor}`}>{STATUS_INCIDENTE[i.status].nome}</span>
          </p>
          <div className="flex gap-2">
            {!compacto && (
              <Link to={`/incidentes/${i.id}`} className="rounded-md px-2 py-1 text-red-700 hover:bg-red-100">
                Acompanhar
              </Link>
            )}
            {!ti && (
              <button
                onClick={() => meAfeta(i.id)}
                disabled={enviando === i.id}
                className="rounded-md bg-red-600 px-2.5 py-1 font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                Isso me afeta
              </button>
            )}
          </div>
        </div>
      ))}
      {pendentes.map((p) => (
        <Link
          key={p.id}
          to={`/comunicados/${p.id}`}
          className={`flex items-center gap-3 rounded-lg border ${linha} ${
            p.importancia === 'URGENTE' ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-blue-200 bg-blue-50 text-blue-900'
          } hover:brightness-95`}
        >
          <Megaphone size={18} className="shrink-0" />
          <span className={`min-w-0 flex-1 ${compacto ? 'truncate' : ''}`}>
            <span className="font-semibold">{p.importancia === 'URGENTE' ? 'Comunicado urgente' : 'Confirme a leitura'}:</span> {p.titulo}
          </span>
          <span className="font-medium">Abrir</span>
        </Link>
      ))}
    </div>
  );
}
