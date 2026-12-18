import { Eye, Plus, X } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { Alerta, Botao, Cabecalho, Campo, Cartao, Entrada, Modal, Selecao, Vazio } from '../componentes/ui';
import { useSessao } from '../sessao';
import { AtivoResumo, codigoAtivo, dataBr, descricaoAtivo, Licenca, reais } from '../tipos';

const VAZIA = { nome: '', fabricante: '', tipo: 'ASSINATURA' as Licenca['tipo'], quantidade: '1', validade: '', chave: '', fornecedor: '', custo: '', observacoes: '' };

function situacaoValidade(v: string | null) {
  if (!v) return null;
  const dias = Math.ceil((new Date(`${v}T23:59:59`).getTime() - Date.now()) / 864e5);
  if (dias < 0) return { texto: 'vencida', cor: 'text-red-600' };
  if (dias <= 30) return { texto: `vence em ${dias} d`, cor: 'text-amber-600' };
  return null;
}

export default function Licencas() {
  const { usuario } = useSessao();
  const gestao = usuario?.perfil === 'ADMIN' || usuario?.perfil === 'GESTOR_TI';
  const [params, setParams] = useSearchParams();
  const [lista, setLista] = useState<Licenca[] | null>(null);
  const [aberta, setAberta] = useState<Licenca | null>(null);
  const [form, setForm] = useState<typeof VAZIA | null>(null);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [chave, setChave] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [encontrados, setEncontrados] = useState<AtivoResumo[]>([]);
  const [erro, setErro] = useState('');

  const carregar = useCallback(() => api<Licenca[]>('/licencas').then(setLista), []);
  const abrir = useCallback((id: string) => {
    setChave(null);
    setErro('');
    api<Licenca>(`/licencas/${id}`).then(setAberta);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);
  useEffect(() => {
    const id = params.get('id');
    if (id) abrir(id);
  }, [params, abrir]);
  useEffect(() => {
    if (busca.trim().length < 2) return setEncontrados([]);
    const t = setTimeout(() => api<{ itens: AtivoResumo[] }>(`/ativos?busca=${encodeURIComponent(busca)}`).then((r) => setEncontrados(r.itens.slice(0, 8))), 250);
    return () => clearTimeout(t);
  }, [busca]);

  async function executar(fn: () => Promise<Licenca>) {
    setErro('');
    try {
      setAberta(await fn());
      carregar();
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setErro('');
    const corpo = {
      nome: form.nome,
      fabricante: form.fabricante || null,
      tipo: form.tipo,
      quantidade: Number(form.quantidade),
      validade: form.validade || null,
      fornecedor: form.fornecedor || null,
      custo: form.custo ? (form.custo.includes(',') ? form.custo.replace(/\./g, '').replace(',', '.') : form.custo) : null,
      observacoes: form.observacoes || null,
      ...(form.chave && { chave: form.chave }),
    };
    try {
      const r = editandoId ? await api<Licenca>(`/licencas/${editandoId}`, { metodo: 'PATCH', corpo }) : await api<Licenca>('/licencas', { metodo: 'POST', corpo });
      setForm(null);
      carregar();
      setParams({ id: r.id });
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  return (
    <>
      <Cabecalho
        titulo="Licenças de software"
        descricao="Quantas existem, onde estão instaladas e quando vencem"
        acoes={gestao && <Botao onClick={() => { setEditandoId(null); setErro(''); setForm(VAZIA); }}><Plus size={16} /> Nova licença</Botao>}
      />
      <div className="grid items-start gap-6 lg:grid-cols-5">
        <Cartao className="lg:col-span-3">
          {!lista ? (
            <Vazio>Carregando…</Vazio>
          ) : lista.length === 0 ? (
            <Vazio>Nenhuma licença cadastrada.</Vazio>
          ) : (
            <ul className="divide-y divide-slate-100">
              {lista.map((l) => {
                const v = situacaoValidade(l.validade);
                const uso = Math.min(100, Math.round(((l.emUso ?? 0) / l.quantidade) * 100));
                return (
                  <li key={l.id}>
                    <button onClick={() => setParams({ id: l.id })} className={`w-full px-5 py-3 text-left hover:bg-slate-50 ${aberta?.id === l.id ? 'bg-primaria/5' : ''} ${l.ativo ? '' : 'opacity-50'}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-medium text-slate-900">{l.nome}</p>
                          <p className="text-xs text-slate-500">{[l.fabricante, l.tipo === 'PERPETUA' ? 'Perpétua' : 'Assinatura'].filter(Boolean).join(' · ')}</p>
                        </div>
                        <div className="text-right text-xs">
                          <p className="text-slate-700">{l.emUso}/{l.quantidade} em uso</p>
                          <p className={v?.cor ?? 'text-slate-500'}>{l.validade ? `${dataBr(l.validade)}${v ? ` · ${v.texto}` : ''}` : 'sem validade'}</p>
                        </div>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full ${uso >= 100 ? 'bg-amber-500' : 'bg-primaria'}`} style={{ width: `${uso}%` }} />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Cartao>

        <div className="lg:col-span-2">
          {aberta ? (
            <Cartao>
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
                <div>
                  <h2 className="font-semibold text-slate-900">{aberta.nome}</h2>
                  <p className="text-xs text-slate-500">
                    {[aberta.fornecedor, aberta.custo && reais(aberta.custo), aberta.validade && `validade ${dataBr(aberta.validade)}`].filter(Boolean).join(' · ') || '—'}
                  </p>
                </div>
                {gestao && (
                  <button
                    className="text-sm text-primaria hover:underline"
                    onClick={() => {
                      setEditandoId(aberta.id);
                      setErro('');
                      setForm({
                        nome: aberta.nome,
                        fabricante: aberta.fabricante ?? '',
                        tipo: aberta.tipo,
                        quantidade: String(aberta.quantidade),
                        validade: aberta.validade ?? '',
                        chave: '',
                        fornecedor: aberta.fornecedor ?? '',
                        custo: aberta.custo?.replace('.', ',') ?? '',
                        observacoes: aberta.observacoes ?? '',
                      });
                    }}
                  >
                    Editar
                  </button>
                )}
              </div>
              <div className="space-y-4 p-5">
                {aberta.observacoes && <p className="whitespace-pre-wrap text-sm text-slate-600">{aberta.observacoes}</p>}
                {gestao && (
                  <div>
                    {chave !== null ? (
                      <p className="break-all rounded-lg bg-slate-900 px-3 py-2 font-mono text-sm text-white">{chave || '(sem chave cadastrada)'}</p>
                    ) : (
                      <Botao variante="secundario" onClick={() => api<{ chave: string | null }>(`/licencas/${aberta.id}/chave`, { metodo: 'POST' }).then((r) => setChave(r.chave ?? ''))}>
                        <Eye size={15} /> Mostrar chave
                      </Botao>
                    )}
                    <p className="mt-1 text-xs text-slate-500">Quem visualiza a chave fica registrado na auditoria.</p>
                  </div>
                )}
                {erro && <Alerta>{erro}</Alerta>}
                <div>
                  <p className="mb-2 text-xs uppercase tracking-wide text-slate-500">Instalada em ({aberta.ativos?.length ?? 0}/{aberta.quantidade})</p>
                  <ul className="space-y-1">
                    {aberta.ativos?.map(({ ativo }) => (
                      <li key={ativo.id} className="flex items-center justify-between gap-2 text-sm">
                        <Link to={`/patrimonio/${ativo.id}`} className="text-slate-800 hover:text-primaria">
                          <span className="font-mono text-xs text-slate-400">{codigoAtivo(ativo.codigo)}</span> {descricaoAtivo(ativo)} {ativo.hostname && <span className="text-slate-400">({ativo.hostname})</span>}
                        </Link>
                        <button onClick={() => executar(() => api<Licenca>(`/licencas/${aberta.id}/ativos/${ativo.id}`, { metodo: 'DELETE' }))} className="text-slate-300 hover:text-red-500" aria-label="Remover">
                          <X size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="relative mt-3">
                    <Entrada placeholder="Instalar em… (código, hostname, modelo)" value={busca} onChange={(e) => setBusca(e.target.value)} />
                    {encontrados.length > 0 && (
                      <ul className="absolute z-10 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                        {encontrados.map((a) => (
                          <li key={a.id}>
                            <button
                              className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
                              onClick={() => {
                                setBusca('');
                                executar(() => api<Licenca>(`/licencas/${aberta.id}/ativos`, { metodo: 'POST', corpo: { ativoId: a.id } }));
                              }}
                            >
                              <span className="font-mono text-xs text-slate-400">{codigoAtivo(a.codigo)}</span> {descricaoAtivo(a)}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            </Cartao>
          ) : (
            <Cartao><Vazio>Escolha uma licença para ver onde está instalada.</Vazio></Cartao>
          )}
        </div>
      </div>

      <Modal titulo={editandoId ? 'Editar licença' : 'Nova licença'} aberto={!!form} aoFechar={() => setForm(null)}>
        {form && (
          <form onSubmit={salvar} className="space-y-4">
            <Campo rotulo="Nome"><Entrada required minLength={2} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="Microsoft 365 Business Standard" autoFocus /></Campo>
            <div className="grid gap-4 sm:grid-cols-3">
              <Campo rotulo="Fabricante"><Entrada value={form.fabricante} onChange={(e) => setForm({ ...form, fabricante: e.target.value })} /></Campo>
              <Campo rotulo="Tipo">
                <Selecao value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as Licenca['tipo'] })}>
                  <option value="ASSINATURA">Assinatura</option>
                  <option value="PERPETUA">Perpétua</option>
                </Selecao>
              </Campo>
              <Campo rotulo="Quantidade"><Entrada type="number" min={1} required value={form.quantidade} onChange={(e) => setForm({ ...form, quantidade: e.target.value })} /></Campo>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Campo rotulo="Validade"><Entrada type="date" value={form.validade} onChange={(e) => setForm({ ...form, validade: e.target.value })} /></Campo>
              <Campo rotulo="Custo (R$)"><Entrada inputMode="decimal" value={form.custo} onChange={(e) => setForm({ ...form, custo: e.target.value })} /></Campo>
              <Campo rotulo="Fornecedor"><Entrada value={form.fornecedor} onChange={(e) => setForm({ ...form, fornecedor: e.target.value })} /></Campo>
            </div>
            <Campo rotulo="Chave / serial" dica={editandoId ? 'Deixe em branco para manter a chave atual. Fica criptografada.' : 'Fica criptografada no banco.'}>
              <Entrada autoComplete="off" value={form.chave} onChange={(e) => setForm({ ...form, chave: e.target.value })} />
            </Campo>
            <Campo rotulo="Observações">
              <textarea rows={2} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={form.observacoes} onChange={(e) => setForm({ ...form, observacoes: e.target.value })} />
            </Campo>
            <Alerta>{erro}</Alerta>
            <div className="flex justify-end gap-2">
              <Botao type="button" variante="secundario" onClick={() => setForm(null)}>Cancelar</Botao>
              <Botao type="submit">Salvar</Botao>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
