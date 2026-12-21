import { FileUp, Plus, QrCode, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { Botao, Cabecalho, Cartao, Entrada, Selecao, Vazio } from '../componentes/ui';
import { useSessao } from '../sessao';
import { AtivoResumo, codigoAtivo, dataBr, EQUIPE_TI, STATUS_ATIVO, StatusAtivo } from '../tipos';

export function SeloAtivo({ status }: { status: StatusAtivo }) {
  const s = STATUS_ATIVO[status];
  return <span className={`inline-flex whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${s.classe}`}>{s.nome}</span>;
}

/** Garantia em vermelho se vencida, âmbar se vence em 30 dias. */
export function Garantia({ data }: { data: string | null }) {
  if (!data) return <span className="text-slate-500">—</span>;
  const dias = Math.ceil((new Date(`${data}T23:59:59`).getTime() - Date.now()) / 864e5);
  const cor = dias < 0 ? 'text-red-600' : dias <= 30 ? 'text-amber-700 font-medium' : 'text-slate-600';
  return <span className={`whitespace-nowrap text-sm ${cor}`} title={dias < 0 ? 'Vencida' : `Vence em ${dias} dia(s)`}>{dataBr(data)}</span>;
}

export default function Patrimonio() {
  const { usuario, config } = useSessao();
  const ti = !!usuario && EQUIPE_TI.includes(usuario.perfil);
  const navegar = useNavigate();
  const [params, setParams] = useSearchParams();
  const [busca, setBusca] = useState('');
  const [tipos, setTipos] = useState<string[]>([]);
  const [dados, setDados] = useState<{ itens: AtivoResumo[]; total: number } | null>(null);
  const tipo = params.get('tipo') ?? '';
  const status = params.get('status') ?? '';
  const garantia = params.get('garantia') ?? '';

  useEffect(() => {
    api<string[]>('/ativos/tipos').then(setTipos);
  }, []);

  useEffect(() => {
    const p = new URLSearchParams();
    if (busca) p.set('busca', busca);
    if (tipo) p.set('tipo', tipo);
    if (status) p.set('status', status);
    if (garantia) p.set('garantia', garantia);
    const t = setTimeout(() => api<{ itens: AtivoResumo[]; total: number }>(`/ativos?${p}`).then(setDados), 200);
    return () => clearTimeout(t);
  }, [busca, tipo, status, garantia]);

  const filtro = (chave: string, valor: string) => {
    const p = new URLSearchParams(params);
    if (valor) p.set(chave, valor);
    else p.delete(chave);
    setParams(p);
  };

  return (
    <>
      <Cabecalho
        titulo={ti || usuario?.perfil === 'GESTOR' ? 'Patrimônio' : 'Meus equipamentos'}
        descricao={ti ? 'Equipamentos de TI, responsáveis e vida útil' : 'Equipamentos sob responsabilidade sua ou da sua equipe'}
        acoes={
          ti && (
            <div className="flex flex-wrap gap-2">
              <Link to="/patrimonio/etiquetas"><Botao variante="secundario"><QrCode size={16} /> Etiquetas QR</Botao></Link>
              <Link to="/patrimonio/importar"><Botao variante="secundario"><FileUp size={16} /> Importar planilha</Botao></Link>
              <Link to="/patrimonio/novo"><Botao><Plus size={16} /> Novo equipamento</Botao></Link>
            </div>
          )
        }
      />

      <Cartao>
        <div className="flex flex-wrap gap-3 border-b border-slate-200 p-4">
          <div className="relative min-w-60 flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <Entrada placeholder="Código (AT-12), patrimônio, série, modelo, hostname…" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-9" />
          </div>
          <div className="w-full sm:w-44">
            <Selecao value={tipo} onChange={(e) => filtro('tipo', e.target.value)} aria-label="Tipo">
              <option value="">Todos os tipos</option>
              {tipos.map((t) => <option key={t}>{t}</option>)}
            </Selecao>
          </div>
          <div className="w-full sm:w-44">
            <Selecao value={status} onChange={(e) => filtro('status', e.target.value)} aria-label="Situação">
              <option value="">Ativos (sem descartados)</option>
              {Object.entries(STATUS_ATIVO).map(([v, s]) => <option key={v} value={v}>{s.nome}</option>)}
            </Selecao>
          </div>
          {ti && (
            <div className="w-full sm:w-48">
              <Selecao value={garantia} onChange={(e) => filtro('garantia', e.target.value)} aria-label="Garantia">
                <option value="">Qualquer garantia</option>
                <option value="vencendo">Vence em 30 dias</option>
                <option value="vencida">Garantia vencida</option>
              </Selecao>
            </div>
          )}
        </div>

        {!dados ? (
          <Vazio>Carregando…</Vazio>
        ) : dados.itens.length === 0 ? (
          <Vazio>{ti ? 'Nenhum equipamento encontrado. Cadastre um ou importe a sua planilha.' : 'Nenhum equipamento sob sua responsabilidade.'}</Vazio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Equipamento</th>
                  <th className="px-4 py-3 font-medium">Responsável / local</th>
                  <th className="px-4 py-3 font-medium">Situação</th>
                  <th className="px-4 py-3 font-medium">Garantia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dados.itens.map((a) => (
                  <tr key={a.id} onClick={() => navegar(`/patrimonio/${a.id}`)} className="cursor-pointer hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        <span className="font-mono text-xs text-slate-500">{codigoAtivo(a.codigo)}</span> {a.tipo} {a.marca} {a.modelo}
                      </p>
                      <p className="text-xs text-slate-500">
                        {[a.patrimonio && `Patrimônio ${a.patrimonio}`, a.numeroSerie && `S/N ${a.numeroSerie}`, a.hostname, config?.modo === 'MSP' && ti ? a.cliente.nome : null]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-slate-800">{a.responsavel?.nome ?? <span className="text-slate-500">Sem responsável</span>}</p>
                      <p className="text-xs text-slate-500">{[a.setor?.unidade.nome, a.setor?.nome, a.sala?.nome].filter(Boolean).join(' · ')}</p>
                    </td>
                    <td className="px-4 py-3"><SeloAtivo status={a.status} /></td>
                    <td className="px-4 py-3"><Garantia data={a.garantiaAte} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {dados.total > dados.itens.length && (
              <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">Mostrando {dados.itens.length} de {dados.total}. Use a busca ou os filtros.</p>
            )}
          </div>
        )}
      </Cartao>
    </>
  );
}
