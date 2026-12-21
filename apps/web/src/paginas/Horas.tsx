import { ChevronLeft, ChevronRight, Download, Pencil, Plus, Printer, Trash2 } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { Alerta, Botao, Cabecalho, Campo, Cartao, Entrada, Modal, Selecao, Vazio } from '../componentes/ui';
import { baixarCsv, dataBr, hojeIso, horas, moeda } from '../formatos';
import { useSessao } from '../sessao';
import { Cliente, MembroEquipe } from '../tipos';

export interface Apontamento {
  id: string;
  data: string;
  minutos: number;
  descricao: string;
  faturavel: boolean;
  tecnicoId: string;
  tecnico: string;
  clienteId: string;
  cliente: string;
  chamadoId: string | null;
  chamadoNumero: number | null;
  chamadoTitulo: string | null;
}
interface Saldo {
  clienteId: string;
  cliente: string;
  contrato: { id: string; nome: string };
  contratadoMinutos: number;
  usadoMinutos: number;
  naoFaturavelMinutos: number;
  saldoMinutos: number;
  percentual: number | null;
  excedenteMinutos: number;
  valorMensal: number | null;
  valorExcedente: number | null;
}
interface Pacote {
  id: string;
  clienteId: string;
  cliente: string;
  nome: string;
  minutosMensais: number;
  valorMensal: string | null;
  valorHoraExcedente: string | null;
  inicio: string;
  fim: string | null;
  observacoes: string | null;
}

const nomeMes = (mes: string) => new Date(`${mes}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
function limites(mes: string) {
  const [a, m] = mes.split('-').map(Number);
  return { de: `${mes}-01`, ate: `${mes}-${String(new Date(a, m, 0).getDate()).padStart(2, '0')}` };
}
function somarMes(mes: string, n: number) {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(a, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function SeletorMes({ mes, aoMudar }: { mes: string; aoMudar: (m: string) => void }) {
  return (
    <div className="flex items-center gap-1">
      <button onClick={() => aoMudar(somarMes(mes, -1))} className="rounded-lg p-2 hover:bg-slate-100" aria-label="Mês anterior"><ChevronLeft size={18} /></button>
      <span className="min-w-36 text-center font-medium capitalize text-slate-800">{nomeMes(mes)}</span>
      <button onClick={() => aoMudar(somarMes(mes, 1))} disabled={mes >= hojeIso().slice(0, 7)} className="rounded-lg p-2 hover:bg-slate-100 disabled:opacity-30" aria-label="Próximo mês"><ChevronRight size={18} /></button>
    </div>
  );
}

function Barra({ pct }: { pct: number | null }) {
  const v = Math.min(100, pct ?? 0);
  const cor = (pct ?? 0) >= 100 ? 'bg-red-500' : (pct ?? 0) >= 80 ? 'bg-amber-500' : 'bg-emerald-500';
  return (
    <div className="h-2 w-full rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct ?? 0} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-2 rounded-full ${cor}`} style={{ width: `${v}%` }} />
    </div>
  );
}

export default function Horas() {
  const { usuario, config } = useSessao();
  const msp = config?.modo === 'MSP';
  const gestao = usuario?.perfil === 'ADMIN' || usuario?.perfil === 'GESTOR_TI';
  const [busca, setBusca] = useSearchParams();
  const aba = busca.get('aba') === 'pacotes' && msp && gestao ? 'pacotes' : 'registros';
  const mes = /^\d{4}-\d{2}$/.test(busca.get('mes') ?? '') ? busca.get('mes')! : hojeIso().slice(0, 7);
  const mudar = (k: string, v: string) => {
    const n = new URLSearchParams(busca);
    n.set(k, v);
    setBusca(n, { replace: true });
  };
  return (
    <div className="mx-auto max-w-6xl">
      <Cabecalho titulo="Horas trabalhadas" descricao={msp ? 'Tempo da equipe por cliente, pacotes mensais e relatório para cobrança' : 'Tempo que a equipe dedica aos chamados e tarefas'} />
      {msp && gestao && (
        <div className="mb-4 flex gap-1 border-b border-slate-200">
          {(['registros', 'pacotes'] as const).map((a) => (
            <button key={a} onClick={() => mudar('aba', a)} className={`-mb-px border-b-2 px-4 py-2 text-sm ${aba === a ? 'border-primaria font-medium text-primaria' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
              {a === 'registros' ? 'Registros' : 'Pacotes e saldo do mês'}
            </button>
          ))}
        </div>
      )}
      {aba === 'registros' ? <Registros mes={mes} aoMudarMes={(m) => mudar('mes', m)} /> : <Pacotes mes={mes} aoMudarMes={(m) => mudar('mes', m)} />}
    </div>
  );
}

function Registros({ mes, aoMudarMes }: { mes: string; aoMudarMes: (m: string) => void }) {
  const { usuario, config } = useSessao();
  const msp = config?.modo === 'MSP';
  const gestao = usuario?.perfil === 'ADMIN' || usuario?.perfil === 'GESTOR_TI';
  const [tecnico, setTecnico] = useState('');
  const [cliente, setCliente] = useState('');
  const [dados, setDados] = useState<{ itens: Apontamento[]; totalMinutos: number; faturavelMinutos: number } | null>(null);
  const [equipe, setEquipe] = useState<MembroEquipe[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [form, setForm] = useState<Apontamento | 'novo' | null>(null);

  const carregar = useCallback(() => {
    const q = new URLSearchParams(limites(mes));
    if (tecnico) q.set('tecnico', tecnico);
    if (cliente) q.set('cliente', cliente);
    api<NonNullable<typeof dados>>(`/apontamentos?${q}`).then(setDados).catch(() => {});
  }, [mes, tecnico, cliente]);
  useEffect(carregar, [carregar]);
  useEffect(() => {
    if (gestao) api<MembroEquipe[]>('/usuarios/disponibilidade').then(setEquipe).catch(() => {});
    if (msp) api<Cliente[]>('/clientes').then(setClientes).catch(() => {});
  }, [gestao, msp]);

  function exportar() {
    if (!dados) return;
    baixarCsv(`horas_${mes}.csv`, [
      { titulo: 'Data', valor: (a: Apontamento) => dataBr(a.data) },
      { titulo: 'Técnico', valor: (a: Apontamento) => a.tecnico },
      ...(msp ? [{ titulo: 'Cliente', valor: (a: Apontamento) => a.cliente }] : []),
      { titulo: 'Chamado', valor: (a: Apontamento) => (a.chamadoNumero ? `#${a.chamadoNumero}` : '') },
      { titulo: 'Descrição', valor: (a: Apontamento) => a.descricao },
      { titulo: 'Horas', valor: (a: Apontamento) => (a.minutos / 60).toFixed(2).replace('.', ',') },
      { titulo: 'Faturável', valor: (a: Apontamento) => (a.faturavel ? 'Sim' : 'Não') },
    ], dados.itens);
  }

  async function apagar(a: Apontamento) {
    if (!confirm('Apagar este registro de horas?')) return;
    await api(`/apontamentos/${a.id}`, { metodo: 'DELETE' });
    carregar();
  }

  return (
    <>
      <Cartao className="mb-4 flex flex-wrap items-center gap-3 p-3">
        <SeletorMes mes={mes} aoMudar={aoMudarMes} />
        {gestao && (
          <div><Selecao value={tecnico} onChange={(e) => setTecnico(e.target.value)} aria-label="Técnico">
            <option value="">Toda a equipe</option>
            {equipe.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
          </Selecao></div>
        )}
        {msp && (
          <div><Selecao value={cliente} onChange={(e) => setCliente(e.target.value)} aria-label="Cliente">
            <option value="">Todos os clientes</option>
            {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </Selecao></div>
        )}
        <div className="ml-auto flex gap-2">
          <Botao variante="secundario" onClick={exportar}><Download size={16} /> Exportar</Botao>
          <Botao onClick={() => setForm('novo')}><Plus size={16} /> Registrar horas</Botao>
        </div>
      </Cartao>
      {dados && (
        <Cartao>
          <div className="flex flex-wrap gap-6 border-b border-slate-100 px-5 py-3 text-sm">
            <span>Total: <span className="font-semibold">{horas(dados.totalMinutos)}</span></span>
            {msp && <span>Faturável: <span className="font-semibold">{horas(dados.faturavelMinutos)}</span></span>}
            {!gestao && <span className="text-slate-500">Mostrando só as suas horas</span>}
          </div>
          {!dados.itens.length ? (
            <Vazio>Nenhuma hora registrada em {nomeMes(mes)}.</Vazio>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-2 font-medium">Data</th>
                    {gestao && <th className="px-3 py-2 font-medium">Técnico</th>}
                    {msp && <th className="px-3 py-2 font-medium">Cliente</th>}
                    <th className="px-3 py-2 font-medium">O que foi feito</th>
                    <th className="px-3 py-2 text-right font-medium">Tempo</th>
                    <th className="px-5 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dados.itens.map((a) => {
                    const meu = a.tecnicoId === usuario?.id || gestao;
                    return (
                      <tr key={a.id} className="group">
                        <td className="whitespace-nowrap px-5 py-2 text-slate-600">{dataBr(a.data)}</td>
                        {gestao && <td className="px-3 py-2 text-slate-700">{a.tecnico}</td>}
                        {msp && <td className="px-3 py-2 text-slate-700">{a.cliente}</td>}
                        <td className="px-3 py-2 text-slate-800">
                          {a.chamadoId && <Link to={`/chamados/${a.chamadoId}`} className="mr-1 text-primaria underline decoration-primaria/40 underline-offset-2 hover:decoration-primaria">#{a.chamadoNumero}</Link>}
                          {a.descricao}
                          {!a.faturavel && msp && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">não faturável</span>}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums">{horas(a.minutos)}</td>
                        <td className="whitespace-nowrap px-5 py-2 text-right">
                          {meu && (
                            <span className="invisible flex justify-end gap-2 group-hover:visible">
                              <button onClick={() => setForm(a)} className="text-slate-500 hover:text-slate-700" title="Editar"><Pencil size={15} /></button>
                              <button onClick={() => apagar(a)} className="text-slate-500 hover:text-red-600" title="Apagar"><Trash2 size={15} /></button>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Cartao>
      )}
      {form && <FormHoras registro={form === 'novo' ? undefined : form} aoFechar={() => setForm(null)} aoSalvar={() => { setForm(null); carregar(); }} />}
    </>
  );
}

/** Registrar (ou corrigir) horas. Em chamado: o cliente vem do chamado. */
export function FormHoras({ registro, chamadoId, aoFechar, aoSalvar }: { registro?: Apontamento; chamadoId?: string; aoFechar: () => void; aoSalvar: () => void }) {
  const { usuario, config } = useSessao();
  const msp = config?.modo === 'MSP';
  const gestao = usuario?.perfil === 'ADMIN' || usuario?.perfil === 'GESTOR_TI';
  const [f, setF] = useState({
    data: registro?.data ?? hojeIso(),
    h: String(Math.floor((registro?.minutos ?? 30) / 60)),
    m: String((registro?.minutos ?? 30) % 60),
    descricao: registro?.descricao ?? '',
    faturavel: registro?.faturavel ?? true,
    clienteId: registro?.clienteId ?? '',
    tecnicoId: registro?.tecnicoId ?? '',
  });
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [equipe, setEquipe] = useState<MembroEquipe[]>([]);
  const [erro, setErro] = useState('');
  useEffect(() => {
    if (msp && !chamadoId && !registro) api<Cliente[]>('/clientes').then(setClientes).catch(() => {});
    if (gestao && !registro) api<MembroEquipe[]>('/usuarios/disponibilidade').then(setEquipe).catch(() => {});
  }, [msp, chamadoId, registro, gestao]);
  const minutos = (Number(f.h) || 0) * 60 + (Number(f.m) || 0);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    try {
      if (registro) {
        await api(`/apontamentos/${registro.id}`, { metodo: 'PATCH', corpo: { data: f.data, minutos, descricao: f.descricao, faturavel: f.faturavel } });
      } else {
        await api('/apontamentos', {
          metodo: 'POST',
          corpo: {
            data: f.data,
            minutos,
            descricao: f.descricao,
            faturavel: f.faturavel,
            ...(chamadoId && { chamadoId }),
            ...(!chamadoId && f.clienteId && { clienteId: f.clienteId }),
            ...(f.tecnicoId && { tecnicoId: f.tecnicoId }),
          },
        });
      }
      aoSalvar();
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  return (
    <Modal titulo={registro ? 'Corrigir registro' : 'Registrar horas'} aberto aoFechar={aoFechar}>
      <form onSubmit={salvar} className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <Campo rotulo="Dia"><Entrada type="date" required max={hojeIso()} value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></Campo>
          <Campo rotulo="Horas"><Entrada type="number" min={0} max={24} value={f.h} onChange={(e) => setF({ ...f, h: e.target.value })} /></Campo>
          <Campo rotulo="Minutos"><Entrada type="number" min={0} max={59} step={5} value={f.m} onChange={(e) => setF({ ...f, m: e.target.value })} /></Campo>
        </div>
        <Campo rotulo="O que foi feito">
          <textarea required minLength={3} maxLength={1000} rows={3} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-primaria" />
        </Campo>
        {msp && !chamadoId && !registro && (
          <Campo rotulo="Cliente">
            <Selecao required value={f.clienteId} onChange={(e) => setF({ ...f, clienteId: e.target.value })}>
              <option value="">Escolha…</option>
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Selecao>
          </Campo>
        )}
        {gestao && !registro && (
          <Campo rotulo="De quem">
            <Selecao value={f.tecnicoId} onChange={(e) => setF({ ...f, tecnicoId: e.target.value })}>
              <option value="">Minhas</option>
              {equipe.filter((t) => t.id !== usuario?.id).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </Selecao>
          </Campo>
        )}
        {msp && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={f.faturavel} onChange={(e) => setF({ ...f, faturavel: e.target.checked })} /> Conta no pacote / cobrança
          </label>
        )}
        <Alerta>{erro}</Alerta>
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-slate-500">{horas(minutos)}</span>
          <div className="flex gap-2">
            <Botao type="button" variante="secundario" onClick={aoFechar}>Cancelar</Botao>
            <Botao type="submit" disabled={minutos < 1}>Salvar</Botao>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function Pacotes({ mes, aoMudarMes }: { mes: string; aoMudarMes: (m: string) => void }) {
  const [saldo, setSaldo] = useState<Saldo[] | null>(null);
  const [pacotes, setPacotes] = useState<Pacote[]>([]);
  const [form, setForm] = useState<Pacote | 'novo' | null>(null);
  const carregar = useCallback(() => {
    api<Saldo[]>(`/horas/saldo?mes=${mes}`).then(setSaldo).catch(() => {});
    api<Pacote[]>('/horas/pacotes').then(setPacotes).catch(() => {});
  }, [mes]);
  useEffect(carregar, [carregar]);
  return (
    <div className="space-y-5">
      <Cartao>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <SeletorMes mes={mes} aoMudar={aoMudarMes} />
          <p className="text-xs text-slate-500">A gestão é avisada quando um cliente passa de 80% e de 100% do pacote.</p>
        </div>
        {!saldo ? null : !saldo.length ? (
          <Vazio>Nenhum cliente com pacote de horas neste mês.</Vazio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2 font-medium">Cliente</th>
                  <th className="w-56 px-3 py-2 font-medium">Usado</th>
                  <th className="px-3 py-2 text-right font-medium">Saldo</th>
                  <th className="px-3 py-2 text-right font-medium">Excedente</th>
                  <th className="px-5 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {saldo.map((s) => (
                  <tr key={s.clienteId}>
                    <td className="px-5 py-3"><p className="font-medium text-slate-900">{s.cliente}</p><p className="text-xs text-slate-500">{s.contrato.nome}</p></td>
                    <td className="px-3 py-3">
                      <div className="mb-1 flex justify-between text-xs"><span>{horas(s.usadoMinutos)} de {horas(s.contratadoMinutos)}</span><span className="font-medium">{s.percentual ?? 0}%</span></div>
                      <Barra pct={s.percentual} />
                    </td>
                    <td className={`px-3 py-3 text-right ${s.saldoMinutos < 0 ? 'text-red-600' : ''}`}>{s.saldoMinutos >= 0 ? horas(s.saldoMinutos) : `−${horas(-s.saldoMinutos)}`}</td>
                    <td className="px-3 py-3 text-right">{s.excedenteMinutos ? <>{horas(s.excedenteMinutos)}<span className="block text-xs text-slate-500">{moeda(s.valorExcedente)}</span></> : '—'}</td>
                    <td className="px-5 py-3 text-right"><Link to={`/horas/relatorio/${s.clienteId}?mes=${mes}`} className="text-primaria hover:underline">Relatório</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Cartao>
      <Cartao>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <h2 className="font-semibold text-slate-900">Pacotes</h2>
          <Botao variante="secundario" onClick={() => setForm('novo')}><Plus size={16} /> Novo pacote</Botao>
        </div>
        {!pacotes.length ? <Vazio>Nenhum pacote. Ex.: “Plano 20 h/mês” para um cliente.</Vazio> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {pacotes.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-slate-900">{p.cliente} · {p.nome}</p>
                  <p className="text-slate-500">{horas(p.minutosMensais)}/mês{p.valorMensal && ` · ${moeda(p.valorMensal)}/mês`}{p.valorHoraExcedente && ` · hora extra ${moeda(p.valorHoraExcedente)}`} · {dataBr(p.inicio)} a {p.fim ? dataBr(p.fim) : 'indeterminado'}</p>
                </div>
                <button onClick={() => setForm(p)} className="text-slate-500 hover:text-slate-700" title="Editar"><Pencil size={15} /></button>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
      {form && <FormPacote pacote={form === 'novo' ? undefined : form} aoFechar={() => setForm(null)} aoSalvar={() => { setForm(null); carregar(); }} />}
    </div>
  );
}

function FormPacote({ pacote, aoFechar, aoSalvar }: { pacote?: Pacote; aoFechar: () => void; aoSalvar: () => void }) {
  const [f, setF] = useState({
    clienteId: pacote?.clienteId ?? '',
    nome: pacote?.nome ?? '',
    horasMes: pacote ? String(pacote.minutosMensais / 60) : '',
    valorMensal: pacote?.valorMensal ?? '',
    valorHoraExcedente: pacote?.valorHoraExcedente ?? '',
    inicio: pacote?.inicio ?? `${hojeIso().slice(0, 7)}-01`,
    fim: pacote?.fim ?? '',
    observacoes: pacote?.observacoes ?? '',
  });
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [erro, setErro] = useState('');
  useEffect(() => {
    if (!pacote) api<Cliente[]>('/clientes').then(setClientes).catch(() => {});
  }, [pacote]);
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    const n = (v: string) => (v === '' ? null : Number(String(v).replace(',', '.')));
    const corpo = {
      ...(!pacote && { clienteId: f.clienteId }),
      nome: f.nome,
      minutosMensais: Math.round((n(f.horasMes) ?? 0) * 60),
      valorMensal: n(f.valorMensal),
      valorHoraExcedente: n(f.valorHoraExcedente),
      inicio: f.inicio,
      fim: f.fim || null,
      observacoes: f.observacoes || null,
    };
    try {
      if (pacote) await api(`/horas/pacotes/${pacote.id}`, { metodo: 'PATCH', corpo });
      else await api('/horas/pacotes', { metodo: 'POST', corpo });
      aoSalvar();
    } catch (e) {
      setErro((e as Error).message);
    }
  }
  return (
    <Modal titulo={pacote ? `Pacote de ${pacote.cliente}` : 'Novo pacote de horas'} aberto aoFechar={aoFechar}>
      <form onSubmit={salvar} className="space-y-4">
        {!pacote && (
          <Campo rotulo="Cliente">
            <Selecao required {...campo('clienteId')}>
              <option value="">Escolha…</option>
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Selecao>
          </Campo>
        )}
        <Campo rotulo="Nome"><Entrada required minLength={2} maxLength={120} placeholder="Plano 20 h" {...campo('nome')} /></Campo>
        <div className="grid grid-cols-3 gap-3">
          <Campo rotulo="Horas por mês"><Entrada required inputMode="decimal" {...campo('horasMes')} /></Campo>
          <Campo rotulo="Valor mensal"><Entrada inputMode="decimal" {...campo('valorMensal')} /></Campo>
          <Campo rotulo="Hora excedente"><Entrada inputMode="decimal" {...campo('valorHoraExcedente')} /></Campo>
          <Campo rotulo="Início"><Entrada type="date" required {...campo('inicio')} /></Campo>
          <Campo rotulo="Fim"><Entrada type="date" min={f.inicio} {...campo('fim')} /></Campo>
        </div>
        <Campo rotulo="Observações"><Entrada maxLength={2000} {...campo('observacoes')} /></Campo>
        <Alerta>{erro}</Alerta>
        <div className="flex justify-end gap-2">
          <Botao type="button" variante="secundario" onClick={aoFechar}>Cancelar</Botao>
          <Botao type="submit">Salvar</Botao>
        </div>
      </form>
    </Modal>
  );
}

/** Relatório mensal de um cliente, para imprimir/mandar junto com a cobrança. */
export function RelatorioHoras() {
  const { clienteId } = useParams();
  const [busca] = useSearchParams();
  const { config } = useSessao();
  const mes = busca.get('mes') ?? hojeIso().slice(0, 7);
  const [r, setR] = useState<(Omit<Saldo, 'clienteId' | 'cliente' | 'contrato'> & {
    cliente: { nome: string; documento: string | null };
    contrato: { nome: string } | null;
    chamados: { abertos: number; resolvidos: number; emAberto: number };
    porTecnico: { tecnico: string; minutos: number }[];
    itens: Apontamento[];
  }) | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    api<NonNullable<typeof r>>(`/horas/relatorio/${clienteId}?mes=${mes}`).then(setR).catch((e) => setErro(e.message));
  }, [clienteId, mes]);
  const total = useMemo(() => r?.itens.reduce((s, i) => s + i.minutos, 0) ?? 0, [r]);
  if (erro) return <Alerta>{erro}</Alerta>;
  if (!r) return null;
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex items-center justify-between print:hidden">
        <Link to={`/horas?aba=pacotes&mes=${mes}`} className="text-sm text-slate-500 hover:text-slate-700">← Pacotes e saldo</Link>
        <Botao variante="secundario" onClick={() => window.print()}><Printer size={16} /> Imprimir / PDF</Botao>
      </div>
      <Cartao className="p-8 print:border-0 print:p-0">
        <div className="flex items-start justify-between border-b border-slate-200 pb-5">
          <div>
            <p className="text-sm text-slate-500">{config?.nomeOrganizacao}</p>
            <h1 className="text-xl font-semibold text-slate-900">Relatório de atendimento · <span className="capitalize">{nomeMes(mes)}</span></h1>
            <p className="text-slate-700">{r.cliente.nome}{r.cliente.documento && ` · ${r.cliente.documento}`}</p>
          </div>
          {r.contrato && <p className="text-right text-sm text-slate-600">{r.contrato.nome}<br />{horas(r.contratadoMinutos)}/mês</p>}
        </div>
        <div className="grid grid-cols-2 gap-4 py-5 text-sm sm:grid-cols-4">
          <div><p className="text-xs uppercase text-slate-500">Horas faturáveis</p><p className="text-lg font-semibold">{horas(r.usadoMinutos)}</p></div>
          <div><p className="text-xs uppercase text-slate-500">Saldo do pacote</p><p className={`text-lg font-semibold ${r.saldoMinutos < 0 ? 'text-red-600' : ''}`}>{r.contrato ? (r.saldoMinutos >= 0 ? horas(r.saldoMinutos) : `−${horas(-r.saldoMinutos)}`) : '—'}</p></div>
          <div><p className="text-xs uppercase text-slate-500">Chamados</p><p className="text-lg font-semibold">{r.chamados.abertos} abertos · {r.chamados.resolvidos} resolvidos</p></div>
          <div><p className="text-xs uppercase text-slate-500">A cobrar</p><p className="text-lg font-semibold">{moeda((r.valorMensal ?? 0) + (r.valorExcedente ?? 0))}</p>
            {r.excedenteMinutos > 0 && <p className="text-xs text-slate-500">inclui {horas(r.excedenteMinutos)} além do pacote ({moeda(r.valorExcedente)})</p>}</div>
        </div>
        <table className="w-full text-sm">
          <thead className="border-y border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr><th className="py-2 font-medium">Data</th><th className="py-2 font-medium">Atendimento</th><th className="py-2 font-medium">Técnico</th><th className="py-2 text-right font-medium">Tempo</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {r.itens.map((i) => (
              <tr key={i.id}>
                <td className="whitespace-nowrap py-2 pr-3 text-slate-600">{dataBr(i.data)}</td>
                <td className="py-2 pr-3 text-slate-800">{i.chamadoNumero && <span className="text-slate-500">#{i.chamadoNumero} </span>}{i.descricao}{!i.faturavel && <span className="text-xs text-slate-500"> (cortesia)</span>}</td>
                <td className="whitespace-nowrap py-2 pr-3 text-slate-600">{i.tecnico}</td>
                <td className="whitespace-nowrap py-2 text-right tabular-nums">{horas(i.minutos)}</td>
              </tr>
            ))}
            {!r.itens.length && <tr><td colSpan={4} className="py-6 text-center text-slate-500">Nenhum atendimento registrado no mês.</td></tr>}
          </tbody>
          <tfoot className="border-t border-slate-200 font-medium"><tr><td colSpan={3} className="py-2">Total</td><td className="py-2 text-right tabular-nums">{horas(total)}</td></tr></tfoot>
        </table>
        {r.porTecnico.length > 1 && <p className="mt-4 text-xs text-slate-500">Por técnico: {r.porTecnico.map((t) => `${t.tecnico} ${horas(t.minutos)}`).join(' · ')}</p>}
      </Cartao>
    </div>
  );
}
