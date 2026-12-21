import { AlertTriangle, Plus, Search } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { Alerta, Botao, Cabecalho, Campo, Cartao, Entrada, Modal, Vazio } from '../componentes/ui';
import { ItemEstoque } from '../tipos';

export default function Estoque() {
  const navegar = useNavigate();
  const [params, setParams] = useSearchParams();
  const abaixo = params.get('abaixo') === '1';
  const [busca, setBusca] = useState('');
  const [itens, setItens] = useState<ItemEstoque[] | null>(null);
  const [categorias, setCategorias] = useState<string[]>([]);
  const [novo, setNovo] = useState(false);
  const [form, setForm] = useState({ nome: '', categoria: '', unidade: 'un', estoqueMinimo: '1', quantidadeInicial: '0', localizacao: '' });
  const [erro, setErro] = useState('');

  useEffect(() => {
    api<string[]>('/estoque/categorias').then(setCategorias);
  }, []);
  useEffect(() => {
    const p = new URLSearchParams();
    if (busca) p.set('busca', busca);
    if (abaixo) p.set('abaixoMinimo', 'true');
    const t = setTimeout(() => api<ItemEstoque[]>(`/estoque?${p}`).then(setItens), 200);
    return () => clearTimeout(t);
  }, [busca, abaixo]);

  async function criar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    try {
      const r = await api<ItemEstoque>('/estoque', {
        metodo: 'POST',
        corpo: { ...form, categoria: form.categoria || null, localizacao: form.localizacao || null, estoqueMinimo: Number(form.estoqueMinimo), quantidadeInicial: Number(form.quantidadeInicial) },
      });
      navegar(`/estoque/${r.id}`);
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  return (
    <>
      <Cabecalho
        titulo="Estoque de TI"
        descricao="Peças, periféricos e suprimentos. Saídas podem ser ligadas a chamados."
        acoes={<Botao onClick={() => { setErro(''); setNovo(true); }}><Plus size={16} /> Novo item</Botao>}
      />
      <Cartao>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-4">
          <div className="relative min-w-60 flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <Entrada placeholder="Buscar item, categoria ou local" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-9" />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={abaixo} onChange={(e) => setParams(e.target.checked ? { abaixo: '1' } : {})} />
            Só abaixo do mínimo
          </label>
        </div>
        {!itens ? (
          <Vazio>Carregando…</Vazio>
        ) : itens.length === 0 ? (
          <Vazio>{abaixo ? 'Nada abaixo do mínimo. 👍' : 'Nenhum item cadastrado.'}</Vazio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Item</th>
                  <th className="px-4 py-3 font-medium">Local</th>
                  <th className="px-4 py-3 text-right font-medium">Saldo</th>
                  <th className="px-4 py-3 text-right font-medium">Mínimo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {itens.map((i) => {
                  const baixo = i.quantidade < i.estoqueMinimo;
                  return (
                    <tr key={i.id} onClick={() => navegar(`/estoque/${i.id}`)} className="cursor-pointer hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{i.nome}</p>
                        <p className="text-xs text-slate-500">{i.categoria ?? '—'}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{i.localizacao ?? '—'}</td>
                      <td className={`px-4 py-3 text-right font-semibold ${baixo ? 'text-red-600' : 'text-slate-900'}`}>
                        {baixo && <AlertTriangle size={14} className="mr-1 inline" />}
                        {i.quantidade} <span className="font-normal text-slate-500">{i.unidade}</span>
                      </td>
                      <td className="px-4 py-3 text-right text-slate-500">{i.estoqueMinimo}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Cartao>

      <Modal titulo="Novo item de estoque" aberto={novo} aoFechar={() => setNovo(false)}>
        <form onSubmit={criar} className="space-y-4">
          <Campo rotulo="Nome"><Entrada required minLength={2} placeholder="SSD 480GB SATA" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} autoFocus /></Campo>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Categoria">
              <Entrada list="categorias-estoque" placeholder="Armazenamento" value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })} />
              <datalist id="categorias-estoque">{categorias.map((c) => <option key={c} value={c} />)}</datalist>
            </Campo>
            <Campo rotulo="Unidade"><Entrada placeholder="un, cx, m" value={form.unidade} onChange={(e) => setForm({ ...form, unidade: e.target.value })} /></Campo>
            <Campo rotulo="Quantidade atual"><Entrada type="number" min={0} value={form.quantidadeInicial} onChange={(e) => setForm({ ...form, quantidadeInicial: e.target.value })} /></Campo>
            <Campo rotulo="Estoque mínimo" dica="Abaixo disso, a gestão é avisada"><Entrada type="number" min={0} value={form.estoqueMinimo} onChange={(e) => setForm({ ...form, estoqueMinimo: e.target.value })} /></Campo>
          </div>
          <Campo rotulo="Onde fica"><Entrada placeholder="Armário 2, prateleira B" value={form.localizacao} onChange={(e) => setForm({ ...form, localizacao: e.target.value })} /></Campo>
          <Alerta>{erro}</Alerta>
          <div className="flex justify-end gap-2">
            <Botao type="button" variante="secundario" onClick={() => setNovo(false)}>Cancelar</Botao>
            <Botao type="submit">Cadastrar</Botao>
          </div>
        </form>
      </Modal>
    </>
  );
}
