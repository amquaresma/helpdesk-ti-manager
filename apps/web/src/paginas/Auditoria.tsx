import { useEffect, useState } from 'react';
import { api } from '../api';
import { Botao, Cabecalho, Cartao, Vazio } from '../componentes/ui';
import { ItemAuditoria } from '../tipos';

const POR_PAGINA = 50;

export default function Auditoria() {
  const [itens, setItens] = useState<ItemAuditoria[]>([]);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(1);

  useEffect(() => {
    api<{ itens: ItemAuditoria[]; total: number }>(`/auditoria?pagina=${pagina}&porPagina=${POR_PAGINA}`).then((r) => {
      setItens(r.itens);
      setTotal(r.total);
    });
  }, [pagina]);

  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  return (
    <>
      <Cabecalho titulo="Auditoria" descricao="Registro de todas as ações feitas no sistema" />
      <Cartao>
        {itens.length === 0 ? (
          <Vazio>Nenhum registro.</Vazio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Quando</th>
                  <th className="px-4 py-3 font-medium">Quem</th>
                  <th className="px-4 py-3 font-medium">Ação</th>
                  <th className="px-4 py-3 font-medium">Detalhes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {itens.map((i) => (
                  <tr key={i.id}>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500">{new Date(i.criadoEm).toLocaleString('pt-BR')}</td>
                    <td className="px-4 py-3">{i.usuario?.nome ?? '—'}</td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">{i.acao}</span>{' '}
                      <span className="text-slate-600">{i.entidade}</span>
                    </td>
                    <td className="max-w-md truncate px-4 py-3 font-mono text-xs text-slate-500" title={JSON.stringify(i.dados)}>
                      {i.dados ? JSON.stringify(i.dados) : i.ip ?? ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
          <span>{total} registro(s)</span>
          <div className="flex items-center gap-2">
            <Botao variante="secundario" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>Anterior</Botao>
            <span>{pagina} / {paginas}</span>
            <Botao variante="secundario" disabled={pagina >= paginas} onClick={() => setPagina(pagina + 1)}>Próxima</Botao>
          </div>
        </div>
      </Cartao>
    </>
  );
}
