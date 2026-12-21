import { CalendarDays, CheckSquare, ChevronLeft, ChevronRight, Pause, Play, Plus, Wrench, Zap } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { SeloStatusChamado } from '../componentes/chamados';
import { Alerta, Botao, Cabecalho, Campo, Cartao, Entrada, Modal, Selecao, Vazio } from '../componentes/ui';
import { dataBr, hojeIso } from '../formatos';
import { useSessao } from '../sessao';
import { Categoria, Cliente, codigoAtivo, CRITICIDADES, Criticidade, MembroEquipe, StatusChamado } from '../tipos';

type Frequencia = 'DIAS' | 'SEMANAS' | 'MESES' | 'ANOS';
const UNIDADES: Record<Frequencia, [string, string]> = {
  DIAS: ['dia', 'dias'],
  SEMANAS: ['semana', 'semanas'],
  MESES: ['mês', 'meses'],
  ANOS: ['ano', 'anos'],
};
const cada = (f: Frequencia, n: number) => (n === 1 ? `Todo ${UNIDADES[f][0]}`.replace('Todo semana', 'Toda semana') : `A cada ${n} ${UNIDADES[f][1]}`);

interface AtivoRef {
  id: string;
  codigo: number;
  tipo: string;
  marca?: string | null;
  modelo: string | null;
}
interface Plano {
  id: string;
  titulo: string;
  instrucoes: string | null;
  checklist: string[];
  frequencia: Frequencia;
  intervalo: number;
  proximaEm: string;
  antecedenciaDias: number;
  ativoId: string | null;
  tipoAtivo: string | null;
  clienteId: string | null;
  categoriaId: string | null;
  criticidade: Criticidade;
  tecnicoId: string | null;
  ativo: boolean;
  equipamento: AtivoRef | null;
  cliente: { id: string; nome: string } | null;
  tecnico: { id: string; nome: string } | null;
  equipamentos?: number;
  abertos?: number;
  atrasados?: number;
  concluidos?: number;
}
interface PlanoDetalhe extends Plano {
  categoria: { id: string; nome: string } | null;
  alvos: AtivoRef[];
  proximas: string[];
  historico: {
    id: string;
    numero: number;
    titulo: string;
    status: StatusChamado;
    criadoEm: string;
    resolvidoEm: string | null;
    prazoSolucao: string;
    checklist: { feito: boolean }[] | null;
    ativoCodigo: number | null;
    tecnico: string | null;
  }[];
}

function alvoDe(p: Pick<Plano, 'equipamento' | 'tipoAtivo' | 'equipamentos'>) {
  if (p.equipamento) return `${p.equipamento.tipo} ${codigoAtivo(p.equipamento.codigo)}${p.equipamento.modelo ? ` · ${p.equipamento.modelo}` : ''}`;
  if (p.tipoAtivo) return `Todos: ${p.tipoAtivo}${p.equipamentos !== undefined ? ` (${p.equipamentos})` : ''}`;
  return 'Tarefa geral (sem equipamento)';
}

function usePodeGerir() {
  const { usuario } = useSessao();
  return usuario?.perfil === 'ADMIN' || usuario?.perfil === 'GESTOR_TI';
}

// ---------------------------------------------------------------------
// Lista + agenda
// ---------------------------------------------------------------------

export function Preventivas() {
  const gerir = usePodeGerir();
  const [aba, setAba] = useState<'planos' | 'agenda'>('planos');
  const [planos, setPlanos] = useState<Plano[] | null>(null);
  const [novo, setNovo] = useState(false);
  const navegar = useNavigate();

  const carregar = useCallback(() => {
    api<Plano[]>('/preventivas').then(setPlanos).catch(() => {});
  }, []);
  useEffect(carregar, [carregar]);

  return (
    <div className="mx-auto max-w-5xl">
      <Cabecalho
        titulo="Manutenção preventiva"
        descricao="Planos que abrem chamados sozinhos na data, com checklist"
        acoes={gerir && <Botao onClick={() => setNovo(true)}><Plus size={16} /> Novo plano</Botao>}
      />
      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {(['planos', 'agenda'] as const).map((a) => (
          <button
            key={a}
            onClick={() => setAba(a)}
            className={`-mb-px flex items-center gap-1.5 border-b-2 px-4 py-2 text-sm ${aba === a ? 'border-primaria font-medium text-primaria' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          >
            {a === 'planos' ? <Wrench size={15} /> : <CalendarDays size={15} />} {a === 'planos' ? 'Planos' : 'Agenda'}
          </button>
        ))}
      </div>
      {aba === 'planos' ? (
        <Cartao>
          {!planos ? null : !planos.length ? (
            <Vazio>Nenhum plano ainda. Exemplos: limpar impressoras a cada 3 meses, testar o backup todo mês, trocar baterias de nobreak a cada 2 anos.</Vazio>
          ) : (
            <ul className="divide-y divide-slate-100">
              {planos.map((p) => {
                const vencido = p.ativo && p.proximaEm < hojeIso();
                return (
                  <li key={p.id}>
                    <Link to={`/preventivas/${p.id}`} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4 hover:bg-slate-50 ${p.ativo ? '' : 'opacity-60'}`}>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-slate-900">
                          {p.titulo}
                          {!p.ativo && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-normal text-slate-500">Pausado</span>}
                        </p>
                        <p className="text-sm text-slate-500">
                          {cada(p.frequencia, p.intervalo)} · {alvoDe(p)}
                          {p.cliente && ` · ${p.cliente.nome}`}
                          {p.tecnico && ` · ${p.tecnico.nome}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 text-sm">
                        {!!p.atrasados && <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">{p.atrasados} atrasada(s)</span>}
                        {!!p.abertos && <span className="rounded bg-blue-100 px-2 py-0.5 text-xs text-blue-700">{p.abertos} em aberto</span>}
                        <span className={`text-right ${vencido ? 'text-amber-700' : 'text-slate-600'}`}>
                          <span className="block text-xs text-slate-500">Próxima</span>
                          {dataBr(p.proximaEm)}
                        </span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Cartao>
      ) : (
        <Agenda />
      )}
      <FormPlano aberto={novo} aoFechar={() => setNovo(false)} aoSalvar={(p) => navegar(`/preventivas/${p.id}`)} />
    </div>
  );
}

function Agenda() {
  const [mes, setMes] = useState(hojeIso().slice(0, 7));
  const [dados, setDados] = useState<{
    previstas: { planoId: string; titulo: string; data: string; alvo: string | null }[];
    geradas: { id: string; numero: number; titulo: string; status: StatusChamado; planoId: string; data: string; atrasado: boolean }[];
  } | null>(null);
  const [a, m] = mes.split('-').map(Number);
  const primeiro = new Date(a, m - 1, 1);
  const ultimoDia = new Date(a, m, 0).getDate();
  const de = `${mes}-01`;
  const ate = `${mes}-${String(ultimoDia).padStart(2, '0')}`;

  useEffect(() => {
    api<typeof dados>(`/preventivas/agenda?de=${de}&ate=${ate}`).then(setDados).catch(() => {});
  }, [de, ate]);

  function mudar(n: number) {
    const d = new Date(a, m - 1 + n, 1);
    setMes(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }

  const vazios = primeiro.getDay(); // domingo = 0
  const hoje = hojeIso();
  return (
    <Cartao className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <button onClick={() => mudar(-1)} className="rounded-lg p-2 hover:bg-slate-100" aria-label="Mês anterior"><ChevronLeft size={18} /></button>
        <p className="font-semibold capitalize text-slate-900">{primeiro.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</p>
        <button onClick={() => mudar(1)} className="rounded-lg p-2 hover:bg-slate-100" aria-label="Próximo mês"><ChevronRight size={18} /></button>
      </div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 text-xs">
        {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => (
          <div key={d} className="bg-slate-50 py-1.5 text-center font-medium text-slate-500">{d}</div>
        ))}
        {Array.from({ length: vazios }, (_, i) => <div key={`v${i}`} className="min-h-24 bg-slate-50" />)}
        {Array.from({ length: ultimoDia }, (_, i) => {
          const data = `${mes}-${String(i + 1).padStart(2, '0')}`;
          const previstas = dados?.previstas.filter((p) => p.data === data) ?? [];
          const geradas = dados?.geradas.filter((g) => g.data === data) ?? [];
          return (
            <div key={data} className={`min-h-24 bg-white p-1.5 ${data === hoje ? 'ring-2 ring-inset ring-primaria' : ''}`}>
              <p className={`mb-1 text-right ${data === hoje ? 'font-semibold text-primaria' : 'text-slate-500'}`}>{i + 1}</p>
              <div className="space-y-1">
                {geradas.map((g) => (
                  <Link
                    key={g.id}
                    to={`/chamados/${g.id}`}
                    title={`#${g.numero} ${g.titulo}`}
                    className={`block truncate rounded px-1 py-0.5 ${g.atrasado ? 'bg-red-100 text-red-800' : ['RESOLVIDO', 'FECHADO'].includes(g.status) ? 'bg-emerald-50 text-emerald-800' : 'bg-blue-50 text-blue-800'}`}
                  >
                    #{g.numero} {g.titulo.replace(/^Preventiva: /, '')}
                  </Link>
                ))}
                {previstas.map((p) => (
                  <Link key={p.planoId + p.data} to={`/preventivas/${p.planoId}`} title={p.alvo ?? p.titulo} className="block truncate rounded border border-dashed border-slate-300 px-1 py-0.5 text-slate-600">
                    {p.titulo}
                  </Link>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-dashed border-slate-400" /> Programada</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-blue-100" /> Chamado aberto</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-emerald-100" /> Concluída</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-red-100" /> Atrasada</span>
      </div>
    </Cartao>
  );
}

// ---------------------------------------------------------------------
// Detalhe
// ---------------------------------------------------------------------

export function Preventiva() {
  const { id } = useParams();
  const gerir = usePodeGerir();
  const [p, setP] = useState<PlanoDetalhe | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [editando, setEditando] = useState(false);

  const carregar = useCallback(() => {
    api<PlanoDetalhe>(`/preventivas/${id}`).then(setP).catch((e) => setErro(e.message));
  }, [id]);
  useEffect(carregar, [carregar]);

  async function gerar() {
    setAviso('');
    const r = await api<{ abertos: number; motivo?: string }>(`/preventivas/${id}/gerar`, { metodo: 'POST' });
    setAviso(r.abertos ? `${r.abertos} chamado(s) aberto(s).` : (r.motivo ?? 'Nada a abrir.'));
    carregar();
  }
  async function pausar() {
    await api(`/preventivas/${id}`, { metodo: 'PATCH', corpo: { ativo: !p!.ativo } });
    carregar();
  }

  if (erro) return <Alerta>{erro}</Alerta>;
  if (!p) return null;
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Link to="/preventivas" className="text-sm text-slate-500 hover:text-slate-700">← Preventivas</Link>
      <Cartao className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              {p.titulo}
              {!p.ativo && <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 align-middle text-xs font-normal text-slate-500">Pausado</span>}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {cada(p.frequencia, p.intervalo)} · próxima em <span className="font-medium text-slate-700">{dataBr(p.proximaEm)}</span>
              {p.antecedenciaDias > 0 && ` (abre ${p.antecedenciaDias} dia(s) antes)`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {p.ativo && <Botao variante="secundario" onClick={gerar}><Zap size={16} /> Gerar agora</Botao>}
            {gerir && <Botao variante="secundario" onClick={pausar}>{p.ativo ? <><Pause size={16} /> Pausar</> : <><Play size={16} /> Retomar</>}</Botao>}
            {gerir && <Botao onClick={() => setEditando(true)}>Editar</Botao>}
          </div>
        </div>
        {aviso && <p className="mt-3 text-sm text-emerald-700">{aviso}</p>}
        <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-xs uppercase tracking-wide text-slate-500">Alvo</dt><dd className="text-slate-800">{alvoDe({ ...p, equipamentos: p.alvos.length })}</dd></div>
          <div><dt className="text-xs uppercase tracking-wide text-slate-500">Responsável</dt><dd className="text-slate-800">{p.tecnico?.nome ?? 'Fila da TI'}</dd></div>
          <div><dt className="text-xs uppercase tracking-wide text-slate-500">Criticidade</dt><dd className="text-slate-800">{CRITICIDADES[p.criticidade].nome}</dd></div>
          <div><dt className="text-xs uppercase tracking-wide text-slate-500">Categoria</dt><dd className="text-slate-800">{p.categoria?.nome ?? '—'}{p.cliente && ` · ${p.cliente.nome}`}</dd></div>
        </dl>
        {p.instrucoes && <p className="mt-5 whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-sm text-slate-700">{p.instrucoes}</p>}
        {p.checklist.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Checklist</p>
            <ul className="space-y-1 text-sm text-slate-700">
              {p.checklist.map((c, i) => <li key={i} className="flex items-center gap-2"><CheckSquare size={15} className="text-slate-300" /> {c}</li>)}
            </ul>
          </div>
        )}
        <p className="mt-5 text-xs text-slate-500">Próximas datas: {p.proximas.map(dataBr).join(' · ')}</p>
      </Cartao>

      {p.alvos.length > 1 && (
        <Cartao className="p-5">
          <h2 className="mb-2 font-semibold text-slate-900">Equipamentos cobertos ({p.alvos.length})</h2>
          <div className="flex flex-wrap gap-2">
            {p.alvos.map((a) => (
              <Link key={a.id} to={`/patrimonio/${a.id}`} className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-700 hover:bg-slate-200">
                {codigoAtivo(a.codigo)} {a.modelo ?? a.tipo}
              </Link>
            ))}
          </div>
        </Cartao>
      )}

      <Cartao>
        <h2 className="border-b border-slate-100 px-5 py-4 font-semibold text-slate-900">Histórico</h2>
        {!p.historico.length ? (
          <Vazio>Nenhum chamado gerado ainda.</Vazio>
        ) : (
          <ul className="divide-y divide-slate-100">
            {p.historico.map((h) => {
              const feitos = h.checklist?.filter((c) => c.feito).length ?? 0;
              const atrasado = ['ABERTO', 'EM_ATENDIMENTO', 'AGUARDANDO_SOLICITANTE'].includes(h.status) && h.prazoSolucao < new Date().toISOString();
              return (
                <li key={h.id}>
                  <Link to={`/chamados/${h.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                    <span className="min-w-0 flex-1">
                      <span className="text-slate-500">#{h.numero}</span> {h.titulo.replace(/^Preventiva: [^—]*— ?/, '') || h.titulo}
                      <span className="block text-xs text-slate-500">
                        {new Date(h.criadoEm).toLocaleDateString('pt-BR')}
                        {h.tecnico && ` · ${h.tecnico}`}
                        {h.checklist?.length ? ` · checklist ${feitos}/${h.checklist.length}` : ''}
                      </span>
                    </span>
                    {atrasado && <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">Atrasada</span>}
                    <SeloStatusChamado valor={h.status} />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Cartao>
      {editando && <FormPlano aberto plano={p} aoFechar={() => setEditando(false)} aoSalvar={() => { setEditando(false); carregar(); }} />}
    </div>
  );
}

// ---------------------------------------------------------------------
// Formulário
// ---------------------------------------------------------------------

function FormPlano({ aberto, plano, aoFechar, aoSalvar }: { aberto: boolean; plano?: PlanoDetalhe; aoFechar: () => void; aoSalvar: (p: { id: string }) => void }) {
  const { config } = useSessao();
  const msp = config?.modo === 'MSP';
  const [f, setF] = useState(() => ({
    titulo: plano?.titulo ?? '',
    instrucoes: plano?.instrucoes ?? '',
    checklist: (plano?.checklist ?? []).join('\n'),
    frequencia: (plano?.frequencia ?? 'MESES') as Frequencia,
    intervalo: String(plano?.intervalo ?? 3),
    proximaEm: plano?.proximaEm ?? hojeIso(),
    antecedenciaDias: String(plano?.antecedenciaDias ?? 0),
    alvo: plano?.ativoId ? 'ativo' : plano?.tipoAtivo ? 'tipo' : 'geral',
    ativoId: plano?.ativoId ?? '',
    tipoAtivo: plano?.tipoAtivo ?? '',
    clienteId: plano?.clienteId ?? '',
    categoriaId: plano?.categoriaId ?? '',
    criticidade: (plano?.criticidade ?? 'BAIXA') as Criticidade,
    tecnicoId: plano?.tecnicoId ?? '',
  }));
  const [opcoes, setOpcoes] = useState<{ tipos: string[]; categorias: Categoria[]; equipe: MembroEquipe[]; clientes: Cliente[] }>({ tipos: [], categorias: [], equipe: [], clientes: [] });
  const [buscaAtivo, setBuscaAtivo] = useState('');
  const [ativosAchados, setAtivosAchados] = useState<AtivoRef[]>(plano?.equipamento ? [plano.equipamento] : []);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!aberto) return;
    Promise.all([
      api<string[]>('/preventivas/tipos'),
      api<Categoria[]>('/categorias'),
      api<MembroEquipe[]>('/usuarios/disponibilidade'),
      msp ? api<Cliente[]>('/clientes') : Promise.resolve([]),
    ])
      .then(([tipos, categorias, equipe, clientes]) => setOpcoes({ tipos, categorias, equipe, clientes }))
      .catch(() => {});
  }, [aberto, msp]);

  useEffect(() => {
    if (f.alvo !== 'ativo' || !aberto) return;
    const t = setTimeout(() => {
      api<{ itens: AtivoRef[] }>(`/ativos?${new URLSearchParams({ busca: buscaAtivo })}`).then((r) => setAtivosAchados(r.itens)).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [buscaAtivo, f.alvo, aberto]);

  const mudar = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const descricao = useMemo(() => cada(f.frequencia, Number(f.intervalo) || 1), [f.frequencia, f.intervalo]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    const corpo = {
      titulo: f.titulo,
      instrucoes: f.instrucoes || undefined,
      checklist: f.checklist.split('\n').map((l) => l.trim()).filter(Boolean),
      frequencia: f.frequencia,
      intervalo: Number(f.intervalo),
      proximaEm: f.proximaEm,
      antecedenciaDias: Number(f.antecedenciaDias) || 0,
      ativoId: f.alvo === 'ativo' ? f.ativoId || null : null,
      tipoAtivo: f.alvo === 'tipo' ? f.tipoAtivo || null : null,
      clienteId: f.clienteId || null,
      categoriaId: f.categoriaId || null,
      criticidade: f.criticidade,
      tecnicoId: f.tecnicoId || null,
    };
    try {
      const r = plano
        ? await api<{ id: string }>(`/preventivas/${plano.id}`, { metodo: 'PATCH', corpo })
        : await api<{ id: string }>('/preventivas', { metodo: 'POST', corpo });
      aoFechar();
      aoSalvar(r);
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  return (
    <Modal titulo={plano ? 'Editar plano' : 'Novo plano de preventiva'} aberto={aberto} aoFechar={aoFechar}>
      <form onSubmit={salvar} className="space-y-4">
        <Campo rotulo="O que fazer">
          <Entrada required minLength={3} maxLength={120} value={f.titulo} onChange={mudar('titulo')} placeholder="Ex.: Limpeza das impressoras" />
        </Campo>
        <div className="grid grid-cols-3 gap-3">
          <Campo rotulo="A cada">
            <Entrada type="number" required min={1} max={1000} value={f.intervalo} onChange={mudar('intervalo')} />
          </Campo>
          <Campo rotulo=" ">
            <Selecao value={f.frequencia} onChange={mudar('frequencia')}>
              {(Object.keys(UNIDADES) as Frequencia[]).map((u) => <option key={u} value={u}>{UNIDADES[u][1]}</option>)}
            </Selecao>
          </Campo>
          <Campo rotulo="Próxima data">
            <Entrada type="date" required value={f.proximaEm} onChange={mudar('proximaEm')} />
          </Campo>
        </div>
        <p className="-mt-2 text-xs text-slate-500">{descricao}. Abre o chamado na data{Number(f.antecedenciaDias) ? ` (${f.antecedenciaDias} dia(s) antes)` : ''}.</p>
        <Campo rotulo="Em que">
          <Selecao value={f.alvo} onChange={mudar('alvo')}>
            <option value="tipo">Todos os equipamentos de um tipo (um chamado para cada)</option>
            <option value="ativo">Um equipamento específico</option>
            <option value="geral">Tarefa geral, sem equipamento (ex.: testar backup)</option>
          </Selecao>
        </Campo>
        {f.alvo === 'tipo' && (
          <Campo rotulo="Tipo de equipamento">
            <Selecao required value={f.tipoAtivo} onChange={mudar('tipoAtivo')}>
              <option value="">Escolha…</option>
              {opcoes.tipos.map((t) => <option key={t} value={t}>{t}</option>)}
            </Selecao>
          </Campo>
        )}
        {f.alvo === 'ativo' && (
          <Campo rotulo="Equipamento">
            <Entrada placeholder="Buscar por código, tipo, modelo…" value={buscaAtivo} onChange={(e) => setBuscaAtivo(e.target.value)} />
            <Selecao required value={f.ativoId} onChange={mudar('ativoId')} className="mt-2">
              <option value="">Escolha…</option>
              {ativosAchados.map((a) => <option key={a.id} value={a.id}>{codigoAtivo(a.codigo)} · {a.tipo} {[a.marca, a.modelo].filter(Boolean).join(' ')}</option>)}
            </Selecao>
          </Campo>
        )}
        {msp && f.alvo !== 'ativo' && (
          <Campo rotulo="Cliente" dica={f.alvo === 'tipo' ? 'Vazio = equipamentos desse tipo de todos os clientes' : 'Obrigatório para tarefa geral no MSP'}>
            <Selecao value={f.clienteId} onChange={mudar('clienteId')} required={f.alvo === 'geral'}>
              <option value="">{f.alvo === 'tipo' ? 'Todos os clientes' : 'Escolha…'}</option>
              {opcoes.clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Selecao>
          </Campo>
        )}
        <Campo rotulo="Checklist" dica="Um item por linha. O técnico marca cada um no chamado.">
          <textarea rows={4} value={f.checklist} onChange={mudar('checklist')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-primaria" placeholder={'Limpar rolos\nAspirar interior\nImprimir página de teste'} />
        </Campo>
        <Campo rotulo="Instruções (opcional)">
          <textarea rows={2} value={f.instrucoes} onChange={mudar('instrucoes')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-primaria" />
        </Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Responsável">
            <Selecao value={f.tecnicoId} onChange={mudar('tecnicoId')}>
              <option value="">Fila da TI (ninguém)</option>
              {opcoes.equipe.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </Selecao>
          </Campo>
          <Campo rotulo="Abrir com antecedência (dias)">
            <Entrada type="number" min={0} max={90} value={f.antecedenciaDias} onChange={mudar('antecedenciaDias')} />
          </Campo>
          <Campo rotulo="Criticidade">
            <Selecao value={f.criticidade} onChange={mudar('criticidade')}>
              {(Object.keys(CRITICIDADES) as Criticidade[]).map((c) => <option key={c} value={c}>{CRITICIDADES[c].nome}</option>)}
            </Selecao>
          </Campo>
          <Campo rotulo="Categoria">
            <Selecao value={f.categoriaId} onChange={mudar('categoriaId')}>
              <option value="">—</option>
              {opcoes.categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Selecao>
          </Campo>
        </div>
        <Alerta>{erro}</Alerta>
        <div className="flex justify-end gap-2">
          <Botao type="button" variante="secundario" onClick={aoFechar}>Cancelar</Botao>
          <Botao type="submit">Salvar</Botao>
        </div>
      </form>
    </Modal>
  );
}
