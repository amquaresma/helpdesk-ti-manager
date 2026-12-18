import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { Alerta } from '../componentes/ui';
import { useSessao } from '../sessao';

/**
 * Destino da etiqueta QR (/p/AT-00012, ou /p/<ambiente>/AT-00012 no modo multi).
 * Quem pode ver a ficha vai para ela; os demais vão direto para "abrir chamado" já com o equipamento.
 */
export default function LerQr() {
  const { codigo, slug } = useParams();
  const { config } = useSessao();
  const navegar = useNavigate();
  const [erro, setErro] = useState('');
  // Etiqueta de outro ambiente: AT-00001 existe em cada um, então nem tenta abrir
  const deOutro = !!slug && !!config?.slug && slug.toLowerCase() !== config.slug;

  useEffect(() => {
    if (deOutro) return;
    api<{ id: string; codigo: number; descricao: string; podeVer: boolean }>(`/ativos/codigo/${encodeURIComponent(codigo ?? '')}`)
      .then((r) => {
        const rotulo = `AT-${String(r.codigo).padStart(5, '0')} ${r.descricao}`;
        navegar(r.podeVer ? `/patrimonio/${r.id}` : `/chamados/novo?ativo=${r.id}&desc=${encodeURIComponent(rotulo)}`, { replace: true });
      })
      .catch((e) => setErro(e.message));
  }, [codigo, navegar, deOutro]);

  if (deOutro) {
    return (
      <Alerta>
        Esta etiqueta é do ambiente “{slug}”, e você está em “{config?.nomeOrganizacao}”. Saia e entre naquele ambiente para usá-la.
      </Alerta>
    );
  }
  return erro ? <Alerta>{erro}</Alerta> : <p className="text-sm text-slate-500">Abrindo {codigo}…</p>;
}
