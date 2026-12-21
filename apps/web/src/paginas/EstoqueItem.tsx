import { ArrowDownToLine, ArrowLeft, ArrowUpFromLine, ClipboardCheck, Pencil } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { dataHora } from '../componentes/chamados';
import { Alerta, Botao, Campo, Cartao, Entrada, Modal, Selecao } from '../componentes/ui';
import { useSessao } from '../sessao';
import { codigoAtivo, ItemEstoque, MovEstoque, reais, Usuario } from '../tipos';

type Tipo = 'ENTRADA' | 'SAIDA' | 'AJUSTE';
const TITULOS: Record<Tipo, string> = { ENTRADA: 'Registrar entrada', SAIDA: 'Registrar saída', AJUSTE: 'Ajuste de inventário' };

export default function EstoqueItem() {
  const { id } = useParams();
  const { usuario } = useSessao();
  const gestao = usuario?.perfil === 'ADMIN' || usuario?.perfil === 'GESTOR_TI';
  const [item, setItem] = useState<(ItemEstoque & { movimentacoes: MovEstoque[] }) | null>(null);
  const [mov, setMov] = useState<Tipo | null>(null);
  const [form, setForm] = useState({ quantidade: '1', motivo: '', retiradoPorId: '', custoUnitario: '', notaFiscal: '', fornecedor: '' });
  const [editar, setEditar] = useState<{ nome: string; categoria: string; unidade: string; estoqueMinimo: string; localizacao: string } | null>(null);
  const [pessoas, setPessoas] = useState<Usuario[]>([]);
  const [erro, setErro] = useState('');

  const carregar = useCallback(() => api<typeof item>(`/estoque/${id}`).then(setItem).catch((e) => setErro(e.message)), [id]);
  useEffect(() => {
    carregar();
    api<Usuario[]>('/usuarios?ativo=true').then(setPessoas).catch(() => {});
  }, [carregar]);

  function abrir(t: Tipo) {
    setErro('');
    setForm({ quantidade: t === 'AJUSTE' ? String(item?.quantidade ?? 0) : '1', motivo: '', retiradoPorId: '', custoUnitario: '', notaFiscal: '', fornecedor: '' });
    setMov(t);
  }

  async function movimentar(e: FormEvent) {
    e.preventDefault();
    if (!mov) return;
    setErro('');
    try {
      const custo = form.custoUnitario.includes(',') ? form.custoUnitario.replace(/\./g, '').replace(',', '.') : form.custoUnitario;
      setItem(
        await api(`/estoque/${id}/movimentar`, {
          metodo: 'POST',
          corpo: {
            tipo: mov,
            quantidade: Number(form.quantidade),
            motivo: form.motivo || undefined,
            retiradoPorId: form.retiradoPorId || undefined,
            custoUnitario: custo || undefined,
            notaFiscal: form.notaFiscal || undefined,
            fornecedor: form.fornecedor || undefined,
          },
        }),
      );
      setMov(null);
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  async function salvarItem(e: FormEvent) {
    e.preventDefault();
    if (!editar) return;
    setErro('');
    try {
      setItem(await api(`/estoque/${id}`, { metodo: 'PATCH', corpo: { ...editar, categoria: editar.categoria || null, localizacao: editar.localizacao || null, estoqueMinimo: Number(editar.estoqueMinimo) } }));
      setEditar(null);
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  if (!item) return erro ? <Alerta>{erro}</Alerta> : <p className="text-sm text-slate-500">Carregando…</p>;
  const baixo = item.quantidade < item.estoqueMinimo;

  return (
    <>
      <Link to="/estoque" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700"><ArrowLeft size={15} /> Estoque</Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">{[item.categoria, item.localizacao].filter(Boolean).join(' · ')}</p>
          <h1 className="text-2xl font-semibold text-slate-900">{item.nome}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Botao variante="secundario" onClick={() => setEditar({ nome: item.nome, categoria: item.categoria ?? '', unidade: item.unidade, estoqueMinimo: String(item.estoqueMinimo), localizacao: item.localizacao ?? '' })}>
            <Pencil size={15} /> Editar
          </Botao>
          {gestao && <Botao variante="secundario" onClick={() => abrir('AJUSTE')}><ClipboardCheck size={15} /> Ajuste de inventário</Botao>}
          <Botao variante="secundario" onClick={() => abrir('ENTRADA')}><ArrowDownToLine size={15} /> Entrada</Botao>
          <Botao onClick={() => abrir('SAIDA')}><ArrowUpFromLine size={15} /> Saída</Botao>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Cartao className="p-5">
          <p className="text-sm text-slate-500">Saldo</p>
          <p className={`mt-1 text-3xl font-semibold ${baixo ? 'text-red-600' : 'text-slate-900'}`}>{item.quantidade} <span className="text-base font-normal text-slate-500">{item.unidade}</span></p>
        </Cartao>
        <Cartao className="p-5">
          <p className="text-sm text-slate-500">Mínimo</p>
          <p className="mt-1 text-3xl font-semibold text-slate-900">{item.estoqueMinimo}</p>
        </Cartao>
      </div>
      {baixo && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Abaixo do estoque mínimo: hora de repor.</div>}

      <Cartao>
        <h2 className="border-b border-slate-200 px-5 py-3 font-semibold text-slate-900">Movimentações</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">Quando</th>
                <th className="px-4 py-2 font-medium">Movimento</th>
                <th className="px-4 py-2 text-right font-medium">Saldo</th>
                <th className="px-4 py-2 font-medium">Detalhes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {item.movimentacoes.map((m) => (
                <tr key={m.id}>
                  <td className="whitespace-nowrap px-4 py-2 text-slate-500">{dataHora(m.criadoEm)}</td>
                  <td className="px-4 py-2">
                    <span className={`font-semibold ${m.quantidade > 0 ? 'text-emerald-700' : m.quantidade < 0 ? 'text-red-600' : 'text-slate-500'}`}>
                      {m.quantidade > 0 ? '+' : ''}{m.quantidade}
                    </span>{' '}
                    <span className="text-xs text-slate-500">{m.tipo === 'AJUSTE' ? 'ajuste' : m.tipo === 'ENTRADA' ? 'entrada' : 'saída'}</span>
                  </td>
                  <td className="px-4 py-2 text-right text-slate-700">{m.saldoApos}</td>
                  <td className="px-4 py-2 text-xs text-slate-600">
                    {[
                      m.motivo,
                      m.usuario && `por ${m.usuario.nome}`,
                      m.retiradoPor && `retirado por ${m.retiradoPor.nome}`,
                      m.custoUnitario && `${reais(m.custoUnitario)}/un`,
                      m.notaFiscal && `NF ${m.notaFiscal}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    {m.chamado && <> · <Link to={`/chamados/${m.chamado.id}`} className="text-primaria hover:underline">chamado #{m.chamado.numero}</Link></>}
                    {m.ativo && <> · <Link to={`/patrimonio/${m.ativo.id}`} className="text-primaria hover:underline">{codigoAtivo(m.ativo.codigo)}</Link></>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Cartao>

      <Modal titulo={mov ? TITULOS[mov] : ''} aberto={!!mov} aoFechar={() => setMov(null)}>
        <form onSubmit={movimentar} className="space-y-4">
          <Campo rotulo={mov === 'AJUSTE' ? 'Quantidade contada no inventário' : `Quantidade (${item.unidade})`} dica={mov === 'SAIDA' ? `Disponível: ${item.quantidade}` : undefined}>
            <Entrada type="number" min={mov === 'AJUSTE' ? 0 : 1} max={mov === 'SAIDA' ? item.quantidade : undefined} required value={form.quantidade} onChange={(e) => setForm({ ...form, quantidade: e.target.value })} autoFocus />
          </Campo>
          {mov === 'SAIDA' && (
            <Campo rotulo="Quem retirou (opcional)">
              <Selecao value={form.retiradoPorId} onChange={(e) => setForm({ ...form, retiradoPorId: e.target.value })}>
                <option value="">Eu mesmo</option>
                {pessoas.filter((p) => p.id !== usuario?.id).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </Selecao>
            </Campo>
          )}
          {mov === 'ENTRADA' && (
            <div className="grid gap-4 sm:grid-cols-3">
              <Campo rotulo="Custo unitário"><Entrada inputMode="decimal" placeholder="289,90" value={form.custoUnitario} onChange={(e) => setForm({ ...form, custoUnitario: e.target.value })} /></Campo>
              <Campo rotulo="Nota fiscal"><Entrada value={form.notaFiscal} onChange={(e) => setForm({ ...form, notaFiscal: e.target.value })} /></Campo>
              <Campo rotulo="Fornecedor"><Entrada value={form.fornecedor} onChange={(e) => setForm({ ...form, fornecedor: e.target.value })} /></Campo>
            </div>
          )}
          <Campo rotulo={mov === 'AJUSTE' ? 'Motivo do ajuste' : 'Motivo (opcional)'} dica={mov === 'SAIDA' ? 'Para ligar a um chamado, use "Usar peça do estoque" dentro do chamado.' : undefined}>
            <Entrada required={mov === 'AJUSTE'} value={form.motivo} onChange={(e) => setForm({ ...form, motivo: e.target.value })} />
          </Campo>
          <Alerta>{erro}</Alerta>
          <div className="flex justify-end gap-2">
            <Botao type="button" variante="secundario" onClick={() => setMov(null)}>Cancelar</Botao>
            <Botao type="submit">Confirmar</Botao>
          </div>
        </form>
      </Modal>

      <Modal titulo="Editar item" aberto={!!editar} aoFechar={() => setEditar(null)}>
        {editar && (
          <form onSubmit={salvarItem} className="space-y-4">
            <Campo rotulo="Nome"><Entrada required value={editar.nome} onChange={(e) => setEditar({ ...editar, nome: e.target.value })} /></Campo>
            <div className="grid gap-4 sm:grid-cols-3">
              <Campo rotulo="Categoria"><Entrada value={editar.categoria} onChange={(e) => setEditar({ ...editar, categoria: e.target.value })} /></Campo>
              <Campo rotulo="Unidade"><Entrada value={editar.unidade} onChange={(e) => setEditar({ ...editar, unidade: e.target.value })} /></Campo>
              <Campo rotulo="Mínimo"><Entrada type="number" min={0} value={editar.estoqueMinimo} onChange={(e) => setEditar({ ...editar, estoqueMinimo: e.target.value })} /></Campo>
            </div>
            <Campo rotulo="Onde fica"><Entrada value={editar.localizacao} onChange={(e) => setEditar({ ...editar, localizacao: e.target.value })} /></Campo>
            <Alerta>{erro}</Alerta>
            <div className="flex justify-end gap-2">
              <Botao type="button" variante="secundario" onClick={() => setEditar(null)}>Cancelar</Botao>
              <Botao type="submit">Salvar</Botao>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
