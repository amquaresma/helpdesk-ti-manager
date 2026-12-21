import { BellRing, CheckCircle2, Eye, Megaphone, Pin, Plus } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { dataHora, relativo } from '../componentes/chamados';
import Markdown from '../componentes/Markdown';
import { Alerta, Botao, Cabecalho, Campo, Cartao, Entrada, Selecao, Vazio } from '../componentes/ui';
import { useSessao } from '../sessao';
import { useEvento } from '../tempoReal';
import { AlcanceComunicado, ClienteArvore, ComunicadoResumo, Importancia } from '../tipos';

const IMPORTANCIA: Record<Importancia, { nome: string; cor: string }> = {
  NORMAL: { nome: 'Normal', cor: 'bg-slate-100 text-slate-600' },
  IMPORTANTE: { nome: 'Importante', cor: 'bg-blue-100 text-blue-700' },
  URGENTE: { nome: 'Urgente', cor: 'bg-amber-100 text-amber-800' },
};

const ALCANCE: Record<AlcanceComunicado, string> = {
  TODOS: 'Todos',
  EQUIPE_TI: 'Equipe de TI',
  CLIENTE: 'Organização',
  UNIDADE: 'Unidade',
  SETOR: 'Setor',
};

function SeloImportancia({ valor }: { valor: Importancia }) {
  if (valor === 'NORMAL') return null;
  return <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${IMPORTANCIA[valor].cor}`}>{IMPORTANCIA[valor].nome}</span>;
}

function podePublicar(perfil?: string) {
  return perfil === 'ADMIN' || perfil === 'GESTOR_TI' || perfil === 'GESTOR';
}

// ---------------------------------------------------------------------
// Lista
// ---------------------------------------------------------------------

export function Comunicados() {
  const { usuario } = useSessao();
  const [dados, setDados] = useState<{ recebidos: ComunicadoResumo[]; gerenciados: ComunicadoResumo[] } | null>(null);
  const [aba, setAba] = useState<'recebidos' | 'publicados'>('recebidos');
  const carregar = useCallback(() => {
    api<typeof dados>('/comunicados').then(setDados).catch(() => {});
  }, []);
  useEffect(carregar, [carregar]);
  useEvento('comunicados:alterados', carregar, true);
  const publica = podePublicar(usuario?.perfil);

  const lista = aba === 'recebidos' ? dados?.recebidos : dados?.gerenciados;
  return (
    <div className="mx-auto max-w-4xl">
      <Cabecalho
        titulo="Comunicados"
        descricao="Avisos oficiais da organização"
        acoes={
          publica && (
            <Link to="/comunicados/novo">
              <Botao>
                <Plus size={16} /> Novo comunicado
              </Botao>
            </Link>
          )
        }
      />
      {publica && (
        <div className="mb-4 flex gap-1 border-b border-slate-200">
          {(['recebidos', 'publicados'] as const).map((a) => (
            <button
              key={a}
              onClick={() => setAba(a)}
              className={`-mb-px border-b-2 px-4 py-2 text-sm ${aba === a ? 'border-primaria font-medium text-primaria' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
            >
              {a === 'recebidos' ? 'Recebidos' : 'Publicados'}
            </button>
          ))}
        </div>
      )}
      <Cartao>
        {!lista ? null : !lista.length ? (
          <Vazio>{aba === 'recebidos' ? 'Nenhum comunicado para você.' : 'Nenhum comunicado publicado ainda.'}</Vazio>
        ) : (
          <ul className="divide-y divide-slate-100">
            {lista.map((c) => (
              <li key={c.id}>
                <Link to={`/comunicados/${c.id}`} className={`flex items-start gap-3 px-5 py-4 hover:bg-slate-50 ${c.expirado || c.cancelado ? 'opacity-60' : ''}`}>
                  <Megaphone size={18} className={`mt-0.5 shrink-0 ${aba === 'recebidos' && !c.lidoEm ? 'text-primaria' : 'text-slate-300'}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {c.fixado && <Pin size={14} className="text-slate-400" />}
                      <p className={`text-sm ${aba === 'recebidos' && !c.lidoEm ? 'font-semibold text-slate-900' : 'text-slate-800'}`}>{c.titulo}</p>
                      <SeloImportancia valor={c.importancia} />
                      {c.cancelado && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">Cancelado</span>}
                      {c.expirado && !c.cancelado && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">Expirado</span>}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {c.autorNome} · {relativo(c.publicadoEm)}
                      {aba === 'publicados' && ` · para ${ALCANCE[c.alcance].toLowerCase()}`}
                    </p>
                  </div>
                  <div className="shrink-0 text-right text-xs">
                    {aba === 'recebidos' ? (
                      c.exigeConfirmacao ? (
                        c.confirmadoEm ? (
                          <span className="flex items-center gap-1 text-emerald-600"><CheckCircle2 size={14} /> Confirmado</span>
                        ) : (
                          <span className="font-medium text-amber-700">Confirmar leitura</span>
                        )
                      ) : c.lidoEm ? (
                        <span className="text-slate-400">Lido</span>
                      ) : (
                        <span className="font-medium text-primaria">Novo</span>
                      )
                    ) : (
                      <span className="text-slate-600">
                        {c.exigeConfirmacao ? `${c.confirmados}/${c.total} confirmaram` : `${c.lidos}/${c.total} leram`}
                      </span>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}

// ---------------------------------------------------------------------
// Detalhe
// ---------------------------------------------------------------------

interface Detalhe extends ComunicadoResumo {
  conteudo: string;
  autor: { id: string; nome: string; cargo: string | null } | null;
  cliente: { nome: string } | null;
  unidade: { nome: string } | null;
  setor: { nome: string } | null;
  souDestinatario: boolean;
  gerencia: boolean;
}
interface Leitura {
  id: string;
  nome: string;
  email: string;
  cargo: string | null;
  setor: string | null;
  lidoEm: string | null;
  confirmadoEm: string | null;
}

export function Comunicado() {
  const { id } = useParams();
  const [c, setC] = useState<Detalhe | null>(null);
  const [leituras, setLeituras] = useState<Leitura[] | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');

  const carregar = useCallback(async () => {
    try {
      const d = await api<Detalhe>(`/comunicados/${id}`);
      setC(d);
      window.dispatchEvent(new Event('comunicado:lido'));
      if (d.gerencia) setLeituras(await api<Leitura[]>(`/comunicados/${id}/leituras`));
    } catch (e) {
      setErro((e as Error).message);
    }
  }, [id]);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  useEvento<{ id: string }>('comunicados:alterados', (d) => (!d || d.id === id) && void carregar(), true);

  async function confirmar() {
    await api(`/comunicados/${id}/confirmar`, { metodo: 'POST' });
    await carregar();
  }
  async function lembrar() {
    const r = await api<{ lembrados: number }>(`/comunicados/${id}/lembrar`, { metodo: 'POST' });
    setAviso(r.lembrados ? `Lembrete enviado para ${r.lembrados} pessoa(s).` : 'Todo mundo já leu.');
  }
  async function cancelar() {
    if (!confirm('Cancelar este comunicado? Ele some para quem recebeu.')) return;
    await api(`/comunicados/${id}/cancelar`, { metodo: 'POST' });
    await carregar();
  }

  if (erro) return <Alerta>{erro}</Alerta>;
  if (!c) return null;
  const publico =
    c.alcance === 'SETOR' ? `Setor ${c.setor?.nome}` : c.alcance === 'UNIDADE' ? `Unidade ${c.unidade?.nome}` : c.alcance === 'CLIENTE' ? (c.cliente?.nome ?? 'Organização') : ALCANCE[c.alcance];
  const lidos = leituras?.filter((l) => l.lidoEm).length ?? 0;
  const confirmados = leituras?.filter((l) => l.confirmadoEm).length ?? 0;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link to="/comunicados" className="text-sm text-slate-500 hover:text-slate-700">← Comunicados</Link>
      <Cartao className="p-6">
        <div className="flex flex-wrap items-center gap-2">
          <SeloImportancia valor={c.importancia} />
          {c.cancelado && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">Cancelado</span>}
          {c.expirado && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">Expirado</span>}
        </div>
        <h1 className="mt-2 text-xl font-semibold text-slate-900">{c.titulo}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {c.autor?.nome}
          {c.autor?.cargo && ` · ${c.autor.cargo}`} · {dataHora(c.publicadoEm)} · Para: {publico}
          {c.expiraEm && ` · Vale até ${dataHora(c.expiraEm)}`}
        </p>
        <div className="mt-5 border-t border-slate-100 pt-5">
          <Markdown texto={c.conteudo} />
        </div>
        {c.souDestinatario && c.exigeConfirmacao && !c.cancelado && (
          <div className="mt-6 flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 p-4">
            {c.confirmadoEm ? (
              <p className="flex items-center gap-2 text-sm text-emerald-700">
                <CheckCircle2 size={18} /> Você confirmou a leitura em {dataHora(c.confirmadoEm)}.
              </p>
            ) : (
              <>
                <p className="flex-1 text-sm text-slate-700">Este comunicado pede que você confirme que leu.</p>
                <Botao onClick={confirmar}>
                  <CheckCircle2 size={16} /> Li e estou ciente
                </Botao>
              </>
            )}
          </div>
        )}
      </Cartao>

      {c.gerencia && leituras && (
        <Cartao>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="font-semibold text-slate-900">Quem leu</h2>
              <p className="text-sm text-slate-500">
                {lidos} de {leituras.length} leram{c.exigeConfirmacao && ` · ${confirmados} confirmaram`}
              </p>
            </div>
            {!c.cancelado && (
              <div className="flex gap-2">
                <Botao variante="secundario" onClick={lembrar}>
                  <BellRing size={16} /> Lembrar quem falta
                </Botao>
                <Botao variante="perigo" onClick={cancelar}>Cancelar</Botao>
              </div>
            )}
          </div>
          {aviso && <p className="px-5 pt-3 text-sm text-emerald-700">{aviso}</p>}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2 font-medium">Pessoa</th>
                  <th className="px-5 py-2 font-medium">Setor</th>
                  <th className="px-5 py-2 font-medium">Leu</th>
                  {c.exigeConfirmacao && <th className="px-5 py-2 font-medium">Confirmou</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leituras.map((l) => (
                  <tr key={l.id}>
                    <td className="px-5 py-2">
                      <p className="text-slate-800">{l.nome}</p>
                      <p className="text-xs text-slate-500">{l.email}</p>
                    </td>
                    <td className="px-5 py-2 text-slate-600">{l.setor ?? '—'}</td>
                    <td className="px-5 py-2">{l.lidoEm ? <span className="flex items-center gap-1 text-slate-600"><Eye size={14} /> {dataHora(l.lidoEm)}</span> : <span className="text-slate-400">Ainda não</span>}</td>
                    {c.exigeConfirmacao && (
                      <td className="px-5 py-2">{l.confirmadoEm ? <span className="text-emerald-700">{dataHora(l.confirmadoEm)}</span> : <span className="text-amber-700">Pendente</span>}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Cartao>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
// Novo comunicado
// ---------------------------------------------------------------------

export function NovoComunicado() {
  const { usuario, config } = useSessao();
  const navegar = useNavigate();
  const gestor = usuario?.perfil === 'GESTOR';
  const msp = config?.modo === 'MSP';
  const [titulo, setTitulo] = useState('');
  const [conteudo, setConteudo] = useState('');
  const [previa, setPrevia] = useState(false);
  const [importancia, setImportancia] = useState<Importancia>('NORMAL');
  const [alcance, setAlcance] = useState<AlcanceComunicado>(gestor ? 'CLIENTE' : 'TODOS');
  const [clienteId, setClienteId] = useState('');
  const [unidadeId, setUnidadeId] = useState('');
  const [setorId, setSetorId] = useState('');
  const [exigeConfirmacao, setExigeConfirmacao] = useState(false);
  const [fixado, setFixado] = useState(false);
  const [expiraEm, setExpiraEm] = useState('');
  const [arvore, setArvore] = useState<ClienteArvore[]>([]);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    api<ClienteArvore[]>('/organizacao/arvore').then(setArvore).catch(() => {});
  }, []);

  const unidades = useMemo(() => arvore.filter((c) => !msp || !clienteId || c.id === clienteId).flatMap((c) => c.unidades.filter((u) => u.ativo)), [arvore, msp, clienteId]);
  const setores = useMemo(() => unidades.flatMap((u) => u.setores.filter((s) => s.ativo).map((s) => ({ ...s, unidade: u.nome }))), [unidades]);

  if (!podePublicar(usuario?.perfil)) return <Alerta>Você não pode publicar comunicados.</Alerta>;

  async function publicar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      const c = await api<{ id: string }>('/comunicados', {
        metodo: 'POST',
        corpo: {
          titulo,
          conteudo,
          importancia,
          alcance,
          ...(alcance === 'CLIENTE' && clienteId && { clienteId }),
          ...(alcance === 'UNIDADE' && { unidadeId }),
          ...(alcance === 'SETOR' && { setorId }),
          exigeConfirmacao,
          fixado,
          ...(expiraEm && { expiraEm: new Date(`${expiraEm}T23:59:59`).toISOString() }),
        },
      });
      navegar(`/comunicados/${c.id}`);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  const opcoes: AlcanceComunicado[] = gestor ? ['CLIENTE', 'UNIDADE', 'SETOR'] : ['TODOS', 'EQUIPE_TI', 'CLIENTE', 'UNIDADE', 'SETOR'];

  return (
    <div className="mx-auto max-w-3xl">
      <Cabecalho titulo="Novo comunicado" descricao="Todo mundo do público escolhido recebe no sino (e por e-mail, se estiver ligado)" />
      <Cartao className="p-6">
        <form onSubmit={publicar} className="space-y-5">
          <Campo rotulo="Título">
            <Entrada required minLength={3} maxLength={160} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Troca de senhas na sexta-feira" />
          </Campo>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-sm font-medium text-slate-700">Texto</span>
              <button type="button" onClick={() => setPrevia((p) => !p)} className="text-xs text-primaria">
                {previa ? 'Editar' : 'Ver como fica'}
              </button>
            </div>
            {previa ? (
              <div className="min-h-40 rounded-lg border border-slate-200 p-4"><Markdown texto={conteudo || '_Nada escrito ainda_'} /></div>
            ) : (
              <textarea
                required
                rows={10}
                maxLength={20000}
                value={conteudo}
                onChange={(e) => setConteudo(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-primaria focus:ring-2 focus:ring-primaria/20"
                placeholder={'Aceita formatação simples: **negrito**, listas com "- ", títulos com "## "'}
              />
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Para quem">
              <Selecao value={alcance} onChange={(e) => setAlcance(e.target.value as AlcanceComunicado)}>
                {opcoes.map((a) => (
                  <option key={a} value={a}>
                    {a === 'CLIENTE' ? (gestor ? 'Minha organização' : msp ? 'Um cliente' : 'Toda a organização') : ALCANCE[a]}
                  </option>
                ))}
              </Selecao>
            </Campo>
            {alcance === 'CLIENTE' && msp && !gestor && (
              <Campo rotulo="Cliente">
                <Selecao required value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
                  <option value="">Escolha…</option>
                  {arvore.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </Selecao>
              </Campo>
            )}
            {alcance === 'UNIDADE' && (
              <Campo rotulo="Unidade">
                <Selecao required value={unidadeId} onChange={(e) => setUnidadeId(e.target.value)}>
                  <option value="">Escolha…</option>
                  {unidades.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
                </Selecao>
              </Campo>
            )}
            {alcance === 'SETOR' && (
              <Campo rotulo="Setor">
                <Selecao required value={setorId} onChange={(e) => setSetorId(e.target.value)}>
                  <option value="">Escolha…</option>
                  {setores.map((s) => <option key={s.id} value={s.id}>{s.nome} ({s.unidade})</option>)}
                </Selecao>
              </Campo>
            )}
            <Campo rotulo="Importância">
              <Selecao value={importancia} onChange={(e) => setImportancia(e.target.value as Importancia)}>
                {(Object.keys(IMPORTANCIA) as Importancia[]).map((i) => <option key={i} value={i}>{IMPORTANCIA[i].nome}</option>)}
              </Selecao>
            </Campo>
            <Campo rotulo="Vale até (opcional)" dica="Depois disso sai dos avisos, mas fica no histórico">
              <Entrada type="date" value={expiraEm} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setExpiraEm(e.target.value)} />
            </Campo>
          </div>
          <div className="space-y-2">
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={exigeConfirmacao} onChange={(e) => setExigeConfirmacao(e.target.checked)} className="mt-0.5" />
              <span>
                <span className="font-medium">Pedir confirmação de leitura</span>
                <span className="block text-xs text-slate-500">Fica um aviso no topo até a pessoa clicar em “Li e estou ciente”. Você vê quem confirmou.</span>
              </span>
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={fixado} onChange={(e) => setFixado(e.target.checked)} />
              <span className="font-medium">Fixar no topo da lista</span>
            </label>
          </div>
          <Alerta>{erro}</Alerta>
          <div className="flex justify-end gap-2">
            <Link to="/comunicados"><Botao type="button" variante="secundario">Cancelar</Botao></Link>
            <Botao type="submit" disabled={enviando}>{enviando ? 'Publicando…' : 'Publicar'}</Botao>
          </div>
        </form>
      </Cartao>
    </div>
  );
}
