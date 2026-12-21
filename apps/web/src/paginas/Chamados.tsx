import { Plus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { PrazoSla, relativo, SeloCriticidade, SeloStatusChamado } from '../componentes/chamados';
import { Botao, Cabecalho, Cartao, Entrada, Selecao, Vazio } from '../componentes/ui';
import { useSessao } from '../sessao';
import { ChamadoResumo, CRITICIDADES, EQUIPE_TI } from '../tipos';

const FILAS_TI = [
  { valor: 'abertos', rotulo: 'Em aberto' },
  { valor: 'meus', rotulo: 'Comigo' },
  { valor: 'sem_tecnico', rotulo: 'Sem técnico' },
  { valor: 'atrasados', rotulo: 'Atrasados' },
  { valor: 'concluidos', rotulo: 'Concluídos' },
  { valor: 'todos', rotulo: 'Todos' },
];

export default function Chamados() {
  const { usuario, config } = useSessao();
  const navegar = useNavigate();
  const ti = !!usuario && EQUIPE_TI.includes(usuario.perfil);
  const filas = ti
    ? FILAS_TI
    : [
        { valor: 'meus', rotulo: 'Meus chamados' },
        ...(usuario?.perfil === 'GESTOR' ? [{ valor: 'todos', rotulo: 'Da minha equipe' }] : []),
      ];

  const [params, setParams] = useSearchParams();
  const fila = params.get('fila') ?? filas[0].valor;
  const [busca, setBusca] = useState('');
  const [criticidade, setCriticidade] = useState('');
  const [dados, setDados] = useState<{ itens: ChamadoResumo[]; total: number } | null>(null);

  useEffect(() => {
    const p = new URLSearchParams({ fila });
    if (busca) p.set('busca', busca);
    if (criticidade) p.set('criticidade', criticidade);
    const t = setTimeout(() => api<{ itens: ChamadoResumo[]; total: number }>(`/chamados?${p}`).then(setDados), 200);
    return () => clearTimeout(t);
  }, [fila, busca, criticidade]);

  return (
    <>
      <Cabecalho
        titulo="Chamados"
        descricao={ti ? 'Fila de atendimento da equipe de TI' : 'Acompanhe suas solicitações para a TI'}
        acoes={
          <Link to="/chamados/novo">
            <Botao><Plus size={16} /> Abrir chamado</Botao>
          </Link>
        }
      />

      <div className="mb-4 flex flex-wrap gap-1 border-b border-slate-200">
        {filas.map((f) => (
          <button
            key={f.valor}
            onClick={() => setParams({ fila: f.valor })}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${
              fila === f.valor ? 'border-primaria font-medium text-primaria' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {f.rotulo}
          </button>
        ))}
      </div>

      <Cartao>
        <div className="flex flex-wrap gap-3 border-b border-slate-200 p-4">
          <div className="relative min-w-56 flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <Entrada placeholder="Buscar por título ou número (#12)" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-9" />
          </div>
          <div className="w-full sm:w-44">
            <Selecao value={criticidade} onChange={(e) => setCriticidade(e.target.value)} aria-label="Criticidade">
              <option value="">Toda criticidade</option>
              {Object.entries(CRITICIDADES).map(([v, c]) => <option key={v} value={v}>{c.nome}</option>)}
            </Selecao>
          </div>
        </div>

        {!dados ? (
          <Vazio>Carregando…</Vazio>
        ) : dados.itens.length === 0 ? (
          <Vazio>{fila === 'atrasados' ? 'Nenhum chamado atrasado. 🎉' : 'Nenhum chamado por aqui.'}</Vazio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Chamado</th>
                  <th className="px-4 py-3 font-medium">Criticidade</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  {ti && <th className="px-4 py-3 font-medium">Técnico</th>}
                  <th className="px-4 py-3 font-medium">Prazo</th>
                  <th className="px-4 py-3 font-medium">Atualizado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dados.itens.map((c) => (
                  <tr key={c.id} onClick={() => navegar(`/chamados/${c.id}`)} className="cursor-pointer hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        <span className="text-slate-500">#{c.numero}</span> {c.titulo}
                      </p>
                      <p className="text-xs text-slate-500">
                        {[
                          ti || usuario?.perfil === 'GESTOR' ? c.solicitante.nome : null,
                          config?.modo === 'MSP' && ti ? c.cliente.nome : null,
                          c.categoria?.nome,
                          [c.setor?.nome, c.sala?.nome].filter(Boolean).join(' · ') || null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </td>
                    <td className="px-4 py-3"><SeloCriticidade valor={c.criticidade} /></td>
                    <td className="px-4 py-3"><SeloStatusChamado valor={c.status} /></td>
                    {ti && <td className="px-4 py-3 text-slate-600">{c.tecnico?.nome ?? <span className="text-slate-500">—</span>}</td>}
                    <td className="px-4 py-3">
                      <PrazoSla criadoEm={c.criadoEm} prazo={c.prazoSolucao} status={c.status} resolvidoEm={c.resolvidoEm} compacto />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">{relativo(c.atualizadoEm)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {dados.total > dados.itens.length && (
              <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
                Mostrando {dados.itens.length} de {dados.total}. Use a busca para refinar.
              </p>
            )}
          </div>
        )}
      </Cartao>
    </>
  );
}
