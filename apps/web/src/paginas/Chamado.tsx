import { ArrowLeft, BookOpen, Lock, MapPin, Monitor, Package, RefreshCcw, Siren, Star, User, X } from 'lucide-react';
import { FormEvent, ReactNode, useCallback, useEffect, useState } from 'react';
import { useEvento, useTempoReal } from '../tempoReal';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api, enviarArquivos } from '../api';
import { ListaAnexos, SeletorArquivos } from '../componentes/anexos';
import { ChecklistPreventiva, EscalacoesChamado, HorasDoChamado } from '../componentes/chamadoGestao';
import { dataHora, PrazoSla, relativo, SeloCriticidade, SeloStatusChamado } from '../componentes/chamados';
import { Alerta, Botao, Cartao, Entrada, Modal, Selecao } from '../componentes/ui';
import { useSessao } from '../sessao';
import {
  ArtigoResumo,
  AtivoResumo,
  codigoAtivo,
  descricaoAtivo,
  ItemEstoque,
  Categoria,
  ChamadoDetalhe,
  Criticidade,
  CRITICIDADES,
  EQUIPE_TI,
  Interacao,
  MembroEquipe,
  NOMES_REINICIAR,
  STATUS_ABERTOS,
  STATUS_INCIDENTE,
  STATUS_CHAMADO,
  StatusChamado,
} from '../tipos';

const classeTexto =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-primaria focus:ring-2 focus:ring-primaria/20';

/** Ações que pedem um texto antes de mudar o status. */
const ACOES_COM_TEXTO: Partial<Record<StatusChamado, { titulo: string; rotulo: string; botao: string }>> = {
  AGUARDANDO_SOLICITANTE: { titulo: 'Pedir informação ao solicitante', rotulo: 'O que você precisa saber?', botao: 'Enviar pedido' },
  RESOLVIDO: { titulo: 'Resolver chamado', rotulo: 'Descreva a solução aplicada', botao: 'Marcar como resolvido' },
  CANCELADO: { titulo: 'Cancelar chamado', rotulo: 'Motivo do cancelamento', botao: 'Cancelar chamado' },
};

export default function Chamado() {
  const { id } = useParams();
  const { usuario } = useSessao();
  const local = useLocation();
  const ti = !!usuario && EQUIPE_TI.includes(usuario.perfil);
  const gestorTi = usuario?.perfil === 'ADMIN' || usuario?.perfil === 'GESTOR_TI';

  const [c, setC] = useState<ChamadoDetalhe | null>(null);
  const [erroCarga, setErroCarga] = useState('');
  const [erro, setErro] = useState((local.state as { avisoAnexo?: string } | null)?.avisoAnexo ?? '');
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [diasFechamento, setDiasFechamento] = useState(0);
  const [equipe, setEquipe] = useState<MembroEquipe[]>([]);

  // resposta
  const [texto, setTexto] = useState('');
  const [interna, setInterna] = useState(false);
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);

  // modal de ação com texto
  const [acao, setAcao] = useState<{ status: StatusChamado; titulo: string; rotulo: string; botao: string } | null>(null);
  const [textoAcao, setTextoAcao] = useState('');

  // avaliação
  const [nota, setNota] = useState(0);
  const [comentarioNota, setComentarioNota] = useState('');

  // equipamento e peças (Fase 3)
  const [buscaAtivo, setBuscaAtivo] = useState('');
  const [ativosAchados, setAtivosAchados] = useState<AtivoResumo[]>([]);
  const [pecas, setPecas] = useState<{ id: string; quantidade: number; criadoEm: string; item: { id: string; nome: string; unidade: string }; usuario: { nome: string } | null }[]>([]);
  const [itensEstoque, setItensEstoque] = useState<ItemEstoque[]>([]);
  const [peca, setPeca] = useState({ itemId: '', quantidade: '1' });

  // procedimentos
  const [buscaArtigo, setBuscaArtigo] = useState('');
  const [artigosEncontrados, setArtigosEncontrados] = useState<ArtigoResumo[]>([]);

  const carregar = useCallback(
    () =>
      api<ChamadoDetalhe>(`/chamados/${id}`)
        .then(setC)
        .catch((e) => setErroCarga(e.message)),
    [id],
  );

  // Ao vivo: qualquer mudança no chamado (comentário, status, peça…) recarrega a tela
  const { socket, conectado } = useTempoReal();
  useEffect(() => {
    carregar();
  }, [carregar]);
  useEffect(() => {
    if (!socket || !conectado) return;
    socket.emit('chamado:acompanhar', id);
    carregar(); // pega o que mudou enquanto estava desconectado
    return () => {
      socket.emit('chamado:sair', id);
    };
  }, [socket, conectado, id, carregar]);
  useEvento<{ id: string }>('chamado:atualizado', (d) => d?.id === id && carregar());

  useEffect(() => {
    api<{ fecharResolvidosAposDias: number }>('/integracoes/chamados').then((r) => setDiasFechamento(r.fecharResolvidosAposDias)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!ti) return;
    api<Categoria[]>('/categorias').then(setCategorias);
    api<MembroEquipe[]>('/usuarios/disponibilidade').then(setEquipe);
    api<ItemEstoque[]>('/estoque').then(setItensEstoque).catch(() => {});
  }, [ti]);

  const carregarPecas = useCallback(() => {
    if (ti) api<typeof pecas>(`/estoque/chamado/${id}`).then(setPecas).catch(() => {});
  }, [ti, id]);
  useEffect(() => {
    carregarPecas();
  }, [carregarPecas]);

  useEffect(() => {
    if (!ti || buscaAtivo.trim().length < 2) return setAtivosAchados([]);
    const t = setTimeout(() => api<{ itens: AtivoResumo[] }>(`/ativos?busca=${encodeURIComponent(buscaAtivo)}`).then((r) => setAtivosAchados(r.itens.slice(0, 8))), 250);
    return () => clearTimeout(t);
  }, [buscaAtivo, ti]);

  async function usarPeca(e: FormEvent) {
    e.preventDefault();
    if (!peca.itemId) return;
    const ok = await executar(() => api(`/estoque/${peca.itemId}/movimentar`, { metodo: 'POST', corpo: { tipo: 'SAIDA', quantidade: Number(peca.quantidade), chamadoId: id } }));
    if (ok) {
      setPeca({ itemId: '', quantidade: '1' });
      carregarPecas();
      api<ItemEstoque[]>('/estoque').then(setItensEstoque).catch(() => {});
    }
  }

  useEffect(() => {
    if (!ti || buscaArtigo.trim().length < 2) return setArtigosEncontrados([]);
    const t = setTimeout(() => api<ArtigoResumo[]>(`/artigos?busca=${encodeURIComponent(buscaArtigo)}`).then(setArtigosEncontrados), 300);
    return () => clearTimeout(t);
  }, [buscaArtigo, ti]);

  async function executar(fn: () => Promise<unknown>) {
    setErro('');
    try {
      const r = await fn();
      if (r && typeof r === 'object' && 'interacoes' in r) setC(r as ChamadoDetalhe);
      else await carregar();
      return true;
    } catch (e) {
      setErro((e as Error).message);
      return false;
    }
  }

  async function responder(e: FormEvent) {
    e.preventDefault();
    if (!texto.trim() && arquivos.length === 0) return;
    setEnviando(true);
    await executar(async () => {
      let interacaoId: string | undefined;
      if (texto.trim()) {
        const i = await api<{ id: string }>(`/chamados/${id}/comentarios`, { metodo: 'POST', corpo: { texto, interna } });
        interacaoId = i.id;
      }
      if (arquivos.length) await enviarArquivos(`/chamados/${id}/anexos`, arquivos, interacaoId ? { interacaoId } : {});
      setTexto('');
      setArquivos([]);
      setInterna(false);
    });
    setEnviando(false);
  }

  const mudarStatus = (status: StatusChamado, txt?: string) =>
    executar(() => api(`/chamados/${id}/status`, { metodo: 'POST', corpo: { status, texto: txt } }));

  if (erroCarga) return <Alerta>{erroCarga}</Alerta>;
  if (!c) return <p className="text-sm text-slate-500">Carregando…</p>;

  const dono = c.solicitanteId === usuario?.id;
  const aberto = STATUS_ABERTOS.includes(c.status);
  const encerrado = c.status === 'FECHADO' || c.status === 'CANCELADO';
  const anexosDoChamado = c.anexos.filter((a) => !a.interacaoId);
  const anexosPorInteracao = (iid: string) => c.anexos.filter((a) => a.interacaoId === iid);

  return (
    <>
      <Link to="/chamados" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
        <ArrowLeft size={15} /> Chamados
      </Link>

      <div className="mb-6">
        <div className="flex flex-wrap items-center gap-2">
          <SeloStatusChamado valor={c.status} />
          <SeloCriticidade valor={c.criticidade} />
          <PrazoSla criadoEm={c.criadoEm} prazo={c.prazoSolucao} status={c.status} resolvidoEm={c.resolvidoEm} />
        </div>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">
          <span className="text-slate-500">#{c.numero}</span> {c.titulo}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Aberto por {c.solicitante.nome} {relativo(c.criadoEm)} · {dataHora(c.criadoEm)}
        </p>
      </div>

      {c.incidente && (
        <Link
          to={`/incidentes/${c.incidente.id}`}
          className="mb-4 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 hover:brightness-95"
        >
          <Siren size={18} className="shrink-0 text-red-600" />
          <span className="flex-1">
            Este chamado faz parte do incidente <span className="font-semibold">{c.incidente.titulo}</span> ({STATUS_INCIDENTE[c.incidente.status].nome.toLowerCase()}).
            {c.incidente.status !== 'RESOLVIDO' && ' As atualizações aparecem aqui.'}
          </span>
          <span className="font-medium">Ver incidente</span>
        </Link>
      )}
      {ti && !c.incidente && STATUS_ABERTOS.includes(c.status) && <LigarAIncidente chamadoId={c.id} aoLigar={carregar} />}

      {erro && <div className="mb-4"><Alerta>{erro}</Alerta></div>}

      {/* Avisos para quem abriu o chamado */}
      {dono && c.status === 'AGUARDANDO_SOLICITANTE' && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          A TI precisa de uma informação sua para continuar. Responda no campo de mensagem abaixo.
        </div>
      )}
      {dono && c.status === 'RESOLVIDO' && (
        <Cartao className="mb-4 border-emerald-200 p-5">
          <p className="font-medium text-slate-900">A TI marcou este chamado como resolvido. O problema foi resolvido?</p>
          {diasFechamento > 0 && c.resolvidoEm && (
            <p className="mt-1 text-xs text-slate-500">
              Sem resposta, ele fecha sozinho em {dataHora(new Date(new Date(c.resolvidoEm).getTime() + diasFechamento * 864e5).toISOString())}.
            </p>
          )}
          <div className="mt-3 flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" onClick={() => setNota(n)} aria-label={`${n} estrelas`}>
                <Star size={26} className={n <= nota ? 'fill-amber-400 text-amber-400' : 'text-slate-300'} />
              </button>
            ))}
            <span className="ml-2 text-sm text-slate-500">{nota ? `${nota} de 5` : 'Avalie o atendimento'}</span>
          </div>
          <Entrada className="mt-3" placeholder="Comentário (opcional)" value={comentarioNota} onChange={(e) => setComentarioNota(e.target.value)} />
          <div className="mt-3 flex flex-wrap gap-2">
            <Botao disabled={!nota} onClick={() => executar(() => api(`/chamados/${id}/avaliacao`, { metodo: 'POST', corpo: { nota, comentario: comentarioNota || undefined } }))}>
              Sim, confirmar e fechar
            </Botao>
            <Botao variante="secundario" onClick={() => setAcao({ status: 'EM_ATENDIMENTO', titulo: 'Reabrir chamado', rotulo: 'O que ainda não está funcionando?', botao: 'Reabrir' })}>
              Não, ainda tem problema
            </Botao>
          </div>
        </Cartao>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Descrição */}
          <Cartao className="space-y-4 p-5">
            <p className="whitespace-pre-wrap text-sm text-slate-700">{c.descricao}</p>
            {c.observacoes && (
              <div className="rounded-lg bg-slate-50 p-3 text-sm">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Observações</p>
                <p className="mt-1 whitespace-pre-wrap text-slate-700">{c.observacoes}</p>
              </div>
            )}
            <p className="text-sm text-slate-600">
              <RefreshCcw size={14} className="mr-1 inline text-slate-500" />
              Já tentou reiniciar: <strong>{NOMES_REINICIAR[c.tentouReiniciar]}</strong>
            </p>
            <ListaAnexos anexos={anexosDoChamado} />
          </Cartao>

          <ChecklistPreventiva c={c} aberto={aberto} executar={executar} />

          {/* Linha do tempo */}
          <div>
            <h2 className="mb-3 font-semibold text-slate-900">Histórico</h2>
            <ol className="space-y-3">
              {c.interacoes.map((i) => (
                <ItemLinhaDoTempo key={i.id} i={i} anexos={<ListaAnexos anexos={anexosPorInteracao(i.id)} />} />
              ))}
            </ol>
          </div>

          {/* Resposta */}
          {encerrado ? (
            <p className="rounded-lg bg-slate-100 p-4 text-center text-sm text-slate-500">Este chamado foi encerrado.</p>
          ) : (
            <Cartao className={`p-4 ${interna ? 'border-amber-300 bg-amber-50/40' : ''}`}>
              <form onSubmit={responder} className="space-y-3">
                <textarea
                  aria-label="Mensagem"
                  rows={3}
                  className={classeTexto}
                  placeholder={interna ? 'Nota interna — só a equipe de TI vê' : 'Escreva uma mensagem…'}
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <SeletorArquivos arquivos={arquivos} aoMudar={setArquivos} rotulo="Anexar" />
                    {ti && (
                      <label className="inline-flex items-center gap-1.5 text-sm text-slate-600">
                        <input type="checkbox" checked={interna} onChange={(e) => setInterna(e.target.checked)} />
                        <Lock size={14} /> Nota interna
                      </label>
                    )}
                  </div>
                  <Botao type="submit" disabled={enviando || (!texto.trim() && arquivos.length === 0)}>
                    {enviando ? 'Enviando…' : 'Enviar'}
                  </Botao>
                </div>
              </form>
            </Cartao>
          )}
        </div>

        {/* Lateral */}
        <aside className="space-y-4">
          {ti && !encerrado && (
            <Cartao className="space-y-2 p-4">
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">Ações</p>
              {aberto && c.tecnicoId !== usuario?.id && (
                <Botao className="w-full" onClick={() => executar(() => api(`/chamados/${id}/assumir`, { metodo: 'POST' }))}>
                  Assumir chamado
                </Botao>
              )}
              {c.status === 'AGUARDANDO_SOLICITANTE' && (
                <Botao variante="secundario" className="w-full" onClick={() => mudarStatus('EM_ATENDIMENTO')}>Retomar atendimento</Botao>
              )}
              {aberto && (
                <>
                  {c.status !== 'AGUARDANDO_SOLICITANTE' && (
                    <Botao variante="secundario" className="w-full" onClick={() => setAcao({ status: 'AGUARDANDO_SOLICITANTE', ...ACOES_COM_TEXTO.AGUARDANDO_SOLICITANTE! })}>
                      Pedir informação
                    </Botao>
                  )}
                  <Botao variante="secundario" className="w-full" onClick={() => setAcao({ status: 'RESOLVIDO', ...ACOES_COM_TEXTO.RESOLVIDO! })}>
                    Resolver
                  </Botao>
                  <Botao variante="perigo" className="w-full" onClick={() => setAcao({ status: 'CANCELADO', ...ACOES_COM_TEXTO.CANCELADO! })}>
                    Cancelar
                  </Botao>
                </>
              )}
              {c.status === 'RESOLVIDO' && (
                <>
                  <Botao variante="secundario" className="w-full" onClick={() => setAcao({ status: 'EM_ATENDIMENTO', titulo: 'Reabrir chamado', rotulo: 'Por que está reabrindo?', botao: 'Reabrir' })}>
                    Reabrir
                  </Botao>
                  <Botao variante="secundario" className="w-full" onClick={() => mudarStatus('FECHADO')}>Fechar sem avaliação</Botao>
                </>
              )}
            </Cartao>
          )}

          {!ti && dono && (c.status === 'ABERTO' || c.status === 'AGUARDANDO_SOLICITANTE') && (
            <Botao variante="perigo" className="w-full" onClick={() => setAcao({ status: 'CANCELADO', titulo: 'Cancelar chamado', rotulo: 'Por que está cancelando?', botao: 'Cancelar chamado' })}>
              Cancelar meu chamado
            </Botao>
          )}

          <Cartao className="divide-y divide-slate-100 text-sm">
            <Linha rotulo="Solicitante">
              <p className="flex items-center gap-1.5 font-medium text-slate-900"><User size={14} className="text-slate-500" /> {c.solicitante.nome}</p>
              <p className="text-xs text-slate-500">{[c.solicitante.cargo, c.solicitante.email, c.solicitante.telefone].filter(Boolean).join(' · ')}</p>
            </Linha>
            {(c.setor || c.sala) && (
              <Linha rotulo="Local">
                <p className="flex items-center gap-1.5 text-slate-700">
                  <MapPin size={14} className="text-slate-500" />
                  {[c.setor?.unidade.nome, c.setor?.nome, c.sala?.nome].filter(Boolean).join(' · ')}
                </p>
              </Linha>
            )}
            {!c.cliente.principal && <Linha rotulo="Cliente"><p className="text-slate-700">{c.cliente.nome}</p></Linha>}
            <Linha rotulo="Técnico">
              {gestorTi && aberto ? (
                <Selecao aria-label="Técnico" value={c.tecnicoId ?? ''} onChange={(e) => e.target.value && executar(() => api(`/chamados/${id}/atribuir`, { metodo: 'POST', corpo: { tecnicoId: e.target.value } }))}>
                  <option value="">Ninguém ainda</option>
                  {equipe.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                </Selecao>
              ) : (
                <p className="text-slate-700">{c.tecnico?.nome ?? 'Aguardando um técnico'}</p>
              )}
            </Linha>
            <Linha rotulo="Criticidade">
              {ti && !encerrado ? (
                <Selecao aria-label="Criticidade" value={c.criticidade} onChange={(e) => executar(() => api(`/chamados/${id}`, { metodo: 'PATCH', corpo: { criticidade: e.target.value } }))}>
                  {(Object.keys(CRITICIDADES) as Criticidade[]).map((k) => <option key={k} value={k}>{CRITICIDADES[k].nome}</option>)}
                </Selecao>
              ) : (
                <SeloCriticidade valor={c.criticidade} />
              )}
            </Linha>
            <Linha rotulo="Categoria">
              {ti && !encerrado ? (
                <Selecao aria-label="Categoria" value={c.categoria?.id ?? ''} onChange={(e) => executar(() => api(`/chamados/${id}`, { metodo: 'PATCH', corpo: { categoriaId: e.target.value || null } }))}>
                  <option value="">Sem categoria</option>
                  {categorias.map((k) => <option key={k.id} value={k.id}>{k.nome}</option>)}
                </Selecao>
              ) : (
                <p className="text-slate-700">{c.categoria?.nome ?? '—'}</p>
              )}
            </Linha>
            <Linha rotulo="Prazos (SLA)">
              <p className={`text-xs ${!c.primeiraRespostaEm && new Date(c.prazoResposta) < new Date() ? 'text-red-600' : 'text-slate-600'}`}>
                Resposta até {dataHora(c.prazoResposta)}
                {c.primeiraRespostaEm && <span className="text-emerald-700"> · respondido {dataHora(c.primeiraRespostaEm)}</span>}
              </p>
              <p className="text-xs text-slate-600">Solução até {dataHora(c.prazoSolucao)}</p>
            </Linha>
            {c.avaliacaoNota && (
              <Linha rotulo="Avaliação">
                <p className="text-amber-500">{'★'.repeat(c.avaliacaoNota)}<span className="text-slate-300">{'★'.repeat(5 - c.avaliacaoNota)}</span></p>
                {c.avaliacaoComentario && <p className="text-xs text-slate-600">"{c.avaliacaoComentario}"</p>}
              </Linha>
            )}
          </Cartao>

          {(c.ativo || (ti && !encerrado)) && (
            <Cartao className="p-4">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500"><Monitor size={13} /> Equipamento</p>
              {c.ativo ? (
                <div className="flex items-start justify-between gap-2">
                  <div className="text-sm">
                    {ti || dono ? (
                      <Link to={`/patrimonio/${c.ativo.id}`} className="font-medium text-primaria hover:underline">{codigoAtivo(c.ativo.codigo)} {descricaoAtivo(c.ativo)}</Link>
                    ) : (
                      <p className="font-medium text-slate-800">{codigoAtivo(c.ativo.codigo)} {descricaoAtivo(c.ativo)}</p>
                    )}
                    <p className="text-xs text-slate-500">{[c.ativo.patrimonio && `Patr. ${c.ativo.patrimonio}`, c.ativo.numeroSerie && `S/N ${c.ativo.numeroSerie}`, c.ativo.hostname].filter(Boolean).join(' · ')}</p>
                  </div>
                  {ti && !encerrado && (
                    <button onClick={() => executar(() => api(`/chamados/${id}`, { metodo: 'PATCH', corpo: { ativoId: null } }))} className="text-slate-300 hover:text-red-500" aria-label="Desligar equipamento">
                      <X size={14} />
                    </button>
                  )}
                </div>
              ) : (
                <div className="relative">
                  <Entrada aria-label="Ligar equipamento" placeholder="Ligar equipamento (AT-12, série…)" value={buscaAtivo} onChange={(e) => setBuscaAtivo(e.target.value)} />
                  {ativosAchados.length > 0 && (
                    <ul className="absolute z-10 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                      {ativosAchados.map((a) => (
                        <li key={a.id}>
                          <button
                            className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
                            onClick={async () => {
                              await executar(() => api(`/chamados/${id}`, { metodo: 'PATCH', corpo: { ativoId: a.id } }));
                              setBuscaAtivo('');
                            }}
                          >
                            <span className="font-mono text-xs text-slate-500">{codigoAtivo(a.codigo)}</span> {descricaoAtivo(a)}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </Cartao>
          )}

          {ti && (pecas.length > 0 || !encerrado) && (
            <Cartao className="p-4">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500"><Package size={13} /> Peças usadas</p>
              {pecas.length > 0 && (
                <ul className="mb-3 space-y-1 text-sm">
                  {pecas.map((p) => (
                    <li key={p.id} className="flex justify-between gap-2">
                      <Link to={`/estoque/${p.item.id}`} className="text-slate-800 hover:text-primaria">{Math.abs(p.quantidade)} {p.item.unidade} · {p.item.nome}</Link>
                      <span className="text-xs text-slate-500">{p.usuario?.nome.split(' ')[0]}</span>
                    </li>
                  ))}
                </ul>
              )}
              {!encerrado && (
                <form onSubmit={usarPeca} className="space-y-2">
                  <Selecao aria-label="Peça do estoque" value={peca.itemId} onChange={(e) => setPeca({ ...peca, itemId: e.target.value })}>
                    <option value="">Usar peça do estoque…</option>
                    {itensEstoque.map((i) => (
                      <option key={i.id} value={i.id} disabled={i.quantidade === 0}>{i.nome} ({i.quantidade} {i.unidade})</option>
                    ))}
                  </Selecao>
                  {peca.itemId && (
                    <div className="flex gap-2">
                      <Entrada type="number" aria-label="Quantidade" min={1} value={peca.quantidade} onChange={(e) => setPeca({ ...peca, quantidade: e.target.value })} className="w-20" />
                      <Botao type="submit" className="flex-1">Dar baixa</Botao>
                    </div>
                  )}
                </form>
              )}
            </Cartao>
          )}

          {ti && <EscalacoesChamado c={c} aberto={aberto} executar={executar} />}
          {ti && <HorasDoChamado c={c} recarregar={carregar} />}

          {(c.artigos.length > 0 || ti) && (
            <Cartao className="p-4">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
                <BookOpen size={13} /> Procedimentos usados
              </p>
              <ul className="space-y-1">
                {c.artigos.map(({ artigo }) => (
                  <li key={artigo.id} className="flex items-start justify-between gap-2">
                    <Link to={`/armario/${artigo.id}`} className="text-sm text-primaria hover:underline">{artigo.titulo}</Link>
                    {ti && (
                      <button onClick={() => executar(() => api(`/chamados/${id}/artigos/${artigo.id}`, { metodo: 'DELETE' }))} className="text-slate-300 hover:text-red-500" aria-label="Desvincular">
                        <X size={14} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {ti && (
                <div className="relative mt-2">
                  <Entrada aria-label="Vincular procedimento" placeholder="Vincular procedimento…" value={buscaArtigo} onChange={(e) => setBuscaArtigo(e.target.value)} />
                  {artigosEncontrados.length > 0 && (
                    <ul className="absolute z-10 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                      {artigosEncontrados.map((a) => (
                        <li key={a.id}>
                          <button
                            className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
                            onClick={async () => {
                              await executar(() => api(`/chamados/${id}/artigos`, { metodo: 'POST', corpo: { artigoId: a.id } }));
                              setBuscaArtigo('');
                            }}
                          >
                            {a.titulo}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </Cartao>
          )}
        </aside>
      </div>

      <Modal titulo={acao?.titulo ?? ''} aberto={!!acao} aoFechar={() => setAcao(null)}>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!acao) return;
            if (await mudarStatus(acao.status, textoAcao)) {
              setAcao(null);
              setTextoAcao('');
            }
          }}
        >
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">{acao?.rotulo}</span>
            <textarea required rows={4} className={classeTexto} value={textoAcao} onChange={(e) => setTextoAcao(e.target.value)} autoFocus />
          </label>
          <Alerta>{erro}</Alerta>
          <div className="flex justify-end gap-2">
            <Botao type="button" variante="secundario" onClick={() => setAcao(null)}>Voltar</Botao>
            <Botao type="submit" variante={acao?.status === 'CANCELADO' ? 'perigo' : 'primario'}>{acao?.botao}</Botao>
          </div>
        </form>
      </Modal>
    </>
  );
}

function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="space-y-1 px-4 py-3">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{rotulo}</p>
      {children}
    </div>
  );
}

function ItemLinhaDoTempo({ i, anexos }: { i: Interacao; anexos: ReactNode }) {
  if (i.tipo === 'COMENTARIO' || i.tipo === 'NOTA_INTERNA') {
    const ehTi = i.autor && EQUIPE_TI.includes(i.autor.perfil);
    const nota = i.tipo === 'NOTA_INTERNA';
    return (
      <li className={`rounded-xl border p-4 ${nota ? 'border-amber-200 bg-amber-50' : ehTi ? 'border-primaria/20 bg-primaria/5' : 'border-slate-200 bg-white'}`}>
        <p className="mb-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className="font-medium text-slate-800">{i.autor?.nome ?? 'Sistema'}</span>
          {ehTi && !nota && <span className="rounded bg-primaria/10 px-1.5 py-0.5 text-[10px] font-medium uppercase text-primaria">TI</span>}
          {nota && <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-amber-800"><Lock size={10} /> nota interna</span>}
          <span title={dataHora(i.criadoEm)}>{relativo(i.criadoEm)}</span>
        </p>
        {i.texto && <p className="whitespace-pre-wrap text-sm text-slate-700">{i.texto}</p>}
        <div className="mt-2">{anexos}</div>
      </li>
    );
  }
  // eventos (status, atribuição, sistema)
  const frase = i.dados?.frase ?? i.texto;
  return (
    <li className="px-1">
      <p className="text-xs leading-6 text-slate-500">
        <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-slate-300 align-middle" />
        {frase}{' '}
        {i.tipo === 'STATUS' && i.dados?.para && STATUS_CHAMADO[i.dados.para] && <SeloStatusChamado valor={i.dados.para} />}{' '}
        <span title={dataHora(i.criadoEm)} className="whitespace-nowrap">· {relativo(i.criadoEm)}</span>
      </p>
      {i.tipo === 'STATUS' && i.texto && (
        <p className="ml-3.5 mt-1 whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700">{i.texto}</p>
      )}
      <div className="ml-3.5 mt-1">{anexos}</div>
    </li>
  );
}


/** TI: problema que afeta mais gente? Liga o chamado a um incidente em andamento. */
function LigarAIncidente({ chamadoId, aoLigar }: { chamadoId: string; aoLigar: () => void }) {
  const [ativos, setAtivos] = useState<{ id: string; titulo: string }[]>([]);
  const [escolhido, setEscolhido] = useState('');
  useEffect(() => {
    api<{ id: string; titulo: string }[]>('/incidentes/ativos').then(setAtivos).catch(() => {});
  }, []);
  if (!ativos.length) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <Siren size={16} className="text-slate-500" />
      <span className="text-slate-600">É o mesmo problema de um incidente em andamento?</span>
      <select value={escolhido} onChange={(e) => setEscolhido(e.target.value)} className="min-w-0 flex-1 rounded-md border border-slate-200 px-2 py-1">
        <option value="">Escolha o incidente…</option>
        {ativos.map((i) => <option key={i.id} value={i.id}>{i.titulo}</option>)}
      </select>
      <button
        disabled={!escolhido}
        onClick={async () => {
          await api(`/incidentes/${escolhido}/chamados`, { metodo: 'POST', corpo: { chamadoIds: [chamadoId] } });
          aoLigar();
        }}
        className="rounded-md bg-primaria px-3 py-1 font-medium text-white disabled:opacity-40"
      >
        Ligar
      </button>
    </div>
  );
}
