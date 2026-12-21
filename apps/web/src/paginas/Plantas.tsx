import { DoorOpen, ImageUp, Map as MapaIcone, Monitor, Move, Plus, Trash2, X } from 'lucide-react';
import { FormEvent, PointerEvent as PE, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, baixarBlob, lerToken, LIMITE_ARQUIVO } from '../api';
import { Alerta, Botao, Cabecalho, Campo, Cartao, Entrada, Modal, Selecao, Vazio } from '../componentes/ui';
import { useSessao } from '../sessao';
import { ClienteArvore, codigoAtivo, EQUIPE_TI } from '../tipos';

interface PlantaResumo {
  id: string;
  nome: string;
  ordem: number;
  unidadeId: string;
  unidade: string;
  largura: number;
  altura: number;
  marcadores: number;
  chamadosAbertos: number;
}
interface Marcador {
  id: string;
  x: number;
  y: number;
  sala: { id: string; nome: string; andar: string | null; setor: string | null } | null;
  ativo: { id: string; codigo: number; tipo: string; marca: string | null; modelo: string | null; status: string; hostname?: string | null; patrimonio?: string | null } | null;
  chamadosAbertos: { abertos: number; criticos: number };
}
interface PlantaDetalhe {
  id: string;
  nome: string;
  ordem: number;
  largura: number;
  altura: number;
  unidade: { id: string; nome: string };
  podeEditar: boolean;
  marcadores: Marcador[];
}

/** POST multipart com um arquivo no campo "imagem" e outros campos. */
async function enviarPlanta<T>(caminho: string, imagem: File | null, campos: Record<string, string> = {}): Promise<T> {
  const form = new FormData();
  Object.entries(campos).forEach(([k, v]) => form.append(k, v));
  if (imagem) form.append('imagem', imagem);
  const r = await fetch(`/api${caminho}`, { method: 'POST', headers: { Authorization: `Bearer ${lerToken()}` }, body: form });
  const dados = await r.json().catch(() => null);
  if (!r.ok) throw new Error(r.status === 413 ? 'Imagem grande demais (máximo 10 MB)' : Array.isArray(dados?.message) ? dados.message.join(' · ') : (dados?.message ?? 'Erro ao enviar'));
  return dados as T;
}

const nomeMarcador = (m: Marcador) => (m.sala ? m.sala.nome : m.ativo ? `${m.ativo.tipo} ${codigoAtivo(m.ativo.codigo)}` : '');

// ---------------------------------------------------------------------
// Lista
// ---------------------------------------------------------------------

export function Plantas() {
  const { usuario } = useSessao();
  const ti = !!usuario && EQUIPE_TI.includes(usuario.perfil);
  const navegar = useNavigate();
  const [lista, setLista] = useState<PlantaResumo[] | null>(null);
  const [nova, setNova] = useState(false);
  useEffect(() => {
    api<PlantaResumo[]>('/plantas').then(setLista).catch(() => {});
  }, []);
  const porUnidade = useMemo(() => {
    const m = new Map<string, PlantaResumo[]>();
    lista?.forEach((p) => m.set(p.unidade, [...(m.get(p.unidade) ?? []), p]));
    return [...m.entries()];
  }, [lista]);
  return (
    <div className="mx-auto max-w-5xl">
      <Cabecalho titulo="Plantas" descricao="Onde ficam as salas e os equipamentos, e onde há chamado em aberto"
        acoes={ti && <Botao onClick={() => setNova(true)}><Plus size={16} /> Nova planta</Botao>} />
      {!lista ? null : !lista.length ? (
        <Cartao><Vazio>{ti ? 'Envie a imagem da planta de um andar (PNG, JPG ou WebP) e marque salas e equipamentos.' : 'Nenhuma planta cadastrada ainda.'}</Vazio></Cartao>
      ) : (
        <div className="space-y-5">
          {porUnidade.map(([unidade, plantas]) => (
            <div key={unidade}>
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">{unidade}</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {plantas.map((p) => (
                  <Link key={p.id} to={`/plantas/${p.id}`} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-primaria">
                    <MapaIcone size={22} className="text-slate-500" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-slate-900">{p.nome}</p>
                      <p className="text-xs text-slate-500">{p.marcadores} ponto(s) marcado(s)</p>
                    </div>
                    {p.chamadosAbertos > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">{p.chamadosAbertos} em aberto</span>}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {nova && <FormPlanta aoFechar={() => setNova(false)} aoSalvar={(id) => navegar(`/plantas/${id}?editar=1`)} />}
    </div>
  );
}

function FormPlanta({ planta, aoFechar, aoSalvar }: { planta?: PlantaDetalhe; aoFechar: () => void; aoSalvar: (id: string) => void }) {
  const [arvore, setArvore] = useState<ClienteArvore[]>([]);
  const [unidadeId, setUnidadeId] = useState(planta?.unidade.id ?? '');
  const [nome, setNome] = useState(planta?.nome ?? '');
  const [ordem, setOrdem] = useState(String(planta?.ordem ?? 0));
  const [imagem, setImagem] = useState<File | null>(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [carregou, setCarregou] = useState(false);
  useEffect(() => {
    api<ClienteArvore[]>('/organizacao/arvore').then(setArvore).catch(() => {}).finally(() => setCarregou(true));
  }, []);
  const unidades = arvore.flatMap((c) => c.unidades.filter((u) => u.ativo).map((u) => ({ ...u, cliente: c.principal ? null : c.nome })));

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    if (imagem && imagem.size > LIMITE_ARQUIVO) return setErro('Imagem grande demais (máximo 10 MB)');
    setEnviando(true);
    try {
      if (planta) {
        await api(`/plantas/${planta.id}`, { metodo: 'PATCH', corpo: { nome, ordem: Number(ordem) || 0, unidadeId } });
        if (imagem) await enviarPlanta(`/plantas/${planta.id}/imagem`, imagem);
        aoSalvar(planta.id);
      } else {
        const p = await enviarPlanta<{ id: string }>('/plantas', imagem, { unidadeId, nome, ordem: String(Number(ordem) || 0) });
        aoSalvar(p.id);
      }
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }
  return (
    <Modal titulo={planta ? 'Editar planta' : 'Nova planta'} aberto aoFechar={aoFechar}>
      <form onSubmit={salvar} className="space-y-4">
        {carregou && !unidades.length && (
          <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">
            Cadastre primeiro uma unidade (prédio ou endereço) em <Link to="/organizacao" className="underline">Organização</Link>.
          </p>
        )}
        <Campo rotulo="Unidade">
          <Selecao required value={unidadeId} onChange={(e) => setUnidadeId(e.target.value)}>
            <option value="">Escolha…</option>
            {unidades.map((u) => <option key={u.id} value={u.id}>{u.cliente ? `${u.cliente} · ` : ''}{u.nome}</option>)}
          </Selecao>
        </Campo>
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2"><Campo rotulo="Nome"><Entrada required maxLength={80} placeholder="3º andar" value={nome} onChange={(e) => setNome(e.target.value)} /></Campo></div>
          <Campo rotulo="Ordem" dica="Térreo 0, 1º andar 1…"><Entrada type="number" min={0} max={999} value={ordem} onChange={(e) => setOrdem(e.target.value)} /></Campo>
        </div>
        <Campo rotulo={planta ? 'Trocar imagem (opcional)' : 'Imagem da planta'} dica="PNG, JPG ou WebP, até 10 MB. Os pontos marcados continuam no lugar.">
          <input type="file" accept="image/png,image/jpeg,image/webp" required={!planta} onChange={(e) => setImagem(e.target.files?.[0] ?? null)} className="block w-full text-sm" />
        </Campo>
        <Alerta>{erro}</Alerta>
        <div className="flex justify-end gap-2">
          <Botao type="button" variante="secundario" onClick={aoFechar}>Cancelar</Botao>
          <Botao type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Salvar'}</Botao>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Planta aberta
// ---------------------------------------------------------------------

export function Planta() {
  const { id } = useParams();
  const { usuario } = useSessao();
  const gestao = usuario?.perfil === 'ADMIN' || usuario?.perfil === 'GESTOR_TI';
  const navegar = useNavigate();
  const [busca, setBusca] = useSearchParams();
  const [p, setP] = useState<PlantaDetalhe | null>(null);
  const [irmas, setIrmas] = useState<PlantaResumo[]>([]);
  const [url, setUrl] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const [selecionado, setSelecionado] = useState<string | null>(busca.get('marcador'));
  const [editando, setEditando] = useState(busca.get('editar') === '1');
  const [colocando, setColocando] = useState<{ salaId?: string; ativoId?: string; rotulo: string } | null>(null);
  const [escolhendo, setEscolhendo] = useState(false);
  const [editandoPlanta, setEditandoPlanta] = useState(false);
  const [arrastando, setArrastando] = useState<{ id: string; x: number; y: number } | null>(null);
  const area = useRef<HTMLDivElement>(null);

  const carregar = useCallback(() => {
    api<PlantaDetalhe>(`/plantas/${id}`).then(setP).catch((e) => setErro(e.message));
  }, [id]);
  useEffect(carregar, [carregar]);
  useEffect(() => {
    let u: string | null = null;
    setUrl(null);
    baixarBlob(`/plantas/${id}/imagem`).then((b) => setUrl((u = URL.createObjectURL(b)))).catch(() => setErro('Não foi possível carregar a imagem'));
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [id, p?.largura, p?.altura]);
  useEffect(() => {
    if (!p) return;
    api<PlantaResumo[]>('/plantas').then((l) => setIrmas(l.filter((x) => x.unidadeId === p.unidade.id))).catch(() => {});
  }, [p?.unidade.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Posição relativa (0..1) do ponteiro dentro da imagem. */
  function posicao(e: { clientX: number; clientY: number }) {
    const r = area.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  }

  async function clicarNaPlanta(e: React.MouseEvent) {
    if (!colocando) return setSelecionado(null);
    const { x, y } = posicao(e);
    try {
      const d = await api<PlantaDetalhe>(`/plantas/${id}/marcadores`, { metodo: 'POST', corpo: { ...(colocando.salaId ? { salaId: colocando.salaId } : { ativoId: colocando.ativoId }), x, y } });
      setP(d);
      setColocando(null);
    } catch (err) {
      setErro((err as Error).message);
    }
  }

  function iniciarArraste(e: PE, m: Marcador) {
    if (!editando) return;
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setArrastando({ id: m.id, x: m.x, y: m.y });
  }
  function mover(e: PE) {
    if (arrastando) setArrastando({ ...arrastando, ...posicao(e) });
  }
  async function soltar() {
    if (!arrastando) return;
    const a = arrastando;
    setArrastando(null);
    setP((atual) => atual && { ...atual, marcadores: atual.marcadores.map((m) => (m.id === a.id ? { ...m, x: a.x, y: a.y } : m)) });
    await api(`/plantas/marcadores/${a.id}`, { metodo: 'PATCH', corpo: { x: a.x, y: a.y } }).catch((err) => setErro(err.message));
  }

  async function remover(m: Marcador) {
    setP(await api<PlantaDetalhe>(`/plantas/marcadores/${m.id}`, { metodo: 'DELETE' }));
    setSelecionado(null);
  }
  async function excluir() {
    if (!p || !confirm(`Excluir a planta "${p.nome}" e os pontos marcados nela?`)) return;
    await api(`/plantas/${p.id}`, { metodo: 'DELETE' });
    navegar('/plantas');
  }

  if (erro && !p) return <Alerta>{erro}</Alerta>;
  if (!p) return null;
  const sel = p.marcadores.find((m) => m.id === selecionado) ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/plantas" className="text-sm text-slate-500 hover:text-slate-700">← Plantas</Link>
          <h1 className="text-xl font-semibold text-slate-900">{p.unidade.nome} · {p.nome}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {irmas.length > 1 && (
            <Selecao value={p.id} onChange={(e) => navegar(`/plantas/${e.target.value}`)} aria-label="Outro andar">
              {irmas.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
            </Selecao>
          )}
          {p.podeEditar && (
            <Botao variante={editando ? 'primario' : 'secundario'} onClick={() => { setEditando(!editando); setColocando(null); if (busca.has('editar')) setBusca({}, { replace: true }); }}>
              <Move size={16} /> {editando ? 'Concluir edição' : 'Editar pontos'}
            </Botao>
          )}
          {p.podeEditar && <Botao variante="secundario" onClick={() => setEditandoPlanta(true)}><ImageUp size={16} /> Planta</Botao>}
          {gestao && <Botao variante="perigo" onClick={excluir}><Trash2 size={16} /></Botao>}
        </div>
      </div>

      {editando && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900">
          {colocando ? (
            <>Clique na planta onde fica <span className="font-semibold">{colocando.rotulo}</span>. <button onClick={() => setColocando(null)} className="underline">Cancelar</button></>
          ) : (
            <>Arraste os pontos para ajustar. <Botao className="ml-auto" onClick={() => setEscolhendo(true)}><Plus size={16} /> Marcar sala ou equipamento</Botao></>
          )}
        </div>
      )}
      <Alerta>{erro}</Alerta>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <Cartao className="min-w-0 flex-1 overflow-auto p-2">
          <div
            ref={area}
            className={`relative mx-auto select-none ${colocando ? 'cursor-crosshair' : ''}`}
            style={{ aspectRatio: `${p.largura} / ${p.altura}`, maxWidth: p.largura }}
            onClick={clicarNaPlanta}
            onPointerMove={mover}
            onPointerUp={soltar}
          >
            {url ? <img src={url} alt={`Planta ${p.nome}`} className="h-full w-full rounded-lg object-contain" draggable={false} /> : <div className="h-full w-full animate-pulse rounded-lg bg-slate-100" />}
            {p.marcadores.map((m) => {
              const pos = arrastando?.id === m.id ? arrastando : m;
              const ativo = m.id === selecionado;
              const cor = m.chamadosAbertos.criticos ? 'bg-red-600 text-white' : m.chamadosAbertos.abertos ? 'bg-amber-500 text-white' : m.sala ? 'bg-white text-slate-700' : 'bg-slate-700 text-white';
              return (
                <button
                  key={m.id}
                  onClick={(e) => { e.stopPropagation(); if (!colocando) setSelecionado(m.id); }}
                  onPointerDown={(e) => iniciarArraste(e, m)}
                  title={`${nomeMarcador(m)}${m.chamadosAbertos.abertos ? ` · ${m.chamadosAbertos.abertos} chamado(s) em aberto` : ''}`}
                  className={`absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-slate-300 px-1.5 py-0.5 text-[11px] font-medium shadow-sm transition ${cor} ${ativo ? 'z-10 scale-125 ring-2 ring-primaria ring-offset-1' : ''} ${editando ? 'cursor-grab active:cursor-grabbing' : 'hover:scale-110'}`}
                  style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%`, touchAction: 'none' }}
                >
                  {m.sala ? <DoorOpen size={12} /> : <Monitor size={12} />}
                  <span className={m.sala ? '' : 'hidden sm:inline'}>{m.sala ? m.sala.nome : codigoAtivo(m.ativo!.codigo)}</span>
                  {m.chamadosAbertos.abertos > 0 && <span className="rounded-full bg-white/30 px-1">{m.chamadosAbertos.abertos}</span>}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex flex-wrap gap-4 px-2 text-xs text-slate-500">
            <span className="flex items-center gap-1.5"><DoorOpen size={13} /> Sala</span>
            <span className="flex items-center gap-1.5"><Monitor size={13} /> Equipamento</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-amber-500" /> Chamado em aberto</span>
            <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-red-600" /> Crítico ou alto</span>
          </div>
        </Cartao>

        {sel && (
          <Cartao className="w-full shrink-0 p-4 lg:w-72">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-500">{sel.sala ? 'Sala' : 'Equipamento'}</p>
                <p className="font-semibold text-slate-900">{nomeMarcador(sel)}</p>
              </div>
              <button onClick={() => setSelecionado(null)} className="text-slate-500 hover:text-slate-600" aria-label="Fechar"><X size={16} /></button>
            </div>
            <div className="mt-2 space-y-1 text-sm text-slate-600">
              {sel.sala && <p>{[sel.sala.setor, sel.sala.andar && `andar ${sel.sala.andar}`].filter(Boolean).join(' · ')}</p>}
              {sel.ativo && <p>{[sel.ativo.marca, sel.ativo.modelo].filter(Boolean).join(' ') || '—'}{sel.ativo.hostname && ` · ${sel.ativo.hostname}`}</p>}
              <p className={sel.chamadosAbertos.abertos ? 'font-medium text-amber-700' : ''}>
                {sel.chamadosAbertos.abertos ? `${sel.chamadosAbertos.abertos} chamado(s) em aberto` : 'Nenhum chamado em aberto'}
              </p>
            </div>
            <div className="mt-4 flex flex-col gap-2">
              {sel.ativo && <Link to={`/chamados/novo?ativo=${sel.ativo.id}`}><Botao className="w-full">Abrir chamado para este equipamento</Botao></Link>}
              {sel.ativo && <Link to={`/patrimonio/${sel.ativo.id}`}><Botao variante="secundario" className="w-full">Ficha do equipamento</Botao></Link>}
              {sel.sala && <Link to="/chamados/novo"><Botao className="w-full">Abrir chamado</Botao></Link>}
              {editando && <Botao variante="perigo" onClick={() => remover(sel)}><Trash2 size={16} /> Tirar da planta</Botao>}
            </div>
          </Cartao>
        )}
      </div>

      {escolhendo && <EscolherPonto plantaId={p.id} jaMarcados={p.marcadores} aoFechar={() => setEscolhendo(false)} aoEscolher={(c) => { setColocando(c); setEscolhendo(false); }} />}
      {editandoPlanta && <FormPlanta planta={p} aoFechar={() => setEditandoPlanta(false)} aoSalvar={() => { setEditandoPlanta(false); carregar(); }} />}
    </div>
  );
}

function EscolherPonto({ plantaId, jaMarcados, aoFechar, aoEscolher }: {
  plantaId: string;
  jaMarcados: Marcador[];
  aoFechar: () => void;
  aoEscolher: (c: { salaId?: string; ativoId?: string; rotulo: string }) => void;
}) {
  const [busca, setBusca] = useState('');
  const [tipo, setTipo] = useState<'salas' | 'ativos'>('ativos');
  const [opcoes, setOpcoes] = useState<{ salas: { id: string; nome: string; setor: string; unidade: string }[]; ativos: { id: string; codigo: number; tipo: string; marca: string | null; modelo: string | null }[] }>({ salas: [], ativos: [] });
  useEffect(() => {
    const t = setTimeout(() => api<typeof opcoes>(`/plantas/${plantaId}/opcoes?busca=${encodeURIComponent(busca)}`).then(setOpcoes).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [busca, plantaId]);
  const marcadas = new Set(jaMarcados.flatMap((m) => [m.sala?.id, m.ativo?.id].filter(Boolean) as string[]));
  return (
    <Modal titulo="O que marcar na planta" aberto aoFechar={aoFechar}>
      <div className="mb-3 flex gap-1">
        {(['ativos', 'salas'] as const).map((t) => (
          <button key={t} onClick={() => setTipo(t)} className={`rounded-lg px-3 py-1.5 text-sm ${tipo === t ? 'bg-primaria text-white' : 'bg-slate-100 text-slate-700'}`}>
            {t === 'ativos' ? 'Equipamento' : 'Sala'}
          </button>
        ))}
      </div>
      <Entrada placeholder={tipo === 'ativos' ? 'Código, tipo, modelo, hostname…' : 'Nome da sala ou setor'} value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
      <ul className="mt-3 max-h-72 divide-y divide-slate-100 overflow-y-auto text-sm">
        {tipo === 'ativos'
          ? opcoes.ativos.map((a) => (
              <li key={a.id}>
                <button onClick={() => aoEscolher({ ativoId: a.id, rotulo: `${a.tipo} ${codigoAtivo(a.codigo)}` })} className="flex w-full items-center justify-between px-2 py-2 text-left hover:bg-slate-50">
                  <span><span className="text-slate-500">{codigoAtivo(a.codigo)}</span> {a.tipo} {[a.marca, a.modelo].filter(Boolean).join(' ')}</span>
                  {marcadas.has(a.id) && <span className="text-xs text-slate-500">nesta planta (move)</span>}
                </button>
              </li>
            ))
          : opcoes.salas.map((s) => (
              <li key={s.id}>
                <button onClick={() => aoEscolher({ salaId: s.id, rotulo: s.nome })} className="flex w-full items-center justify-between px-2 py-2 text-left hover:bg-slate-50">
                  <span>{s.nome} <span className="text-slate-500">· {s.setor} · {s.unidade}</span></span>
                  {marcadas.has(s.id) && <span className="text-xs text-slate-500">nesta planta (move)</span>}
                </button>
              </li>
            ))}
        {!(tipo === 'ativos' ? opcoes.ativos : opcoes.salas).length && <li className="py-6 text-center text-slate-500">Nada encontrado</li>}
      </ul>
      <p className="mt-3 text-xs text-slate-500">Cada sala/equipamento fica em um lugar só: marcar de novo muda de posição (inclusive de andar).</p>
    </Modal>
  );
}

/** Para a ficha do equipamento: link "Ver na planta" se ele estiver marcado. */
export function LinkNaPlanta({ ativoId }: { ativoId: string }) {
  const [destino, setDestino] = useState<{ plantaId: string | null; marcadorId: string | null } | null>(null);
  useEffect(() => {
    api<{ plantaId: string | null; marcadorId: string | null }>(`/plantas/localizar?ativo=${ativoId}`).then(setDestino).catch(() => {});
  }, [ativoId]);
  if (!destino?.plantaId) return null;
  return (
    <Link to={`/plantas/${destino.plantaId}?marcador=${destino.marcadorId}`} className="inline-flex items-center gap-1 text-sm text-primaria hover:underline">
      <MapaIcone size={15} /> Ver na planta
    </Link>
  );
}

