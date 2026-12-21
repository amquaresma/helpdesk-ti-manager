import { CalendarClock, CheckSquare, Clock, ExternalLink, Plus, Square, Trash2, Truck } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { FormHoras } from '../paginas/Horas';
import { useSessao } from '../sessao';
import { ChamadoDetalhe, Escalacao, Ref } from '../tipos';
import { dataBr, horas } from '../formatos';
import { dataHora } from './chamados';
import { Alerta, Botao, Campo, Cartao, Entrada, Modal, Selecao } from './ui';

type Executar = (fn: () => Promise<unknown>) => Promise<boolean>;
const titulo = 'mb-2 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500';

/** Checklist da manutenção preventiva: a TI marca item a item. */
export function ChecklistPreventiva({ c, aberto, executar }: { c: ChamadoDetalhe; aberto: boolean; executar: Executar }) {
  const { usuario } = useSessao();
  const ti = usuario?.perfil === 'ADMIN' || usuario?.perfil === 'GESTOR_TI' || usuario?.perfil === 'TECNICO';
  const itens = c.checklist ?? [];
  if (!c.preventiva && !itens.length) return null;
  const feitos = itens.filter((i) => i.feito).length;
  return (
    <Cartao className="p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
          <CalendarClock size={16} className="text-primaria" /> Manutenção preventiva
          {c.preventiva && ti && <Link to={`/preventivas/${c.preventiva.id}`} className="font-normal text-primaria hover:underline">{c.preventiva.titulo}</Link>}
          {c.preventiva && !ti && <span className="font-normal text-slate-600">{c.preventiva.titulo}</span>}
        </p>
        {itens.length > 0 && <span className="text-xs text-slate-500">{feitos} de {itens.length} feitos</span>}
      </div>
      {itens.length > 0 && (
        <ul className="space-y-1.5">
          {itens.map((it, i) => {
            const pode = ti && aberto;
            return (
              <li key={i}>
                <button
                  disabled={!pode}
                  onClick={() => executar(() => api(`/chamados/${c.id}/checklist/${i}`, { metodo: 'PATCH', corpo: { feito: !it.feito } }))}
                  className={`flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${pode ? 'hover:bg-slate-50' : 'cursor-default'}`}
                >
                  {it.feito ? <CheckSquare size={18} className="mt-px shrink-0 text-emerald-600" /> : <Square size={18} className="mt-px shrink-0 text-slate-500" />}
                  <span className={it.feito ? 'text-slate-500 line-through' : 'text-slate-800'}>{it.texto}</span>
                  {it.feito && it.feitoPor && <span className="ml-auto shrink-0 text-xs text-slate-500">{it.feitoPor.split(' ')[0]}{it.feitoEm && ` · ${dataHora(it.feitoEm)}`}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Cartao>
  );
}

/** Quando a solução depende de um fornecedor (operadora, assistência, fabricante). */
export function EscalacoesChamado({ c, aberto, executar }: { c: ChamadoDetalhe; aberto: boolean; executar: Executar }) {
  const [novo, setNovo] = useState(false);
  const [editando, setEditando] = useState<Escalacao | null>(null);
  if (!aberto && !c.escalacoes.length) return null;
  return (
    <Cartao className="p-4">
      <p className={titulo}><Truck size={13} /> Fornecedor</p>
      {c.escalacoes.length > 0 && (
        <ul className="mb-3 space-y-3 text-sm">
          {c.escalacoes.map((e) => {
            const horasCorridas = ((e.resolvidoEm ? new Date(e.resolvidoEm) : new Date()).getTime() - new Date(e.abertoEm).getTime()) / 36e5;
            const estourou = e.contrato?.slaHoras != null && horasCorridas > e.contrato.slaHoras;
            return (
              <li key={e.id} className="rounded-lg border border-slate-100 p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <Link to={`/fornecedores/${e.fornecedor.id}`} className="font-medium text-slate-900 hover:text-primaria">{e.fornecedor.nome}</Link>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${e.resolvidoEm ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{e.resolvidoEm ? 'Resolvido' : 'Aguardando'}</span>
                </div>
                <p className="text-xs text-slate-500">
                  {[e.protocolo && `Protocolo ${e.protocolo}`, e.contrato && <Link key="c" to={`/contratos/${e.contrato.id}`} className="hover:underline">{e.contrato.titulo}</Link>]
                    .filter(Boolean)
                    .map((x, i) => <span key={i}>{i > 0 && ' · '}{x}</span>)}
                </p>
                <p className={`text-xs ${estourou ? 'text-red-600' : 'text-slate-500'}`}>
                  Aberto {dataHora(e.abertoEm)} · {horasCorridas < 1 ? 'menos de 1 h' : `${Math.round(horasCorridas)} h`}{e.contrato?.slaHoras != null && ` (SLA ${e.contrato.slaHoras} h)`}
                </p>
                {e.previsao && !e.resolvidoEm && <p className="text-xs text-slate-500">Previsão {dataHora(e.previsao)}</p>}
                {e.fornecedor.suporte && !e.resolvidoEm && <p className="mt-1 truncate text-xs text-slate-500" title={e.fornecedor.suporte}>Suporte: {e.fornecedor.suporte}</p>}
                {aberto && (
                  <div className="mt-2 flex gap-3 text-xs">
                    <button onClick={() => executar(() => api(`/escalacoes/${e.id}`, { metodo: 'PATCH', corpo: { resolvido: !e.resolvidoEm } }))} className="text-primaria hover:underline">
                      {e.resolvidoEm ? 'Reabrir' : 'Fornecedor resolveu'}
                    </button>
                    {!e.resolvidoEm && <button onClick={() => setEditando(e)} className="text-slate-500 hover:underline">Atualizar</button>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {aberto && <Botao variante="secundario" className="w-full" onClick={() => setNovo(true)}><ExternalLink size={15} /> Escalar para fornecedor</Botao>}
      {(novo || editando) && (
        <FormEscalacao
          chamado={c}
          escalacao={editando}
          aoFechar={() => { setNovo(false); setEditando(null); }}
          aoSalvar={async (fn) => { const ok = await executar(fn); if (ok) { setNovo(false); setEditando(null); } return ok; }}
        />
      )}
    </Cartao>
  );
}

function FormEscalacao({ chamado, escalacao, aoFechar, aoSalvar }: { chamado: ChamadoDetalhe; escalacao: Escalacao | null; aoFechar: () => void; aoSalvar: Executar }) {
  const [fornecedores, setFornecedores] = useState<(Ref & { ativo: boolean; suporte: string | null })[]>([]);
  const [contratos, setContratos] = useState<{ id: string; titulo: string; fornecedorId?: string; situacao: string }[]>([]);
  const [doEquipamento, setDoEquipamento] = useState<{ id: string; titulo: string; fornecedor: string; suporte: string | null; situacao: string }[]>([]);
  const [f, setF] = useState({
    fornecedorId: '',
    contratoId: '',
    protocolo: escalacao?.protocolo ?? '',
    previsao: escalacao?.previsao ? escalacao.previsao.slice(0, 16) : '',
    observacao: escalacao?.observacao ?? '',
  });
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (escalacao) return;
    api<typeof fornecedores>('/fornecedores').then((l) => setFornecedores(l.filter((x) => x.ativo))).catch(() => {});
    if (chamado.ativo) api<typeof doEquipamento>(`/contratos/de-ativo/${chamado.ativo.id}`).then((l) => setDoEquipamento(l.filter((x) => x.situacao === 'VIGENTE' || x.situacao === 'VENCENDO'))).catch(() => {});
  }, [escalacao, chamado.ativo]);
  useEffect(() => {
    if (!f.fornecedorId) return setContratos([]);
    api<typeof contratos>(`/contratos?fornecedor=${f.fornecedorId}`).then((l) => setContratos(l.filter((x) => x.situacao === 'VIGENTE' || x.situacao === 'VENCENDO'))).catch(() => {});
  }, [f.fornecedorId]);

  async function usarContrato(id: string) {
    const ct = await api<{ id: string; fornecedor: { id: string } }>(`/contratos/${id}`);
    setF({ ...f, fornecedorId: ct.fornecedor.id, contratoId: id });
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    const previsao = f.previsao ? new Date(f.previsao).toISOString() : null;
    const comum = { protocolo: f.protocolo || null, previsao, observacao: f.observacao || null };
    const ok = await aoSalvar(() =>
      escalacao
        ? api(`/escalacoes/${escalacao.id}`, { metodo: 'PATCH', corpo: comum })
        : api(`/chamados/${chamado.id}/escalacoes`, { metodo: 'POST', corpo: { fornecedorId: f.fornecedorId, contratoId: f.contratoId || null, ...comum } }),
    );
    if (!ok) setErro('Não foi possível salvar. Veja o aviso no topo do chamado.');
  }

  const fornecedorEscolhido = fornecedores.find((x) => x.id === f.fornecedorId);
  return (
    <Modal titulo={escalacao ? `Atualizar · ${escalacao.fornecedor.nome}` : 'Escalar para fornecedor'} aberto aoFechar={aoFechar}>
      <form onSubmit={salvar} className="space-y-4">
        {!escalacao && (
          <>
            {doEquipamento.length > 0 && (
              <div className="rounded-lg bg-blue-50 p-3 text-sm">
                <p className="mb-1 text-blue-900">Este equipamento está coberto por:</p>
                {doEquipamento.map((d) => (
                  <button type="button" key={d.id} onClick={() => usarContrato(d.id)} className="block text-left text-primaria hover:underline">
                    {d.fornecedor} · {d.titulo}
                  </button>
                ))}
              </div>
            )}
            <Campo rotulo="Fornecedor">
              <Selecao required value={f.fornecedorId} onChange={(e) => setF({ ...f, fornecedorId: e.target.value, contratoId: '' })}>
                <option value="">Escolha…</option>
                {fornecedores.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
              </Selecao>
            </Campo>
            {fornecedorEscolhido?.suporte && <p className="-mt-2 text-xs text-slate-500">Suporte: {fornecedorEscolhido.suporte}</p>}
            {contratos.length > 0 && (
              <Campo rotulo="Contrato (opcional)" dica="Com contrato, o prazo do SLA dele aparece no chamado e entra nos relatórios.">
                <Selecao value={f.contratoId} onChange={(e) => setF({ ...f, contratoId: e.target.value })}>
                  <option value="">Sem contrato</option>
                  {contratos.map((x) => <option key={x.id} value={x.id}>{x.titulo}</option>)}
                </Selecao>
              </Campo>
            )}
          </>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Protocolo"><Entrada maxLength={80} value={f.protocolo} onChange={(e) => setF({ ...f, protocolo: e.target.value })} /></Campo>
          <Campo rotulo="Previsão"><Entrada type="datetime-local" value={f.previsao} onChange={(e) => setF({ ...f, previsao: e.target.value })} /></Campo>
        </div>
        <Campo rotulo="Observação"><Entrada maxLength={2000} value={f.observacao} onChange={(e) => setF({ ...f, observacao: e.target.value })} /></Campo>
        <Alerta>{erro}</Alerta>
        <div className="flex justify-end gap-2">
          <Botao type="button" variante="secundario" onClick={aoFechar}>Cancelar</Botao>
          <Botao type="submit">{escalacao ? 'Salvar' : 'Escalar'}</Botao>
        </div>
      </form>
    </Modal>
  );
}

/** Tempo gasto no chamado (base do relatório de horas e dos pacotes MSP). */
export function HorasDoChamado({ c, recarregar }: { c: ChamadoDetalhe; recarregar: () => void }) {
  const { usuario } = useSessao();
  const gestao = usuario?.perfil === 'ADMIN' || usuario?.perfil === 'GESTOR_TI';
  const [novo, setNovo] = useState(false);
  const total = c.apontamentos.reduce((s, a) => s + a.minutos, 0);
  async function apagar(id: string) {
    if (!confirm('Apagar este registro de horas?')) return;
    await api(`/apontamentos/${id}`, { metodo: 'DELETE' });
    recarregar();
  }
  return (
    <Cartao className="p-4">
      <div className="flex items-center justify-between">
        <p className={titulo}><Clock size={13} /> Horas</p>
        {total > 0 && <span className="mb-2 text-sm font-medium tabular-nums text-slate-800">{horas(total)}</span>}
      </div>
      {c.apontamentos.length > 0 && (
        <ul className="mb-3 space-y-1.5 text-sm">
          {c.apontamentos.map((a) => (
            <li key={a.id} className="group flex items-start gap-2">
              <span className="w-12 shrink-0 tabular-nums font-medium text-slate-700">{horas(a.minutos)}</span>
              <span className="min-w-0 flex-1 text-slate-600">
                {a.descricao}
                <span className="block text-xs text-slate-500">{a.tecnico.nome.split(' ')[0]} · {dataBr(a.data)}</span>
              </span>
              {(a.tecnicoId === usuario?.id || gestao) && (
                <button onClick={() => apagar(a.id)} className="invisible text-slate-300 hover:text-red-500 group-hover:visible" aria-label="Apagar"><Trash2 size={14} /></button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Botao variante="secundario" className="w-full" onClick={() => setNovo(true)}><Plus size={15} /> Registrar horas</Botao>
      {novo && <FormHoras chamadoId={c.id} aoFechar={() => setNovo(false)} aoSalvar={() => { setNovo(false); recarregar(); }} />}
    </Cartao>
  );
}
