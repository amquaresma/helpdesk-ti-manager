import { BookOpen, Lightbulb, Monitor, X } from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, enviarArquivos } from '../api';
import { SeletorArquivos } from '../componentes/anexos';
import { Alerta, Botao, Cabecalho, Campo, Cartao, Entrada, Selecao } from '../componentes/ui';
import { useSessao } from '../sessao';
import {
  AtivoResumo,
  Categoria,
  codigoAtivo,
  descricaoAtivo,
  ChamadoDetalhe,
  ClienteArvore,
  Criticidade,
  CRITICIDADES,
  EQUIPE_TI,
  NOMES_REINICIAR,
  STATUS_INCIDENTE,
  StatusIncidente,
  TentouReiniciar,
  Usuario,
} from '../tipos';

const classeTexto =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-primaria focus:ring-2 focus:ring-primaria/20';

export default function NovoChamado() {
  const { usuario, config } = useSessao();
  const navegar = useNavigate();
  const ti = !!usuario && EQUIPE_TI.includes(usuario.perfil);
  const msp = config?.modo === 'MSP';
  const [params] = useSearchParams();

  // Equipamento: vem da etiqueta QR / ficha (?ativo=...) ou é escolhido aqui
  const [ativo, setAtivo] = useState<{ id: string; rotulo: string } | null>(
    params.get('ativo') ? { id: params.get('ativo')!, rotulo: params.get('desc') ?? 'Equipamento selecionado' } : null,
  );
  const [meusEquipamentos, setMeusEquipamentos] = useState<AtivoResumo[]>([]);
  const [buscaAtivo, setBuscaAtivo] = useState('');
  const [achados, setAchados] = useState<AtivoResumo[]>([]);

  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [arvore, setArvore] = useState<ClienteArvore[]>([]);
  const [pessoas, setPessoas] = useState<Usuario[]>([]);
  const [sugestoes, setSugestoes] = useState<{ id: string; titulo: string; resumo: string | null }[]>([]);

  const [form, setForm] = useState({
    titulo: '',
    descricao: '',
    categoriaId: '',
    criticidade: 'MEDIA' as Criticidade,
    tentouReiniciar: '' as TentouReiniciar | '',
    salaId: '',
    observacoes: '',
    solicitanteId: '',
    clienteId: '',
  });
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    api<Categoria[]>('/categorias').then(setCategorias);
    api<ClienteArvore[]>('/organizacao/arvore').then(setArvore);
    if (ti) api<Usuario[]>('/usuarios?ativo=true').then(setPessoas);
    else api<{ itens: AtivoResumo[] }>('/ativos').then((r) => setMeusEquipamentos(r.itens)).catch(() => {});
  }, [ti]);

  useEffect(() => {
    if (!ti || buscaAtivo.trim().length < 2) return setAchados([]);
    const t = setTimeout(() => api<{ itens: AtivoResumo[] }>(`/ativos?busca=${encodeURIComponent(buscaAtivo)}`).then((r) => setAchados(r.itens.slice(0, 8))), 250);
    return () => clearTimeout(t);
  }, [buscaAtivo, ti]);

  // Sugestões do armário digital enquanto a pessoa descreve o problema
  useEffect(() => {
    const texto = `${form.titulo} ${form.descricao.slice(0, 300)}`.trim();
    if (texto.length < 4) return setSugestoes([]);
    const t = setTimeout(() => {
      const p = new URLSearchParams({ texto });
      if (form.categoriaId) p.set('categoriaId', form.categoriaId);
      api<typeof sugestoes>(`/artigos/sugestoes?${p}`).then(setSugestoes).catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [form.titulo, form.descricao, form.categoriaId]);

  // Cliente efetivo (para filtrar as salas)
  const solicitante = form.solicitanteId ? pessoas.find((p) => p.id === form.solicitanteId) : usuario;
  const clienteId = solicitante?.clienteId ?? (msp ? form.clienteId : arvore[0]?.id);
  const salas = useMemo(
    () =>
      arvore
        .filter((c) => !clienteId || c.id === clienteId)
        .flatMap((c) => c.unidades.flatMap((u) => u.setores.flatMap((s) => s.salas.map((sala) => ({ id: sala.id, rotulo: `${u.nome} · ${s.nome} · ${sala.nome}` }))))),
    [arvore, clienteId],
  );
  const localPadrao = [solicitante?.setor?.nome, solicitante?.sala?.nome].filter(Boolean).join(' · ');

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!form.tentouReiniciar) return setErro('Responda se já tentou reiniciar o equipamento ou sistema');
    setErro('');
    setEnviando(true);
    try {
      const chamado = await api<ChamadoDetalhe>('/chamados', {
        metodo: 'POST',
        corpo: {
          titulo: form.titulo,
          descricao: form.descricao,
          criticidade: form.criticidade,
          tentouReiniciar: form.tentouReiniciar,
          categoriaId: form.categoriaId || undefined,
          salaId: form.salaId || undefined,
          observacoes: form.observacoes || undefined,
          solicitanteId: form.solicitanteId || undefined,
          clienteId: form.clienteId || undefined,
          ativoId: ativo?.id,
        },
      });
      let avisoAnexo = '';
      if (arquivos.length) {
        try {
          await enviarArquivos(`/chamados/${chamado.id}/anexos`, arquivos);
        } catch (e) {
          avisoAnexo = `O chamado foi aberto, mas os anexos falharam: ${(e as Error).message}`;
        }
      }
      navegar(`/chamados/${chamado.id}`, { state: { avisoAnexo } });
    } catch (e) {
      setErro((e as Error).message);
      setEnviando(false);
    }
  }

  const atualizar = (campo: keyof typeof form, valor: string) => setForm((f) => ({ ...f, [campo]: valor }));

  return (
    <>
      <Cabecalho titulo="Abrir chamado" descricao="Quanto mais detalhes, mais rápido a TI resolve." />
      {!ti && <IncidentesConhecidos />}
      <form onSubmit={enviar} className="grid gap-6 lg:grid-cols-3">
        <Cartao className="space-y-5 p-6 lg:col-span-2">
          {ti && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Solicitante" dica="A equipe de TI pode abrir em nome de outra pessoa">
                <Selecao value={form.solicitanteId} onChange={(e) => setForm({ ...form, solicitanteId: e.target.value, salaId: '' })}>
                  <option value="">Eu mesmo ({usuario?.nome})</option>
                  {pessoas.filter((p) => p.id !== usuario?.id).map((p) => (
                    <option key={p.id} value={p.id}>{p.nome}{p.cliente && msp ? ` — ${p.cliente.nome}` : ''}</option>
                  ))}
                </Selecao>
              </Campo>
              {msp && !solicitante?.clienteId && (
                <Campo rotulo="Cliente">
                  <Selecao required value={form.clienteId} onChange={(e) => setForm({ ...form, clienteId: e.target.value, salaId: '' })}>
                    <option value="">Selecione…</option>
                    {arvore.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </Selecao>
                </Campo>
              )}
            </div>
          )}

          <div>
            <span className="mb-1 flex items-center gap-1.5 text-sm font-medium text-slate-700"><Monitor size={15} /> Equipamento com problema (opcional)</span>
            {ativo ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-primaria/30 bg-primaria/5 px-3 py-2 text-sm">
                <span className="text-slate-800">{ativo.rotulo}</span>
                <button type="button" onClick={() => setAtivo(null)} className="text-slate-400 hover:text-red-500" aria-label="Remover equipamento"><X size={15} /></button>
              </div>
            ) : ti ? (
              <div className="relative">
                <Entrada placeholder="Buscar por código (AT-12), patrimônio, série, hostname…" value={buscaAtivo} onChange={(e) => setBuscaAtivo(e.target.value)} />
                {achados.length > 0 && (
                  <ul className="absolute z-10 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                    {achados.map((a) => (
                      <li key={a.id}>
                        <button
                          type="button"
                          className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
                          onClick={() => {
                            setAtivo({ id: a.id, rotulo: `${codigoAtivo(a.codigo)} ${descricaoAtivo(a)}${a.responsavel ? ` · ${a.responsavel.nome}` : ''}` });
                            setBuscaAtivo('');
                          }}
                        >
                          <span className="font-mono text-xs text-slate-400">{codigoAtivo(a.codigo)}</span> {descricaoAtivo(a)}
                          {a.responsavel && <span className="text-slate-400"> · {a.responsavel.nome}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : meusEquipamentos.length > 0 ? (
              <Selecao
                value=""
                onChange={(e) => {
                  const a = meusEquipamentos.find((x) => x.id === e.target.value);
                  if (a) setAtivo({ id: a.id, rotulo: `${codigoAtivo(a.codigo)} ${descricaoAtivo(a)}` });
                }}
              >
                <option value="">Escolha um dos seus equipamentos…</option>
                {meusEquipamentos.map((a) => <option key={a.id} value={a.id}>{codigoAtivo(a.codigo)} {descricaoAtivo(a)}{a.patrimonio ? ` (patr. ${a.patrimonio})` : ''}</option>)}
              </Selecao>
            ) : (
              <p className="text-xs text-slate-500">Nenhum equipamento sob sua responsabilidade. Se houver etiqueta QR no aparelho, escaneie para preencher.</p>
            )}
          </div>

          <Campo rotulo="Resumo do problema">
            <Entrada required minLength={5} maxLength={150} placeholder="Ex.: Impressora do RH não imprime" value={form.titulo} onChange={(e) => atualizar('titulo', e.target.value)} autoFocus />
          </Campo>

          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Categoria">
              <Selecao value={form.categoriaId} onChange={(e) => atualizar('categoriaId', e.target.value)}>
                <option value="">Não sei / outra</option>
                {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </Selecao>
            </Campo>
            <Campo rotulo="Local do problema">
              <Selecao value={form.salaId} onChange={(e) => atualizar('salaId', e.target.value)}>
                <option value="">{ativo ? 'Onde o equipamento está' : localPadrao ? `Meu local (${localPadrao})` : 'Não informado'}</option>
                {salas.map((s) => <option key={s.id} value={s.id}>{s.rotulo}</option>)}
              </Selecao>
            </Campo>
          </div>

          <div>
            <span className="mb-2 block text-sm font-medium text-slate-700">Criticidade</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {(Object.keys(CRITICIDADES) as Criticidade[]).map((c) => (
                <label
                  key={c}
                  className={`cursor-pointer rounded-lg border-2 p-3 transition ${
                    form.criticidade === c ? 'border-primaria bg-primaria/5' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <input type="radio" name="criticidade" className="sr-only" checked={form.criticidade === c} onChange={() => atualizar('criticidade', c)} />
                  <span className={`inline-flex rounded px-2 py-0.5 text-xs font-medium ${CRITICIDADES[c].classe}`}>{CRITICIDADES[c].nome}</span>
                  <p className="mt-1 text-xs text-slate-500">{CRITICIDADES[c].dica}</p>
                </label>
              ))}
            </div>
          </div>

          <Campo rotulo="Descrição detalhada">
            <textarea
              required
              minLength={10}
              rows={5}
              className={classeTexto}
              placeholder="O que aconteceu? Desde quando? Aparece alguma mensagem de erro?"
              value={form.descricao}
              onChange={(e) => atualizar('descricao', e.target.value)}
            />
          </Campo>

          <div>
            <span className="mb-2 block text-sm font-medium text-slate-700">Já tentou reiniciar o equipamento ou sistema?</span>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(NOMES_REINICIAR) as TentouReiniciar[]).map((v) => (
                <label
                  key={v}
                  className={`cursor-pointer rounded-lg border px-4 py-2 text-sm ${
                    form.tentouReiniciar === v ? 'border-primaria bg-primaria/5 font-medium text-primaria' : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <input type="radio" name="reiniciar" className="sr-only" checked={form.tentouReiniciar === v} onChange={() => atualizar('tentouReiniciar', v)} />
                  {NOMES_REINICIAR[v]}
                </label>
              ))}
            </div>
          </div>

          <Campo rotulo="Observações adicionais (opcional)">
            <textarea rows={2} className={classeTexto} value={form.observacoes} onChange={(e) => atualizar('observacoes', e.target.value)} />
          </Campo>

          <SeletorArquivos arquivos={arquivos} aoMudar={setArquivos} rotulo="Anexar fotos ou arquivos (até 10, máx. 10 MB cada)" />

          <Alerta>{erro}</Alerta>
          <div className="flex justify-end gap-2">
            <Botao type="button" variante="secundario" onClick={() => navegar(-1)}>Cancelar</Botao>
            <Botao type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Abrir chamado'}</Botao>
          </div>
        </Cartao>

        <aside className="space-y-4">
          <Cartao className="p-5">
            <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
              <Lightbulb size={16} className="text-amber-500" /> Isso pode resolver
            </p>
            {sugestoes.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                Conforme você descreve o problema, procedimentos do armário digital aparecem aqui.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {sugestoes.map((s) => (
                  <li key={s.id}>
                    <Link to={`/armario/${s.id}`} target="_blank" className="flex gap-2 rounded-lg p-2 hover:bg-slate-50">
                      <BookOpen size={15} className="mt-0.5 shrink-0 text-primaria" />
                      <span>
                        <span className="block text-sm font-medium text-slate-800">{s.titulo}</span>
                        {s.resumo && <span className="block text-xs text-slate-500">{s.resumo}</span>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
        </aside>
      </form>
    </>
  );
}

/** Antes de abrir: talvez a TI já saiba do problema (incidente em andamento). */
function IncidentesConhecidos() {
  const navegar = useNavigate();
  const [ativos, setAtivos] = useState<{ id: string; titulo: string; status: StatusIncidente }[]>([]);
  useEffect(() => {
    api<typeof ativos>('/incidentes/ativos').then(setAtivos).catch(() => {});
  }, []);
  if (!ativos.length) return null;
  return (
    <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4">
      <p className="text-sm font-medium text-red-900">A TI já está cuidando destes problemas. É um deles?</p>
      <ul className="mt-2 space-y-2">
        {ativos.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 text-red-900">
              {i.titulo} <span className="text-xs text-red-700">({STATUS_INCIDENTE[i.status].nome.toLowerCase()})</span>
            </span>
            <button
              type="button"
              onClick={async () => {
                const r = await api<{ id: string }>(`/incidentes/${i.id}/me-afeta`, { metodo: 'POST' });
                navegar(`/chamados/${r.id}`);
              }}
              className="rounded-md bg-red-600 px-3 py-1 font-medium text-white hover:bg-red-700"
            >
              Sim, isso me afeta
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-red-800">Se for outra coisa, continue abaixo.</p>
    </div>
  );
}
