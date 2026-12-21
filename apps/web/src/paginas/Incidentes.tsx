import { Link2, Plus, Siren, Unlink } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { dataHora, relativo, SeloCriticidade, SeloStatusChamado } from '../componentes/chamados';
import { Alerta, Botao, Cabecalho, Campo, Cartao, Entrada, Modal, Selecao, Vazio } from '../componentes/ui';
import { useSessao } from '../sessao';
import { useEvento } from '../tempoReal';
import { Cliente, Criticidade, EQUIPE_TI, STATUS_INCIDENTE, StatusChamado, StatusIncidente } from '../tipos';

interface IncidenteResumo {
  id: string;
  titulo: string;
  status: StatusIncidente;
  criticidade: Criticidade;
  cliente: string | null;
  criadoEm: string;
  atualizadoEm: string;
  resolvidoEm: string | null;
  chamados: number;
}

function SeloIncidente({ status }: { status: StatusIncidente }) {
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${STATUS_INCIDENTE[status].cor}`}>{STATUS_INCIDENTE[status].nome}</span>;
}

const CRITICIDADES: { valor: Criticidade; nome: string }[] = [
  { valor: 'CRITICA', nome: 'Crítica' },
  { valor: 'ALTA', nome: 'Alta' },
  { valor: 'MEDIA', nome: 'Média' },
  { valor: 'BAIXA', nome: 'Baixa' },
];

// ---------------------------------------------------------------------
// Lista
// ---------------------------------------------------------------------

export function Incidentes() {
  const { usuario, config } = useSessao();
  const navegar = useNavigate();
  const ti = !!usuario && EQUIPE_TI.includes(usuario.perfil);
  const [todos, setTodos] = useState(false);
  const [lista, setLista] = useState<IncidenteResumo[] | null>(null);
  const [novo, setNovo] = useState(false);

  const carregar = useCallback(() => {
    api<IncidenteResumo[]>(`/incidentes${todos ? '?todos=1' : ''}`).then(setLista).catch(() => {});
  }, [todos]);
  useEffect(carregar, [carregar]);
  useEvento('incidentes:alterados', carregar, true);

  return (
    <div className="mx-auto max-w-4xl">
      <Cabecalho
        titulo="Incidentes"
        descricao="Problemas que afetam muita gente ao mesmo tempo"
        acoes={
          ti && (
            <Botao onClick={() => setNovo(true)}>
              <Plus size={16} /> Novo incidente
            </Botao>
          )
        }
      />
      {ti && (
        <label className="mb-3 flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} /> Mostrar resolvidos antigos
        </label>
      )}
      <Cartao>
        {!lista ? null : !lista.length ? (
          <Vazio>Nenhum incidente. Tudo funcionando.</Vazio>
        ) : (
          <ul className="divide-y divide-slate-100">
            {lista.map((i) => (
              <li key={i.id}>
                <Link to={`/incidentes/${i.id}`} className="flex items-center gap-3 px-5 py-4 hover:bg-slate-50">
                  <Siren size={18} className={i.status === 'RESOLVIDO' ? 'text-slate-300' : 'text-red-500'} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{i.titulo}</p>
                    <p className="text-xs text-slate-500">
                      Aberto {relativo(i.criadoEm)}
                      {i.resolvidoEm && ` · resolvido ${relativo(i.resolvidoEm)}`}
                      {config?.modo === 'MSP' && ` · ${i.cliente ?? 'todos os clientes'}`}
                      {ti && ` · ${i.chamados} chamado(s)`}
                    </p>
                  </div>
                  <SeloCriticidade valor={i.criticidade} />
                  <SeloIncidente status={i.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
      <NovoIncidente aberto={novo} aoFechar={() => setNovo(false)} aoCriar={(id) => navegar(`/incidentes/${id}`)} />
    </div>
  );
}

function NovoIncidente({ aberto, aoFechar, aoCriar }: { aberto: boolean; aoFechar: () => void; aoCriar: (id: string) => void }) {
  const { config } = useSessao();
  const msp = config?.modo === 'MSP';
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [criticidade, setCriticidade] = useState<Criticidade>('ALTA');
  const [clienteId, setClienteId] = useState('');
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (aberto && msp) api<Cliente[]>('/clientes').then(setClientes).catch(() => {});
  }, [aberto, msp]);

  async function criar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    try {
      const i = await api<{ id: string }>('/incidentes', {
        metodo: 'POST',
        corpo: { titulo, descricao, criticidade, ...(clienteId && { clienteId }) },
      });
      aoFechar();
      aoCriar(i.id);
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  return (
    <Modal titulo="Novo incidente" aberto={aberto} aoFechar={aoFechar}>
      <form onSubmit={criar} className="space-y-4">
        <p className="text-sm text-slate-600">
          Aparece em aviso para todos os afetados, que podem clicar em “Isso me afeta” em vez de abrir um chamado do zero.
        </p>
        <Campo rotulo="O que está acontecendo">
          <Entrada required minLength={5} maxLength={160} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Internet fora no 3º andar" autoFocus />
        </Campo>
        <Campo rotulo="Detalhes">
          <textarea
            required
            minLength={5}
            rows={4}
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-primaria"
            placeholder="O que já se sabe, quem é afetado, o que a TI está fazendo"
          />
        </Campo>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Criticidade">
            <Selecao value={criticidade} onChange={(e) => setCriticidade(e.target.value as Criticidade)}>
              {CRITICIDADES.map((c) => <option key={c.valor} value={c.valor}>{c.nome}</option>)}
            </Selecao>
          </Campo>
          {msp && (
            <Campo rotulo="Afeta">
              <Selecao value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
                <option value="">Todos os clientes</option>
                {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </Selecao>
            </Campo>
          )}
        </div>
        <Alerta>{erro}</Alerta>
        <div className="flex justify-end gap-2">
          <Botao type="button" variante="secundario" onClick={aoFechar}>Cancelar</Botao>
          <Botao type="submit">Abrir incidente</Botao>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Detalhe
// ---------------------------------------------------------------------

interface Detalhe {
  id: string;
  titulo: string;
  descricao: string;
  status: StatusIncidente;
  criticidade: Criticidade;
  criadoEm: string;
  resolvidoEm: string | null;
  cliente: { nome: string } | null;
  abertoPor: { nome: string } | null;
  atualizacoes: { id: string; status: StatusIncidente; texto: string; criadoEm: string; autor: { nome: string } | null }[];
  totalAfetados: number;
  chamados: { id: string; numero: number; titulo: string; status: StatusChamado; criadoEm: string; solicitante: string | null }[];
  meuChamado: { id: string; numero: number; status: StatusChamado } | null;
}

export function Incidente() {
  const { id } = useParams();
  const { usuario } = useSessao();
  const navegar = useNavigate();
  const ti = !!usuario && EQUIPE_TI.includes(usuario.perfil);
  const [i, setI] = useState<Detalhe | null>(null);
  const [erro, setErro] = useState('');
  const [ligando, setLigando] = useState(false);

  const carregar = useCallback(() => {
    api<Detalhe>(`/incidentes/${id}`).then(setI).catch((e) => setErro(e.message));
  }, [id]);
  useEffect(carregar, [carregar]);
  useEvento<{ id: string }>('incidentes:alterados', (d) => (!d || d.id === id) && carregar(), true);

  async function meAfeta() {
    const r = await api<{ id: string }>(`/incidentes/${id}/me-afeta`, { metodo: 'POST' });
    navegar(`/chamados/${r.id}`);
  }
  async function desligar(chamadoId: string) {
    setI(await api<Detalhe>(`/incidentes/${id}/chamados/${chamadoId}`, { metodo: 'DELETE' }));
  }

  if (erro) return <Alerta>{erro}</Alerta>;
  if (!i) return null;
  const resolvido = i.status === 'RESOLVIDO';

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link to="/incidentes" className="text-sm text-slate-500 hover:text-slate-700">← Incidentes</Link>
      <Cartao className="p-6">
        <div className="flex flex-wrap items-center gap-2">
          <SeloIncidente status={i.status} />
          <SeloCriticidade valor={i.criticidade} />
          {i.cliente && <span className="text-xs text-slate-500">{i.cliente.nome}</span>}
        </div>
        <h1 className="mt-2 text-xl font-semibold text-slate-900">{i.titulo}</h1>
        <p className="mt-1 text-sm text-slate-500">
          Aberto por {i.abertoPor?.nome} · {dataHora(i.criadoEm)}
          {i.resolvidoEm && ` · Resolvido em ${dataHora(i.resolvidoEm)}`} · {i.totalAfetados} pessoa(s) com chamado
        </p>
        {!ti && (
          <div className="mt-5 rounded-lg bg-slate-50 p-4 text-sm">
            {i.meuChamado ? (
              <p className="text-slate-700">
                Você está acompanhando pelo{' '}
                <Link to={`/chamados/${i.meuChamado.id}`} className="font-medium text-primaria">chamado #{i.meuChamado.numero}</Link>. Vai receber as atualizações.
              </p>
            ) : resolvido ? (
              <p className="text-slate-700">Resolvido. Se ainda estiver com problema, abra um chamado.</p>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <p className="flex-1 text-slate-700">Também está com esse problema? A TI já está cuidando; você só precisa avisar que foi afetado.</p>
                <Botao onClick={meAfeta}>Isso me afeta</Botao>
              </div>
            )}
          </div>
        )}
      </Cartao>

      {ti && <NovaAtualizacao incidente={i} aoSalvar={setI} />}

      <Cartao className="p-6">
        <h2 className="mb-4 font-semibold text-slate-900">Atualizações</h2>
        <ol className="space-y-5 border-l-2 border-slate-100 pl-5">
          {i.atualizacoes.map((a) => (
            <li key={a.id} className="relative">
              <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-white bg-slate-300" />
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <SeloIncidente status={a.status} /> {a.autor?.nome} · {dataHora(a.criadoEm)}
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{a.texto}</p>
            </li>
          ))}
        </ol>
      </Cartao>

      {ti && (
        <Cartao>
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="font-semibold text-slate-900">Chamados ligados ({i.chamados.length})</h2>
            {!resolvido && (
              <Botao variante="secundario" onClick={() => setLigando(true)}>
                <Link2 size={16} /> Ligar chamados
              </Botao>
            )}
          </div>
          {!i.chamados.length ? (
            <Vazio>Nenhum chamado ligado.</Vazio>
          ) : (
            <ul className="divide-y divide-slate-100">
              {i.chamados.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                  <Link to={`/chamados/${c.id}`} className="min-w-0 flex-1 hover:underline">
                    <span className="text-slate-400">#{c.numero}</span> {c.titulo}
                    <span className="block text-xs text-slate-500">{c.solicitante} · {relativo(c.criadoEm)}</span>
                  </Link>
                  <SeloStatusChamado valor={c.status} />
                  <button onClick={() => desligar(c.id)} className="text-slate-400 hover:text-red-600" title="Desligar do incidente">
                    <Unlink size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      )}
      <LigarChamados aberto={ligando} incidenteId={i.id} jaLigados={i.chamados.map((c) => c.id)} aoFechar={() => setLigando(false)} aoLigar={setI} />
    </div>
  );
}

function NovaAtualizacao({ incidente, aoSalvar }: { incidente: Detalhe; aoSalvar: (d: Detalhe) => void }) {
  const [texto, setTexto] = useState('');
  const [status, setStatus] = useState<StatusIncidente>(incidente.status);
  const [resolverChamados, setResolverChamados] = useState(true);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const abertos = incidente.chamados.filter((c) => ['ABERTO', 'EM_ATENDIMENTO', 'AGUARDANDO_SOLICITANTE'].includes(c.status)).length;

  useEffect(() => setStatus(incidente.status), [incidente.status]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      aoSalvar(await api<Detalhe>(`/incidentes/${incidente.id}/atualizacoes`, { metodo: 'POST', corpo: { texto, status, resolverChamados } }));
      setTexto('');
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  const reabrindo = incidente.status === 'RESOLVIDO';
  return (
    <Cartao className="p-6">
      <form onSubmit={salvar} className="space-y-4">
        <h2 className="font-semibold text-slate-900">{reabrindo ? 'Reabrir incidente' : 'Nova atualização'}</h2>
        <textarea
          required
          minLength={3}
          rows={3}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-primaria"
          placeholder={status === 'RESOLVIDO' ? 'O que foi feito para resolver' : 'O que mudou? Previsão?'}
        />
        <div className="flex flex-wrap items-end gap-4">
          <Campo rotulo="Situação">
            <Selecao value={status} onChange={(e) => setStatus(e.target.value as StatusIncidente)}>
              {(Object.keys(STATUS_INCIDENTE) as StatusIncidente[])
                .filter((s) => !reabrindo || s !== 'RESOLVIDO')
                .map((s) => <option key={s} value={s}>{STATUS_INCIDENTE[s].nome}</option>)}
            </Selecao>
          </Campo>
          {status === 'RESOLVIDO' && abertos > 0 && (
            <label className="flex items-center gap-2 pb-2 text-sm text-slate-700">
              <input type="checkbox" checked={resolverChamados} onChange={(e) => setResolverChamados(e.target.checked)} />
              Resolver também os {abertos} chamado(s) em aberto, com este texto como solução
            </label>
          )}
          <Botao type="submit" disabled={enviando} className="ml-auto">
            {enviando ? 'Salvando…' : 'Publicar atualização'}
          </Botao>
        </div>
        <p className="text-xs text-slate-500">Quem tem chamado ligado recebe a atualização no sino e no histórico do chamado.</p>
        <Alerta>{erro}</Alerta>
      </form>
    </Cartao>
  );
}

interface ChamadoLista {
  id: string;
  numero: number;
  titulo: string;
  status: StatusChamado;
  solicitante?: { nome: string } | null;
}

function LigarChamados({
  aberto,
  incidenteId,
  jaLigados,
  aoFechar,
  aoLigar,
}: {
  aberto: boolean;
  incidenteId: string;
  jaLigados: string[];
  aoFechar: () => void;
  aoLigar: (d: Detalhe) => void;
}) {
  const [busca, setBusca] = useState('');
  const [lista, setLista] = useState<ChamadoLista[]>([]);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (!aberto) return;
    const t = setTimeout(() => {
      const q = new URLSearchParams({ fila: 'abertos', ...(busca && { busca }) });
      api<{ itens: ChamadoLista[] }>(`/chamados?${q}`).then((r) => setLista(r.itens)).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [aberto, busca]);
  useEffect(() => {
    if (!aberto) {
      setMarcados([]);
      setErro('');
    }
  }, [aberto]);

  async function ligar() {
    try {
      aoLigar(await api<Detalhe>(`/incidentes/${incidenteId}/chamados`, { metodo: 'POST', corpo: { chamadoIds: marcados } }));
      aoFechar();
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  const opcoes = lista.filter((c) => !jaLigados.includes(c.id));
  return (
    <Modal titulo="Ligar chamados ao incidente" aberto={aberto} aoFechar={aoFechar}>
      <Entrada placeholder="Buscar por número, título ou pessoa" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
      <div className="mt-3 max-h-72 divide-y divide-slate-100 overflow-y-auto">
        {opcoes.map((c) => (
          <label key={c.id} className="flex cursor-pointer items-center gap-3 px-1 py-2 text-sm hover:bg-slate-50">
            <input
              type="checkbox"
              checked={marcados.includes(c.id)}
              onChange={() => setMarcados((m) => (m.includes(c.id) ? m.filter((x) => x !== c.id) : [...m, c.id]))}
            />
            <span className="min-w-0 flex-1">
              <span className="text-slate-400">#{c.numero}</span> {c.titulo}
              {c.solicitante && <span className="block text-xs text-slate-500">{c.solicitante.nome}</span>}
            </span>
            <SeloStatusChamado valor={c.status} />
          </label>
        ))}
        {!opcoes.length && <p className="py-6 text-center text-sm text-slate-500">Nenhum chamado em aberto encontrado</p>}
      </div>
      <Alerta>{erro}</Alerta>
      <div className="mt-4 flex justify-end gap-2">
        <Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao>
        <Botao disabled={!marcados.length} onClick={ligar}>Ligar {marcados.length || ''}</Botao>
      </div>
    </Modal>
  );
}
