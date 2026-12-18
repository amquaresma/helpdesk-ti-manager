import { CheckCircle2, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { dataHora } from '../componentes/chamados';
import Markdown from '../componentes/Markdown';
import { Alerta, Botao, Cartao } from '../componentes/ui';
import { useSessao } from '../sessao';
import { codigoAtivo, Termo } from '../tipos';

export default function TermoPagina() {
  const { id } = useParams();
  const { usuario } = useSessao();
  const [t, setT] = useState<Termo | null>(null);
  const [erro, setErro] = useState('');
  const [li, setLi] = useState(false);

  useEffect(() => {
    api<Termo>(`/termos/${id}`).then(setT).catch((e) => setErro(e.message));
  }, [id]);

  async function aceitar() {
    try {
      setT(await api<Termo>(`/termos/${id}/aceite`, { metodo: 'POST' }));
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  if (!t) return erro ? <Alerta>{erro}</Alerta> : <p className="text-sm text-slate-500">Carregando…</p>;
  const minha = t.usuarioId === usuario?.id;
  const pendente = !t.aceitoEm && !t.canceladoEm;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to={`/patrimonio/${t.ativo.id}`} className="text-sm text-slate-500 hover:text-slate-700">← {codigoAtivo(t.ativo.codigo)}</Link>
        <Botao variante="secundario" onClick={() => window.print()}><Printer size={15} /> Imprimir</Botao>
      </div>

      {erro && <div className="mb-4 print:hidden"><Alerta>{erro}</Alerta></div>}

      {t.aceitoEm && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          <CheckCircle2 size={18} /> Aceito por {t.usuario.nome} em {dataHora(t.aceitoEm)}{t.aceiteIp ? ` (IP ${t.aceiteIp})` : ''}.
        </div>
      )}
      {t.canceladoEm && (
        <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600 print:hidden">
          Este termo foi substituído por um mais recente e não precisa mais ser aceito.
        </div>
      )}

      <Cartao className="p-8 print:border-0 print:p-0 print:shadow-none">
        <Markdown texto={t.conteudo} />

        {/* Para quem preferir assinar no papel */}
        <div className="mt-12 hidden grid-cols-2 gap-10 text-center text-xs text-slate-600 print:grid">
          <div className="border-t border-slate-400 pt-2">{t.usuario.nome}</div>
          <div className="border-t border-slate-400 pt-2">{t.geradoPor?.nome ?? 'Equipe de TI'}</div>
        </div>
      </Cartao>

      {minha && pendente && (
        <Cartao className="mt-4 p-5 print:hidden">
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" className="mt-0.5" checked={li} onChange={(e) => setLi(e.target.checked)} />
            Li o termo e confirmo que recebi o equipamento.
          </label>
          <Botao className="mt-3" disabled={!li} onClick={aceitar}>Aceitar termo</Botao>
          <p className="mt-2 text-xs text-slate-500">O aceite fica registrado com data, hora e endereço de rede.</p>
        </Cartao>
      )}
      {!minha && pendente && <p className="mt-4 text-sm text-amber-700 print:hidden">Aguardando o aceite de {t.usuario.nome}.</p>}
    </div>
  );
}
