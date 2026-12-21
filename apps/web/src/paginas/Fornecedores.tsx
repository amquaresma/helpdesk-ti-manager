import { FileText, Link2, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import { FormEvent, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, baixarBlob, enviarArquivos } from '../api';
import { dataHora } from '../componentes/chamados';
import { Alerta, Botao, Cabecalho, Campo, Cartao, Entrada, Modal, Selecao, Vazio } from '../componentes/ui';
import { dataBr, duracao, hojeIso, moeda } from '../formatos';
import { useSessao } from '../sessao';
import { Cliente, codigoAtivo, MembroEquipe } from '../tipos';

type Situacao = 'AGENDADO' | 'VIGENTE' | 'VENCENDO' | 'VENCIDO' | 'ENCERRADO';
const SITUACAO: Record<Situacao, { nome: string; cor: string }> = {
  AGENDADO: { nome: 'Ainda não começou', cor: 'bg-slate-100 text-slate-600' },
  VIGENTE: { nome: 'Vigente', cor: 'bg-emerald-100 text-emerald-700' },
  VENCENDO: { nome: 'Vencendo', cor: 'bg-amber-100 text-amber-800' },
  VENCIDO: { nome: 'Vencido', cor: 'bg-red-100 text-red-700' },
  ENCERRADO: { nome: 'Encerrado', cor: 'bg-slate-100 text-slate-500' },
};
const TIPOS: Record<string, string> = {
  SERVICO: 'Serviço',
  MANUTENCAO: 'Manutenção',
  LOCACAO: 'Locação',
  LICENCIAMENTO: 'Licenciamento',
  TELECOM: 'Internet / telefonia',
  SUPORTE: 'Suporte',
  OUTRO: 'Outro',
};

export function SeloSituacao({ s }: { s: Situacao }) {
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${SITUACAO[s].cor}`}>{SITUACAO[s].nome}</span>;
}

interface Fornecedor {
  id: string;
  nome: string;
  documento: string | null;
  servicos: string | null;
  contatoNome: string | null;
  email: string | null;
  telefone: string | null;
  site: string | null;
  suporte: string | null;
  observacoes: string | null;
  ativo: boolean;
  contratosVigentes?: number;
  custoMensal?: string | null;
  escalacoesAbertas?: number;
}
interface ContratoResumo {
  id: string;
  titulo: string;
  numero: string | null;
  tipo: string;
  fornecedorId: string;
  fornecedor: string;
  cliente: string | null;
  responsavel: string | null;
  valorMensal: string | null;
  inicio: string;
  fim: string | null;
  renovacaoAutomatica: boolean;
  situacao: Situacao;
  diasParaVencer: number | null;
  itens: number;
}

function cnpj(d: string | null) {
  if (!d) return '';
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return d;
}

function usePodeGerir() {
  const { usuario } = useSessao();
  return usuario?.perfil === 'ADMIN' || usuario?.perfil === 'GESTOR_TI';
}

function Abas({ atual }: { atual: 'fornecedores' | 'contratos' }) {
  return (
    <div className="mb-4 flex gap-1 border-b border-slate-200">
      {(['fornecedores', 'contratos'] as const).map((a) => (
        <Link
          key={a}
          to={`/${a}`}
          className={`-mb-px border-b-2 px-4 py-2 text-sm ${atual === a ? 'border-primaria font-medium text-primaria' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
        >
          {a === 'fornecedores' ? 'Fornecedores' : 'Contratos'}
        </Link>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------
// Fornecedores
// ---------------------------------------------------------------------

export function Fornecedores() {
  const gerir = usePodeGerir();
  const navegar = useNavigate();
  const [lista, setLista] = useState<Fornecedor[] | null>(null);
  const [novo, setNovo] = useState(false);
  const [busca, setBusca] = useState('');
  useEffect(() => {
    api<Fornecedor[]>('/fornecedores').then(setLista).catch(() => {});
  }, []);
  const visiveis = lista?.filter((f) => !busca || `${f.nome} ${f.servicos ?? ''}`.toLowerCase().includes(busca.toLowerCase()));
  return (
    <div className="mx-auto max-w-5xl">
      <Cabecalho titulo="Fornecedores e contratos" descricao="Quem presta serviço para a TI, o que foi contratado e quando vence"
        acoes={gerir && <Botao onClick={() => setNovo(true)}><Plus size={16} /> Novo fornecedor</Botao>} />
      <Abas atual="fornecedores" />
      <Entrada placeholder="Buscar fornecedor ou serviço" value={busca} onChange={(e) => setBusca(e.target.value)} className="mb-3 max-w-sm" />
      <Cartao>
        {!visiveis ? null : !visiveis.length ? (
          <Vazio>Nenhum fornecedor. Cadastre operadora de internet, empresa de impressoras, suporte do sistema…</Vazio>
        ) : (
          <ul className="divide-y divide-slate-100">
            {visiveis.map((f) => (
              <li key={f.id}>
                <Link to={`/fornecedores/${f.id}`} className={`flex flex-wrap items-center gap-4 px-5 py-4 hover:bg-slate-50 ${f.ativo ? '' : 'opacity-50'}`}>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-slate-900">{f.nome}{!f.ativo && <span className="ml-2 text-xs font-normal text-slate-500">(inativo)</span>}</p>
                    <p className="truncate text-sm text-slate-500">{[f.servicos, f.telefone, f.email].filter(Boolean).join(' · ') || '—'}</p>
                  </div>
                  <div className="text-right text-sm">
                    <p className="text-slate-700">{f.contratosVigentes} contrato(s) vigente(s)</p>
                    <p className="text-xs text-slate-500">{f.custoMensal ? `${moeda(f.custoMensal)}/mês` : ''}{f.escalacoesAbertas ? ` · ${f.escalacoesAbertas} escalação(ões) em aberto` : ''}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
      {novo && <FormFornecedor aoFechar={() => setNovo(false)} aoSalvar={(f) => navegar(`/fornecedores/${f.id}`)} />}
    </div>
  );
}

export function FornecedorDetalhe() {
  const { id } = useParams();
  const gerir = usePodeGerir();
  const [f, setF] = useState<(Fornecedor & { contratos: ContratoResumo[]; escalacoes: { id: string; protocolo: string | null; abertoEm: string; resolvidoEm: string | null; horas: number; chamadoId: string; numero: number; titulo: string }[]; tempoMedioHoras: number | null }) | null>(null);
  const [editando, setEditando] = useState(false);
  const [novoContrato, setNovoContrato] = useState(false);
  const [erro, setErro] = useState('');
  const navegar = useNavigate();
  const carregar = useCallback(() => {
    api<NonNullable<typeof f>>(`/fornecedores/${id}`).then(setF).catch((e) => setErro(e.message));
  }, [id]);
  useEffect(carregar, [carregar]);
  if (erro) return <Alerta>{erro}</Alerta>;
  if (!f) return null;
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Link to="/fornecedores" className="text-sm text-slate-500 hover:text-slate-700">← Fornecedores</Link>
      <Cartao className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">{f.nome}</h1>
            <p className="text-sm text-slate-500">{[cnpj(f.documento), f.servicos].filter(Boolean).join(' · ')}</p>
          </div>
          {gerir && <Botao variante="secundario" onClick={() => setEditando(true)}><Pencil size={16} /> Editar</Botao>}
        </div>
        <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Info rotulo="Contato">{f.contatoNome ?? '—'}</Info>
          <Info rotulo="Telefone">{f.telefone ?? '—'}</Info>
          <Info rotulo="E-mail">{f.email ? <a href={`mailto:${f.email}`} className="text-primaria">{f.email}</a> : '—'}</Info>
          <Info rotulo="Abrir chamado com eles">{f.suporte ?? '—'}</Info>
        </dl>
        {f.observacoes && <p className="mt-4 whitespace-pre-wrap text-sm text-slate-600">{f.observacoes}</p>}
      </Cartao>
      <Cartao>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-900">Contratos</h2>
          {gerir && <Botao variante="secundario" onClick={() => setNovoContrato(true)}><Plus size={16} /> Novo contrato</Botao>}
        </div>
        <ListaContratos lista={f.contratos} semFornecedor />
      </Cartao>
      <Cartao>
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-900">Chamados escalados</h2>
          {f.tempoMedioHoras !== null && <p className="text-sm text-slate-500">Tempo médio deles: {duracao(f.tempoMedioHoras * 60)}</p>}
        </div>
        {!f.escalacoes.length ? (
          <Vazio>Nenhum chamado escalado para este fornecedor.</Vazio>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {f.escalacoes.map((e) => (
              <li key={e.id}>
                <Link to={`/chamados/${e.chamadoId}`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50">
                  <span className="min-w-0 flex-1"><span className="text-slate-500">#{e.numero}</span> {e.titulo}
                    <span className="block text-xs text-slate-500">{e.protocolo ? `Protocolo ${e.protocolo} · ` : ''}{dataHora(e.abertoEm)}</span>
                  </span>
                  <span className={`text-xs ${e.resolvidoEm ? 'text-slate-600' : 'font-medium text-amber-700'}`}>{e.resolvidoEm ? `resolveram em ${duracao(Number(e.horas) * 60)}` : `há ${duracao(Number(e.horas) * 60)}`}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
      {editando && <FormFornecedor fornecedor={f} aoFechar={() => setEditando(false)} aoSalvar={() => { setEditando(false); carregar(); }} />}
      {novoContrato && <FormContrato fornecedorId={f.id} aoFechar={() => setNovoContrato(false)} aoSalvar={(c) => navegar(`/contratos/${c.id}`)} />}
    </div>
  );
}

function Info({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-slate-500">{rotulo}</dt>
      <dd className="text-slate-800">{children}</dd>
    </div>
  );
}

function FormFornecedor({ fornecedor, aoFechar, aoSalvar }: { fornecedor?: Fornecedor; aoFechar: () => void; aoSalvar: (f: Fornecedor) => void }) {
  const [f, setF] = useState({
    nome: fornecedor?.nome ?? '',
    documento: cnpj(fornecedor?.documento ?? null),
    servicos: fornecedor?.servicos ?? '',
    contatoNome: fornecedor?.contatoNome ?? '',
    email: fornecedor?.email ?? '',
    telefone: fornecedor?.telefone ?? '',
    site: fornecedor?.site ?? '',
    suporte: fornecedor?.suporte ?? '',
    observacoes: fornecedor?.observacoes ?? '',
    ativo: fornecedor?.ativo ?? true,
  });
  const [erro, setErro] = useState('');
  const campo = (k: keyof typeof f) => ({ value: f[k] as string, onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    const corpo = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, typeof v === 'string' ? v.trim() || null : v]));
    try {
      const r = fornecedor
        ? await api<Fornecedor>(`/fornecedores/${fornecedor.id}`, { metodo: 'PATCH', corpo })
        : await api<Fornecedor>('/fornecedores', { metodo: 'POST', corpo });
      aoSalvar(r);
    } catch (e) {
      setErro((e as Error).message);
    }
  }
  return (
    <Modal titulo={fornecedor ? 'Editar fornecedor' : 'Novo fornecedor'} aberto aoFechar={aoFechar}>
      <form onSubmit={salvar} className="space-y-4">
        <Campo rotulo="Nome"><Entrada required minLength={2} maxLength={120} {...campo('nome')} /></Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="CNPJ/CPF"><Entrada maxLength={20} {...campo('documento')} /></Campo>
          <Campo rotulo="O que fornece"><Entrada maxLength={300} placeholder="Link de internet" {...campo('servicos')} /></Campo>
          <Campo rotulo="Contato"><Entrada maxLength={120} {...campo('contatoNome')} /></Campo>
          <Campo rotulo="Telefone"><Entrada maxLength={40} {...campo('telefone')} /></Campo>
          <Campo rotulo="E-mail"><Entrada type="email" maxLength={200} {...campo('email')} /></Campo>
          <Campo rotulo="Site"><Entrada maxLength={200} {...campo('site')} /></Campo>
        </div>
        <Campo rotulo="Como abrir chamado com eles" dica="0800, portal, e-mail de suporte…"><Entrada maxLength={300} {...campo('suporte')} /></Campo>
        <Campo rotulo="Observações">
          <textarea rows={2} maxLength={2000} {...campo('observacoes')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-primaria" />
        </Campo>
        {fornecedor && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Fornecedor ativo
          </label>
        )}
        <Alerta>{erro}</Alerta>
        <div className="flex justify-end gap-2">
          <Botao type="button" variante="secundario" onClick={aoFechar}>Cancelar</Botao>
          <Botao type="submit">Salvar</Botao>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Contratos
// ---------------------------------------------------------------------

function ListaContratos({ lista, semFornecedor }: { lista: ContratoResumo[]; semFornecedor?: boolean }) {
  if (!lista.length) return <Vazio>Nenhum contrato.</Vazio>;
  return (
    <ul className="divide-y divide-slate-100">
      {lista.map((c) => (
        <li key={c.id}>
          <Link to={`/contratos/${c.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 hover:bg-slate-50">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-slate-900">{c.titulo}{c.numero && <span className="ml-1 font-normal text-slate-500">nº {c.numero}</span>}</p>
              <p className="text-sm text-slate-500">
                {[!semFornecedor && c.fornecedor, TIPOS[c.tipo], c.cliente, c.itens ? `${c.itens} item(ns) coberto(s)` : null].filter(Boolean).join(' · ')}
              </p>
            </div>
            <div className="text-right text-sm">
              <p className="text-slate-700">{c.valorMensal ? `${moeda(c.valorMensal)}/mês` : ''}</p>
              <p className="text-xs text-slate-500">
                {c.fim ? `até ${dataBr(c.fim)}` : 'sem prazo'}
                {c.situacao === 'VENCENDO' && c.diasParaVencer !== null && ` · faltam ${c.diasParaVencer} dia(s)`}
                {c.renovacaoAutomatica && ' · renova sozinho'}
              </p>
            </div>
            <SeloSituacao s={c.situacao} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Contratos() {
  const gerir = usePodeGerir();
  const navegar = useNavigate();
  const [busca, setBusca] = useSearchParams();
  const situacao = busca.get('situacao') ?? '';
  const [lista, setLista] = useState<ContratoResumo[] | null>(null);
  const [novo, setNovo] = useState(false);
  useEffect(() => {
    api<ContratoResumo[]>(`/contratos${situacao ? `?situacao=${situacao}` : ''}`).then(setLista).catch(() => {});
  }, [situacao]);
  const custo = lista?.filter((c) => ['VIGENTE', 'VENCENDO'].includes(c.situacao)).reduce((s, c) => s + Number(c.valorMensal ?? 0), 0) ?? 0;
  return (
    <div className="mx-auto max-w-5xl">
      <Cabecalho titulo="Fornecedores e contratos" descricao="Avisa a gestão antes de vencer (no prazo do contrato, com 7 dias e no dia)"
        acoes={gerir && <Botao onClick={() => setNovo(true)}><Plus size={16} /> Novo contrato</Botao>} />
      <Abas atual="contratos" />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {['', 'VENCENDO', 'VENCIDO', 'VIGENTE', 'AGENDADO', 'ENCERRADO'].map((s) => (
          <button key={s} onClick={() => setBusca(s ? { situacao: s } : {})}
            className={`rounded-full px-3 py-1 text-sm ${situacao === s ? 'bg-primaria text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
            {s ? SITUACAO[s as Situacao].nome : 'Todos'}
          </button>
        ))}
        {!situacao && custo > 0 && <span className="ml-auto text-sm text-slate-600">Vigentes: <span className="font-medium">{moeda(custo)}/mês</span></span>}
      </div>
      <Cartao>{lista && <ListaContratos lista={lista} />}</Cartao>
      {novo && <FormContrato aoFechar={() => setNovo(false)} aoSalvar={(c) => navegar(`/contratos/${c.id}`)} />}
    </div>
  );
}

interface ContratoDetalhe {
  id: string;
  titulo: string;
  numero: string | null;
  tipo: string;
  fornecedorId: string;
  clienteId: string | null;
  valorMensal: string | null;
  valorTotal: string | null;
  inicio: string;
  fim: string | null;
  renovacaoAutomatica: boolean;
  avisoDias: number;
  responsavelId: string | null;
  slaHoras: number | null;
  encerradoEm: string | null;
  observacoes: string | null;
  situacao: Situacao;
  diasParaVencer: number | null;
  fornecedor: Fornecedor;
  cliente: { nome: string } | null;
  responsavel: { nome: string } | null;
  vinculos: {
    id: string;
    ativo: { id: string; codigo: number; tipo: string; marca: string | null; modelo: string | null; patrimonio: string | null } | null;
    licenca: { id: string; nome: string; quantidade: number; validade: string | null } | null;
  }[];
  anexos: { id: string; nomeOriginal: string; tamanho: number; criadoEm: string }[];
  escalacoes: { total: number; abertas: number; mediaHoras: number | null; resolvidas: number; percentualSla: number | null };
}

export function Contrato() {
  const { id } = useParams();
  const gerir = usePodeGerir();
  const [c, setC] = useState<ContratoDetalhe | null>(null);
  const [erro, setErro] = useState('');
  const [editando, setEditando] = useState(false);
  const [vinculando, setVinculando] = useState(false);
  const arquivo = useRef<HTMLInputElement>(null);
  const carregar = useCallback(() => {
    api<ContratoDetalhe>(`/contratos/${id}`).then(setC).catch((e) => setErro(e.message));
  }, [id]);
  useEffect(carregar, [carregar]);

  async function enviar(lista: FileList | null) {
    if (!lista?.length) return;
    try {
      setC(await enviarArquivos<ContratoDetalhe>(`/contratos/${id}/anexos`, Array.from(lista)));
    } catch (e) {
      setErro((e as Error).message);
    }
  }
  async function abrirAnexo(a: { id: string; nomeOriginal: string }) {
    const url = URL.createObjectURL(await baixarBlob(`/anexos/${a.id}`));
    window.open(url, '_blank');
  }
  async function encerrar() {
    if (!confirm('Encerrar este contrato hoje? Ele para de gerar avisos.')) return;
    setC(await api<ContratoDetalhe>(`/contratos/${id}`, { metodo: 'PATCH', corpo: { encerradoEm: hojeIso() } }));
  }

  if (erro && !c) return <Alerta>{erro}</Alerta>;
  if (!c) return null;
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Link to="/contratos" className="text-sm text-slate-500 hover:text-slate-700">← Contratos</Link>
      <Cartao className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2"><SeloSituacao s={c.situacao} /><span className="text-xs text-slate-500">{TIPOS[c.tipo]}</span></div>
            <h1 className="mt-2 text-xl font-semibold text-slate-900">{c.titulo}{c.numero && <span className="ml-2 text-base font-normal text-slate-500">nº {c.numero}</span>}</h1>
            <p className="text-sm text-slate-500"><Link to={`/fornecedores/${c.fornecedorId}`} className="text-primaria hover:underline">{c.fornecedor.nome}</Link>{c.cliente && ` · ${c.cliente.nome}`}</p>
          </div>
          {gerir && (
            <div className="flex gap-2">
              {c.situacao !== 'ENCERRADO' && <Botao variante="perigo" onClick={encerrar}>Encerrar</Botao>}
              <Botao onClick={() => setEditando(true)}><Pencil size={16} /> Editar</Botao>
            </div>
          )}
        </div>
        <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Info rotulo="Vigência">{dataBr(c.inicio)} a {c.fim ? dataBr(c.fim) : 'indeterminado'}</Info>
          <Info rotulo="Valor">{c.valorMensal ? `${moeda(c.valorMensal)}/mês` : c.valorTotal ? moeda(c.valorTotal) : '—'}</Info>
          <Info rotulo="Renovação">{c.renovacaoAutomatica ? 'Automática' : 'Manual'} · avisa {c.avisoDias} dia(s) antes</Info>
          <Info rotulo="Responsável">{c.responsavel?.nome ?? '—'}</Info>
          <Info rotulo="SLA do fornecedor">{c.slaHoras ? `${c.slaHoras} h` : '—'}</Info>
          <Info rotulo="Chamados escalados">{c.escalacoes.total} ({c.escalacoes.abertas} em aberto)</Info>
          <Info rotulo="Tempo médio deles">{c.escalacoes.mediaHoras !== null ? duracao(Number(c.escalacoes.mediaHoras) * 60) : '—'}</Info>
          <Info rotulo="Dentro do SLA">{c.escalacoes.percentualSla !== null ? `${c.escalacoes.percentualSla}%` : '—'}</Info>
        </dl>
        {c.situacao === 'VENCENDO' && c.diasParaVencer !== null && (
          <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            Vence em {c.diasParaVencer} dia(s). {c.renovacaoAutomatica ? 'Renova sozinho; confira valores.' : 'Decida se vai renovar, renegociar ou encerrar.'}
          </p>
        )}
        {c.observacoes && <p className="mt-4 whitespace-pre-wrap text-sm text-slate-600">{c.observacoes}</p>}
      </Cartao>

      <div className="grid gap-5 lg:grid-cols-2">
        <Cartao>
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="font-semibold text-slate-900">O que o contrato cobre</h2>
            {gerir && <Botao variante="secundario" onClick={() => setVinculando(true)}><Link2 size={16} /> Adicionar</Botao>}
          </div>
          {!c.vinculos.length ? <Vazio>Nenhum equipamento ou licença ligado.</Vazio> : (
            <ul className="divide-y divide-slate-100 text-sm">
              {c.vinculos.map((v) => (
                <li key={v.id} className="flex items-center gap-3 px-5 py-2.5">
                  {v.ativo ? (
                    <Link to={`/patrimonio/${v.ativo.id}`} className="min-w-0 flex-1 hover:underline"><span className="text-slate-500">{codigoAtivo(v.ativo.codigo)}</span> {v.ativo.tipo} {[v.ativo.marca, v.ativo.modelo].filter(Boolean).join(' ')}</Link>
                  ) : (
                    <span className="min-w-0 flex-1">Licença: {v.licenca?.nome}</span>
                  )}
                  {gerir && (
                    <button onClick={async () => setC(await api<ContratoDetalhe>(`/contratos/${id}/vinculos/${v.id}`, { metodo: 'DELETE' }))} className="text-slate-500 hover:text-red-600" title="Tirar do contrato">
                      <X size={16} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Cartao>
        <Cartao>
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="font-semibold text-slate-900">Documentos</h2>
            {gerir && (
              <>
                <Botao variante="secundario" onClick={() => arquivo.current?.click()}><Upload size={16} /> Enviar</Botao>
                <input ref={arquivo} type="file" multiple accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.xlsx" className="hidden" onChange={(e) => { void enviar(e.target.files); e.target.value = ''; }} />
              </>
            )}
          </div>
          {erro && <div className="px-5 pt-3"><Alerta>{erro}</Alerta></div>}
          {!c.anexos.length ? <Vazio>Nenhum documento. Guarde aqui o PDF do contrato e aditivos.</Vazio> : (
            <ul className="divide-y divide-slate-100 text-sm">
              {c.anexos.map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-5 py-2.5">
                  <FileText size={16} className="text-slate-500" />
                  <button onClick={() => abrirAnexo(a)} className="min-w-0 flex-1 truncate text-left text-primaria hover:underline">{a.nomeOriginal}</button>
                  <span className="text-xs text-slate-500">{new Date(a.criadoEm).toLocaleDateString('pt-BR')}</span>
                  {gerir && (
                    <button onClick={async () => confirm(`Remover ${a.nomeOriginal}?`) && setC(await api<ContratoDetalhe>(`/contratos/${id}/anexos/${a.id}`, { metodo: 'DELETE' }))} className="text-slate-500 hover:text-red-600" title="Remover">
                      <Trash2 size={15} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      </div>
      {editando && <FormContrato contrato={c} aoFechar={() => setEditando(false)} aoSalvar={() => { setEditando(false); carregar(); }} />}
      {vinculando && <Vincular contratoId={c.id} aoFechar={() => setVinculando(false)} aoSalvar={(d) => { setC(d); setVinculando(false); }} />}
    </div>
  );
}

function Vincular({ contratoId, aoFechar, aoSalvar }: { contratoId: string; aoFechar: () => void; aoSalvar: (c: ContratoDetalhe) => void }) {
  const [busca, setBusca] = useState('');
  const [opcoes, setOpcoes] = useState<{ ativos: { id: string; rotulo: string }[]; licencas: { id: string; nome: string }[] }>({ ativos: [], licencas: [] });
  const [ativos, setAtivos] = useState<string[]>([]);
  const [licencas, setLicencas] = useState<string[]>([]);
  const [erro, setErro] = useState('');
  useEffect(() => {
    const t = setTimeout(() => api<typeof opcoes>(`/contratos/opcoes-vinculo?busca=${encodeURIComponent(busca)}`).then(setOpcoes).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [busca]);
  const alternar = (lista: string[], set: (l: string[]) => void, id: string) => set(lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id]);
  async function salvar() {
    try {
      aoSalvar(await api<ContratoDetalhe>(`/contratos/${contratoId}/vinculos`, { metodo: 'POST', corpo: { ativoIds: ativos, licencaIds: licencas } }));
    } catch (e) {
      setErro((e as Error).message);
    }
  }
  return (
    <Modal titulo="Equipamentos e licenças cobertos" aberto aoFechar={aoFechar}>
      <Entrada placeholder="Buscar por código, tipo, modelo, patrimônio ou licença" value={busca} onChange={(e) => setBusca(e.target.value)} autoFocus />
      <div className="mt-3 max-h-72 space-y-3 overflow-y-auto text-sm">
        {opcoes.ativos.length > 0 && <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Equipamentos</p>}
        {opcoes.ativos.map((a) => (
          <label key={a.id} className="flex items-center gap-2"><input type="checkbox" checked={ativos.includes(a.id)} onChange={() => alternar(ativos, setAtivos, a.id)} /> {a.rotulo}</label>
        ))}
        {opcoes.licencas.length > 0 && <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Licenças</p>}
        {opcoes.licencas.map((l) => (
          <label key={l.id} className="flex items-center gap-2"><input type="checkbox" checked={licencas.includes(l.id)} onChange={() => alternar(licencas, setLicencas, l.id)} /> {l.nome}</label>
        ))}
      </div>
      <Alerta>{erro}</Alerta>
      <div className="mt-4 flex justify-end gap-2">
        <Botao variante="secundario" onClick={aoFechar}>Cancelar</Botao>
        <Botao disabled={!ativos.length && !licencas.length} onClick={salvar}>Adicionar {ativos.length + licencas.length || ''}</Botao>
      </div>
    </Modal>
  );
}

function FormContrato({ contrato, fornecedorId, aoFechar, aoSalvar }: { contrato?: ContratoDetalhe; fornecedorId?: string; aoFechar: () => void; aoSalvar: (c: { id: string }) => void }) {
  const { config } = useSessao();
  const [f, setF] = useState({
    fornecedorId: contrato?.fornecedorId ?? fornecedorId ?? '',
    clienteId: contrato?.clienteId ?? '',
    titulo: contrato?.titulo ?? '',
    numero: contrato?.numero ?? '',
    tipo: contrato?.tipo ?? 'SERVICO',
    valorMensal: contrato?.valorMensal ?? '',
    valorTotal: contrato?.valorTotal ?? '',
    inicio: contrato?.inicio ?? hojeIso(),
    fim: contrato?.fim ?? '',
    renovacaoAutomatica: contrato?.renovacaoAutomatica ?? false,
    avisoDias: String(contrato?.avisoDias ?? 30),
    responsavelId: contrato?.responsavelId ?? '',
    slaHoras: contrato?.slaHoras ? String(contrato.slaHoras) : '',
    observacoes: contrato?.observacoes ?? '',
  });
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [equipe, setEquipe] = useState<MembroEquipe[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [erro, setErro] = useState('');
  useEffect(() => {
    api<Fornecedor[]>('/fornecedores').then((l) => setFornecedores(l.filter((x) => x.ativo || x.id === f.fornecedorId))).catch(() => {});
    api<MembroEquipe[]>('/usuarios/disponibilidade').then(setEquipe).catch(() => {});
    if (config?.modo === 'MSP') api<Cliente[]>('/clientes').then(setClientes).catch(() => {});
  }, [config?.modo, f.fornecedorId]);
  const campo = (k: keyof typeof f) => ({ value: f[k] as string, onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    const n = (v: string) => (v === '' ? null : Number(String(v).replace(',', '.')));
    const corpo = {
      fornecedorId: f.fornecedorId,
      clienteId: f.clienteId || null,
      titulo: f.titulo,
      numero: f.numero || null,
      tipo: f.tipo,
      valorMensal: n(f.valorMensal),
      valorTotal: n(f.valorTotal),
      inicio: f.inicio,
      fim: f.fim || null,
      renovacaoAutomatica: f.renovacaoAutomatica,
      avisoDias: Number(f.avisoDias) || 0,
      responsavelId: f.responsavelId || null,
      slaHoras: n(f.slaHoras),
      observacoes: f.observacoes || null,
    };
    try {
      const r = contrato
        ? await api<{ id: string }>(`/contratos/${contrato.id}`, { metodo: 'PATCH', corpo })
        : await api<{ id: string }>('/contratos', { metodo: 'POST', corpo });
      aoSalvar(r);
    } catch (e) {
      setErro((e as Error).message);
    }
  }
  return (
    <Modal titulo={contrato ? 'Editar contrato' : 'Novo contrato'} aberto aoFechar={aoFechar}>
      <form onSubmit={salvar} className="space-y-4">
        <Campo rotulo="Fornecedor">
          <Selecao required {...campo('fornecedorId')}>
            <option value="">Escolha…</option>
            {fornecedores.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </Selecao>
        </Campo>
        <Campo rotulo="Título"><Entrada required minLength={3} maxLength={160} placeholder="Link dedicado 200 Mb" {...campo('titulo')} /></Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Número"><Entrada maxLength={60} {...campo('numero')} /></Campo>
          <Campo rotulo="Tipo"><Selecao {...campo('tipo')}>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Selecao></Campo>
          <Campo rotulo="Início"><Entrada type="date" required {...campo('inicio')} /></Campo>
          <Campo rotulo="Fim" dica="Vazio = prazo indeterminado"><Entrada type="date" min={f.inicio} {...campo('fim')} /></Campo>
          <Campo rotulo="Valor mensal (R$)"><Entrada inputMode="decimal" placeholder="1500,00" {...campo('valorMensal')} /></Campo>
          <Campo rotulo="Valor total (R$)"><Entrada inputMode="decimal" {...campo('valorTotal')} /></Campo>
          <Campo rotulo="Avisar quantos dias antes"><Entrada type="number" min={0} max={365} {...campo('avisoDias')} /></Campo>
          <Campo rotulo="SLA do fornecedor (horas)"><Entrada type="number" min={1} max={8760} {...campo('slaHoras')} /></Campo>
          <Campo rotulo="Responsável">
            <Selecao {...campo('responsavelId')}>
              <option value="">Eu</option>
              {equipe.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </Selecao>
          </Campo>
          {config?.modo === 'MSP' && (
            <Campo rotulo="Cliente (opcional)">
              <Selecao {...campo('clienteId')}>
                <option value="">Da própria empresa</option>
                {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </Selecao>
            </Campo>
          )}
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={f.renovacaoAutomatica} onChange={(e) => setF({ ...f, renovacaoAutomatica: e.target.checked })} />
          Renova automaticamente pelo mesmo período
        </label>
        <Campo rotulo="Observações">
          <textarea rows={2} maxLength={5000} {...campo('observacoes')} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-primaria" />
        </Campo>
        <Alerta>{erro}</Alerta>
        <div className="flex justify-end gap-2">
          <Botao type="button" variante="secundario" onClick={aoFechar}>Cancelar</Botao>
          <Botao type="submit">Salvar</Botao>
        </div>
      </form>
    </Modal>
  );
}
