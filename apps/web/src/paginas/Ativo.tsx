import {
  ArrowLeft,
  ArrowRightLeft,
  FileSignature,
  KeyRound,
  Pencil,
  PlusCircle,
  RefreshCw,
  Ticket,
  Wrench,
} from 'lucide-react';
import { FormEvent, ReactNode, useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { dataHora, SeloStatusChamado } from '../componentes/chamados';
import { Alerta, Botao, Cartao, Modal } from '../componentes/ui';
import { useSessao } from '../sessao';
import { Ativo as TAtivo, codigoAtivo, dataBr, descricaoAtivo, EQUIPE_TI, HistoricoAtivo, reais } from '../tipos';
import { SeloSituacao } from './Fornecedores';
import { Garantia, SeloAtivo } from './Patrimonio';
import { LinkNaPlanta } from './Plantas';

const ICONES: Record<HistoricoAtivo['tipo'], typeof Wrench> = {
  CADASTRO: PlusCircle,
  EDICAO: Pencil,
  TRANSFERENCIA: ArrowRightLeft,
  STATUS: RefreshCw,
  MANUTENCAO: Wrench,
  CHAMADO: Ticket,
  TERMO: FileSignature,
  LICENCA: KeyRound,
};

export default function Ativo() {
  const { id } = useParams();
  const { usuario } = useSessao();
  const ti = !!usuario && EQUIPE_TI.includes(usuario.perfil);
  const [a, setA] = useState<TAtivo | null>(null);
  const [erro, setErro] = useState('');
  const [aba, setAba] = useState<'historico' | 'chamados' | 'termos' | 'licencas'>('historico');
  const [anotando, setAnotando] = useState(false);
  const [nota, setNota] = useState('');

  const carregar = useCallback(() => api<TAtivo>(`/ativos/${id}`).then(setA).catch((e) => setErro(e.message)), [id]);
  useEffect(() => {
    carregar();
  }, [carregar]);

  async function executar(fn: () => Promise<unknown>) {
    setErro('');
    try {
      await fn();
      await carregar();
      return true;
    } catch (e) {
      setErro((e as Error).message);
      return false;
    }
  }

  async function anotar(e: FormEvent) {
    e.preventDefault();
    if (await executar(() => api(`/ativos/${id}/anotacoes`, { metodo: 'POST', corpo: { texto: nota } }))) {
      setNota('');
      setAnotando(false);
    }
  }

  if (!a) return erro ? <Alerta>{erro}</Alerta> : <p className="text-sm text-slate-500">Carregando…</p>;
  const termoPendente = a.termos.find((t) => !t.aceitoEm && !t.canceladoEm);
  const termoAceito = a.termos.find((t) => t.aceitoEm && t.usuarioId === a.responsavelId);
  const abas = [
    ...(ti ? [{ id: 'historico' as const, rotulo: `Vida útil (${a.historico.length})` }] : []),
    { id: 'chamados' as const, rotulo: `Chamados (${a.chamados.length})` },
    { id: 'termos' as const, rotulo: `Termos (${a.termos.length})` },
    ...(ti ? [{ id: 'licencas' as const, rotulo: `Licenças (${a.licencas.length})` }] : []),
  ];
  const abaAtual = abas.some((x) => x.id === aba) ? aba : abas[0].id;

  return (
    <>
      <Link to="/patrimonio" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
        <ArrowLeft size={15} /> Patrimônio
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-xs text-white">{codigoAtivo(a.codigo)}</span>
            <SeloAtivo status={a.status} />
            {a.patrimonio && <span className="text-sm text-slate-500">Patrimônio {a.patrimonio}</span>}
          </div>
          <h1 className="mt-2 text-2xl font-semibold text-slate-900">{descricaoAtivo(a)}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {a.status !== 'DESCARTADO' && (
            <Link to={`/chamados/novo?ativo=${a.id}&desc=${encodeURIComponent(`${codigoAtivo(a.codigo)} ${descricaoAtivo(a)}`)}`}>
              <Botao variante="secundario"><Ticket size={15} /> Abrir chamado</Botao>
            </Link>
          )}
          {ti && (
            <>
              <Botao variante="secundario" onClick={() => setAnotando(true)}><Wrench size={15} /> Registrar manutenção</Botao>
              <Link to={`/patrimonio/${a.id}/editar`}><Botao><Pencil size={15} /> Editar / transferir</Botao></Link>
            </>
          )}
        </div>
      </div>

      {erro && <div className="mb-4"><Alerta>{erro}</Alerta></div>}

      {termoPendente && termoPendente.usuarioId === usuario?.id && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Este equipamento está sob sua responsabilidade. Leia e aceite o termo.
          <Link to={`/termos/${termoPendente.id}`}><Botao>Ler o termo</Botao></Link>
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Cartao className="grid gap-x-6 gap-y-4 p-5 text-sm sm:grid-cols-3">
            <Info rotulo="Tipo">{a.tipo}</Info>
            <Info rotulo="Marca / modelo">{[a.marca, a.modelo].filter(Boolean).join(' ') || '—'}</Info>
            <Info rotulo="Nº de série">{a.numeroSerie ?? '—'}</Info>
            <Info rotulo="Hostname">{a.hostname ?? '—'}</Info>
            <Info rotulo="Garantia até"><Garantia data={a.garantiaAte} /></Info>
            <Info rotulo="Aquisição">{dataBr(a.dataAquisicao)}{a.valorAquisicao && ` · ${reais(a.valorAquisicao)}`}</Info>
            {ti && <Info rotulo="Fornecedor">{a.fornecedor ?? '—'}</Info>}
            {ti && <Info rotulo="Nota fiscal">{a.notaFiscal ?? '—'}</Info>}
            {a.especificacoes && <div className="sm:col-span-3"><Info rotulo="Especificações"><span className="whitespace-pre-wrap">{a.especificacoes}</span></Info></div>}
            {a.observacoes && <div className="sm:col-span-3"><Info rotulo="Observações"><span className="whitespace-pre-wrap">{a.observacoes}</span></Info></div>}
          </Cartao>

          <div>
            <div className="mb-3 flex flex-wrap gap-1 border-b border-slate-200">
              {abas.map((x) => (
                <button
                  key={x.id}
                  onClick={() => setAba(x.id)}
                  className={`-mb-px border-b-2 px-3 py-2 text-sm ${abaAtual === x.id ? 'border-primaria font-medium text-primaria' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
                >
                  {x.rotulo}
                </button>
              ))}
            </div>

            {abaAtual === 'historico' && (
              <ol className="relative space-y-4 border-l border-slate-200 pl-6">
                {a.historico.map((h) => {
                  const Icone = ICONES[h.tipo];
                  return (
                    <li key={h.id} className="relative">
                      <span className="absolute -left-[33px] flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500">
                        <Icone size={13} />
                      </span>
                      <p className="text-sm text-slate-800">{h.texto}</p>
                      <p className="text-xs text-slate-500">
                        {dataHora(h.criadoEm)}
                        {h.autor && ` · ${h.autor.nome}`}
                        {h.chamado && (
                          <>
                            {' · '}
                            <Link to={`/chamados/${h.chamado.id}`} className="text-primaria hover:underline">chamado #{h.chamado.numero}</Link>
                          </>
                        )}
                      </p>
                    </li>
                  );
                })}
              </ol>
            )}

            {abaAtual === 'chamados' && (
              <Cartao>
                {a.chamados.length === 0 ? (
                  <p className="p-5 text-sm text-slate-500">Nenhum chamado para este equipamento.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {a.chamados.map((c) => (
                      <li key={c.id}>
                        <Link to={`/chamados/${c.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50">
                          <span className="text-sm text-slate-800"><span className="text-slate-400">#{c.numero}</span> {c.titulo}</span>
                          <span className="flex items-center gap-3"><SeloStatusChamado valor={c.status} /><span className="text-xs text-slate-400">{dataHora(c.criadoEm)}</span></span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Cartao>
            )}

            {abaAtual === 'termos' && (
              <Cartao>
                {a.termos.length === 0 ? (
                  <p className="p-5 text-sm text-slate-500">Nenhum termo emitido.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {a.termos.map((t) => (
                      <li key={t.id}>
                        <Link to={`/termos/${t.id}`} className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-slate-50">
                          <span>{t.usuario?.nome} · emitido {dataHora(t.criadoEm)}</span>
                          <span className={t.aceitoEm ? 'text-emerald-700' : t.canceladoEm ? 'text-slate-400' : 'text-amber-600'}>
                            {t.aceitoEm ? `Aceito em ${dataHora(t.aceitoEm)}` : t.canceladoEm ? 'Substituído' : 'Aguardando aceite'}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Cartao>
            )}

            {abaAtual === 'licencas' && (
              <Cartao>
                {a.licencas.length === 0 ? (
                  <p className="p-5 text-sm text-slate-500">Nenhuma licença instalada. Vincule em <Link to="/licencas" className="text-primaria hover:underline">Licenças</Link>.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {a.licencas.map(({ licenca }) => (
                      <li key={licenca.id} className="flex justify-between px-4 py-3 text-sm">
                        <Link to={`/licencas?id=${licenca.id}`} className="text-primaria hover:underline">{licenca.nome}</Link>
                        <span className="text-slate-500">validade {dataBr(licenca.validade)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Cartao>
            )}
          </div>
        </div>

        <aside className="space-y-4">
          <Cartao className="divide-y divide-slate-100 text-sm">
            <div className="p-4">
              <p className="text-xs uppercase tracking-wide text-slate-500">Responsável</p>
              {a.responsavel ? (
                <>
                  <p className="font-medium text-slate-900">{a.responsavel.nome}</p>
                  <p className="text-xs text-slate-500">{[a.responsavel.cargo, a.responsavel.email].filter(Boolean).join(' · ')}</p>
                  <p className={`mt-1 text-xs ${termoAceito ? 'text-emerald-700' : termoPendente ? 'text-amber-600' : 'text-slate-400'}`}>
                    {termoAceito ? `Termo aceito em ${dataHora(termoAceito.aceitoEm!)}` : termoPendente ? 'Termo aguardando aceite' : 'Sem termo de responsabilidade'}
                  </p>
                </>
              ) : (
                <p className="text-slate-400">Ninguém</p>
              )}
            </div>
            <div className="p-4">
              <p className="text-xs uppercase tracking-wide text-slate-500">Local</p>
              <p className="text-slate-800">{[a.setor?.unidade.nome, a.setor?.nome, a.sala?.nome].filter(Boolean).join(' · ') || '—'}</p>
              {!a.cliente.principal && <p className="text-xs text-slate-500">Cliente: {a.cliente.nome}</p>}
              <div className="mt-1"><LinkNaPlanta ativoId={a.id} /></div>
            </div>
          </Cartao>
          {ti && <ContratosDoAtivo ativoId={a.id} />}
          {ti && a.responsavel && (
            <Botao variante="secundario" className="w-full" onClick={() => executar(() => api(`/ativos/${id}/termo`, { metodo: 'POST' }))}>
              <FileSignature size={15} /> {termoPendente ? 'Gerar novo termo' : 'Gerar termo de responsabilidade'}
            </Botao>
          )}
        </aside>
      </div>

      <Modal titulo="Registrar manutenção" aberto={anotando} aoFechar={() => setAnotando(false)}>
        <form onSubmit={anotar} className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">O que foi feito?</span>
            <textarea
              required
              minLength={3}
              rows={4}
              autoFocus
              placeholder="Ex.: Limpeza interna e troca da pasta térmica"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-primaria focus:ring-2 focus:ring-primaria/20"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
            />
          </label>
          <p className="text-xs text-slate-500">Para registrar peças, use "Usar peça do estoque" no chamado ou uma saída no Estoque.</p>
          <div className="flex justify-end gap-2">
            <Botao type="button" variante="secundario" onClick={() => setAnotando(false)}>Cancelar</Botao>
            <Botao type="submit">Registrar</Botao>
          </div>
        </form>
      </Modal>
    </>
  );
}

function Info({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-slate-500">{rotulo}</p>
      <p className="text-slate-800">{children}</p>
    </div>
  );
}

type ContratoDoAtivo = { id: string; titulo: string; fim: string | null; slaHoras: number | null; situacao: 'AGENDADO' | 'VIGENTE' | 'VENCENDO' | 'VENCIDO' | 'ENCERRADO'; fornecedor: string; suporte: string | null; telefone: string | null };

/** Contratos que cobrem o equipamento (manutenção, locação, garantia estendida…). */
function ContratosDoAtivo({ ativoId }: { ativoId: string }) {
  const [lista, setLista] = useState<ContratoDoAtivo[] | null>(null);
  useEffect(() => {
    api<ContratoDoAtivo[]>(`/contratos/de-ativo/${ativoId}`).then(setLista).catch(() => setLista([]));
  }, [ativoId]);
  if (!lista?.length) return null;
  return (
    <Cartao className="p-4 text-sm">
      <p className="mb-2 text-xs uppercase tracking-wide text-slate-500">Contratos</p>
      <ul className="space-y-3">
        {lista.map((c) => (
          <li key={c.id}>
            <div className="flex items-start justify-between gap-2">
              <Link to={`/contratos/${c.id}`} className="font-medium text-primaria hover:underline">{c.titulo}</Link>
              <SeloSituacao s={c.situacao} />
            </div>
            <p className="text-xs text-slate-500">{c.fornecedor}{c.fim && ` · até ${dataBr(c.fim)}`}{c.slaHoras != null && ` · SLA ${c.slaHoras} h`}</p>
            {(c.suporte || c.telefone) && <p className="text-xs text-slate-500">Suporte: {[c.suporte, c.telefone].filter(Boolean).join(' · ')}</p>}
          </li>
        ))}
      </ul>
    </Cartao>
  );
}
