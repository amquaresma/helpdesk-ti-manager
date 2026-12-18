import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { Alerta } from '../componentes/ui';

/**
 * Destino da etiqueta QR (/p/AT-00012).
 * Quem pode ver a ficha vai para ela; os demais vão direto para "abrir chamado" já com o equipamento.
 */
export default function LerQr() {
  const { codigo } = useParams();
  const navegar = useNavigate();
  const [erro, setErro] = useState('');

  useEffect(() => {
    api<{ id: string; codigo: number; descricao: string; podeVer: boolean }>(`/ativos/codigo/${encodeURIComponent(codigo ?? '')}`)
      .then((r) => {
        const rotulo = `AT-${String(r.codigo).padStart(5, '0')} ${r.descricao}`;
        navegar(r.podeVer ? `/patrimonio/${r.id}` : `/chamados/novo?ativo=${r.id}&desc=${encodeURIComponent(rotulo)}`, { replace: true });
      })
      .catch((e) => setErro(e.message));
  }, [codigo, navegar]);

  return erro ? <Alerta>{erro}</Alerta> : <p className="text-sm text-slate-500">Abrindo {codigo}…</p>;
}
