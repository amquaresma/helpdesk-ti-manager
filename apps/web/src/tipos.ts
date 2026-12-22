export type ModoOperacao = 'INTERNO' | 'MSP';
export type Perfil = 'ADMIN' | 'GESTOR_TI' | 'TECNICO' | 'GESTOR' | 'COLABORADOR';
export type StatusDisponibilidade =
  | 'DISPONIVEL'
  | 'OCUPADO'
  | 'EM_ATENDIMENTO'
  | 'EM_DESLOCAMENTO'
  | 'AUSENTE'
  | 'OFFLINE';

export interface StatusSetup {
  /** unico: instalação própria de uma organização; multi: nuvem, cada um cria o seu ambiente */
  modoInstalacao: 'unico' | 'multi';
  cadastroAberto: boolean;
  setupConcluido: boolean;
  /** quem responde por esta instalação (termos/privacidade) */
  contato?: string | null;
  /** endereço do ambiente: /entrar/<slug> */
  slug?: string;
  ambienteNaoEncontrado?: boolean;
  nomeOrganizacao?: string;
  modo?: ModoOperacao;
  corPrimaria?: string;
  logoUrl?: string | null;
  loginRede?: boolean;
}

export interface Ref {
  id: string;
  nome: string;
}

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  cargo: string | null;
  telefone: string | null;
  ativo: boolean;
  clienteId: string | null;
  setorId: string | null;
  salaId: string | null;
  status: StatusDisponibilidade;
  statusMensagem: string | null;
  statusAtualizadoEm: string | null;
  ultimoLogin: string | null;
  origemAuth: 'LOCAL' | 'LDAP';
  usuarioRede: string | null;
  receberEmail: boolean;
  cliente?: Ref | null;
  setor?: (Ref & { unidade?: Ref }) | null;
  sala?: Ref | null;
}

export interface Sala extends Ref {
  setorId: string;
  andar: string | null;
  ativo: boolean;
}
export interface Setor extends Ref {
  unidadeId: string;
  ativo: boolean;
  salas: Sala[];
}
export interface Unidade extends Ref {
  clienteId: string;
  endereco: string | null;
  ativo: boolean;
  setores: Setor[];
}
export interface ClienteArvore extends Ref {
  principal: boolean;
  unidades: Unidade[];
}

export interface Cliente extends Ref {
  documento: string | null;
  ativo: boolean;
  principal: boolean;
  totalUsuarios: number;
}

export interface MembroEquipe {
  id: string;
  nome: string;
  perfil: Perfil;
  cargo: string | null;
  status: StatusDisponibilidade;
  statusMensagem: string | null;
  statusAtualizadoEm: string | null;
  setor: { nome: string; unidade: { nome: string } } | null;
  sala: { nome: string } | null;
}

export interface ItemAuditoria {
  id: number;
  acao: string;
  entidade: string;
  entidadeId: string | null;
  descricao: string | null;
  dados: unknown;
  ip: string | null;
  criadoEm: string;
  usuario: { id: string; nome: string; email: string } | null;
}

export const NOMES_PERFIL: Record<Perfil, string> = {
  ADMIN: 'Administrador',
  GESTOR_TI: 'Gestor de TI',
  TECNICO: 'Técnico',
  GESTOR: 'Gestor',
  COLABORADOR: 'Colaborador',
};

export const STATUS: Record<StatusDisponibilidade, { nome: string; cor: string }> = {
  DISPONIVEL: { nome: 'Disponível', cor: 'bg-emerald-500' },
  OCUPADO: { nome: 'Ocupado', cor: 'bg-amber-500' },
  EM_ATENDIMENTO: { nome: 'Em atendimento', cor: 'bg-blue-500' },
  EM_DESLOCAMENTO: { nome: 'Em deslocamento', cor: 'bg-violet-500' },
  AUSENTE: { nome: 'Ausente', cor: 'bg-slate-400' },
  OFFLINE: { nome: 'Offline', cor: 'bg-slate-300' },
};

export const EQUIPE_TI: Perfil[] = ['ADMIN', 'GESTOR_TI', 'TECNICO'];

// =====================================================================
// Fase 2 — Chamados, armário digital e notificações
// =====================================================================

export type Criticidade = 'BAIXA' | 'MEDIA' | 'ALTA' | 'CRITICA';
export type StatusChamado =
  | 'ABERTO'
  | 'EM_ATENDIMENTO'
  | 'AGUARDANDO_SOLICITANTE'
  | 'RESOLVIDO'
  | 'FECHADO'
  | 'CANCELADO';
export type TentouReiniciar = 'SIM' | 'NAO' | 'NAO_SE_APLICA';

export const CRITICIDADES: Record<Criticidade, { nome: string; classe: string; dica: string }> = {
  BAIXA: { nome: 'Baixa', classe: 'bg-slate-100 text-slate-700', dica: 'Dúvida ou incômodo; dá para trabalhar normalmente' },
  MEDIA: { nome: 'Média', classe: 'bg-sky-100 text-sky-800', dica: 'Atrapalha, mas existe um jeito de contornar' },
  ALTA: { nome: 'Alta', classe: 'bg-amber-100 text-amber-800', dica: 'Impede o seu trabalho' },
  CRITICA: { nome: 'Crítica', classe: 'bg-red-100 text-red-700', dica: 'Para um setor inteiro ou um serviço essencial' },
};

export const STATUS_CHAMADO: Record<StatusChamado, { nome: string; classe: string }> = {
  ABERTO: { nome: 'Aberto', classe: 'bg-blue-100 text-blue-800' },
  EM_ATENDIMENTO: { nome: 'Em atendimento', classe: 'bg-indigo-100 text-indigo-800' },
  AGUARDANDO_SOLICITANTE: { nome: 'Aguardando solicitante', classe: 'bg-amber-100 text-amber-800' },
  RESOLVIDO: { nome: 'Resolvido', classe: 'bg-emerald-100 text-emerald-800' },
  FECHADO: { nome: 'Fechado', classe: 'bg-slate-100 text-slate-600' },
  CANCELADO: { nome: 'Cancelado', classe: 'bg-slate-100 text-slate-500' },
};

export const STATUS_ABERTOS: StatusChamado[] = ['ABERTO', 'EM_ATENDIMENTO', 'AGUARDANDO_SOLICITANTE'];

export const NOMES_REINICIAR: Record<TentouReiniciar, string> = {
  SIM: 'Sim',
  NAO: 'Não',
  NAO_SE_APLICA: 'Não se aplica',
};

export interface Categoria {
  id: string;
  nome: string;
  descricao: string | null;
  ativo: boolean;
}

export interface ChamadoResumo {
  id: string;
  numero: number;
  titulo: string;
  criticidade: Criticidade;
  status: StatusChamado;
  prazoResposta: string;
  prazoSolucao: string;
  primeiraRespostaEm: string | null;
  resolvidoEm: string | null;
  criadoEm: string;
  atualizadoEm: string;
  solicitante: Ref;
  tecnico: Ref | null;
  categoria: Ref | null;
  cliente: Ref;
  setor: { nome: string } | null;
  sala: { nome: string } | null;
}

export interface Anexo {
  id: string;
  nomeOriginal: string;
  mimeType: string;
  tamanho: number;
  interacaoId?: string | null;
  criadoEm: string;
}

export interface Interacao {
  id: string;
  tipo: 'COMENTARIO' | 'NOTA_INTERNA' | 'STATUS' | 'ATRIBUICAO' | 'SISTEMA';
  texto: string | null;
  dados: { de?: StatusChamado; para?: StatusChamado; frase?: string; nota?: number } | null;
  criadoEm: string;
  autor: { id: string; nome: string; perfil: Perfil } | null;
}

export interface ChamadoDetalhe extends ChamadoResumo {
  ativoId: string | null;
  incidente: { id: string; titulo: string; status: 'INVESTIGANDO' | 'IDENTIFICADO' | 'MONITORANDO' | 'RESOLVIDO' } | null;
  ativo: { id: string; codigo: number; tipo: string; marca: string | null; modelo: string | null; patrimonio: string | null; numeroSerie: string | null; hostname: string | null } | null;
  descricao: string;
  observacoes: string | null;
  tentouReiniciar: TentouReiniciar;
  solicitanteId: string;
  tecnicoId: string | null;
  fechadoEm: string | null;
  avaliacaoNota: number | null;
  avaliacaoComentario: string | null;
  solicitante: Ref & { email: string; telefone: string | null; cargo: string | null };
  cliente: Ref & { principal: boolean };
  setor: (Ref & { unidade: { nome: string } }) | null;
  sala: (Ref & { andar: string | null }) | null;
  interacoes: Interacao[];
  anexos: Anexo[];
  artigos: { artigo: { id: string; titulo: string; resumo: string | null; visibilidade: Visibilidade } }[];
  preventivaId: string | null;
  preventiva: { id: string; titulo: string } | null;
  checklist: ItemChecklist[] | null;
  escalacoes: Escalacao[];
  apontamentos: { id: string; data: string; minutos: number; descricao: string; faturavel: boolean; tecnicoId: string; tecnico: Ref }[];
}

export interface ItemChecklist {
  texto: string;
  feito: boolean;
  feitoPor?: string | null;
  feitoEm?: string | null;
}

export interface Escalacao {
  id: string;
  protocolo: string | null;
  abertoEm: string;
  previsao: string | null;
  resolvidoEm: string | null;
  observacao: string | null;
  fornecedor: Ref & { suporte: string | null };
  contrato: { id: string; titulo: string; slaHoras: number | null } | null;
}

export interface Indicadores {
  semTecnico: number;
  emAndamento: number;
  abertos: number;
  atrasados: number;
  meusEmAndamento: number;
  aguardandoVoce: number;
  paraConfirmar: number;
  resolvidos24h: number;
  notaMedia: number | null;
}

export type Visibilidade = 'TODOS' | 'EQUIPE_TI';
export type StatusArtigo = 'RASCUNHO' | 'PUBLICADO' | 'ARQUIVADO';

export interface ArtigoResumo {
  id: string;
  titulo: string;
  resumo: string | null;
  palavrasChave: string;
  visibilidade: Visibilidade;
  status: StatusArtigo;
  versao: number;
  visualizacoes: number;
  atualizadoEm: string;
  categoria: Ref | null;
  atualizadoPor: Ref | null;
}

export interface Artigo extends ArtigoResumo {
  conteudo: string;
  categoriaId: string | null;
  criadoEm: string;
  autor: Ref | null;
  anexos: Anexo[];
  versoes: { versao: number; titulo: string; criadoEm: string; autor: { nome: string } | null }[];
}

export interface Notificacao {
  id: string;
  titulo: string;
  texto: string | null;
  link: string | null;
  lida: boolean;
  criadoEm: string;
  /** de qual espaço é (o sino mostra os de todos) */
  espaco?: { slug: string; nome: string; corPrimaria: string };
}

/** A pessoa na plataforma (vale para todos os espaços). */
export interface Conta {
  id: string;
  nome: string;
  email: string;
  origem: 'LOCAL' | 'LDAP';
  senhaProvisoria: boolean;
  temSenha: boolean;
  passoAPassoOculto: boolean;
  criadoEm: string;
}

/** Um espaço (helpdesk) de que a conta participa. */
export interface EspacoResumo {
  slug: string;
  nome: string;
  modo: ModoOperacao;
  corPrimaria: string;
  logoUrl: string | null;
  perfil: Perfil | null;
  cargo?: string | null;
  ativo: boolean;
  naoLidas: number;
  chamadosAbertos: number;
  ultimoAcesso: string | null;
}

export interface DadosConta {
  conta: Conta;
  espacos: EspacoResumo[];
}

export interface Passo {
  id: string;
  titulo: string;
  texto: string;
  feito: boolean;
  acao?: { rotulo: string; href: string };
}

export type Sla = Record<Criticidade, { respostaMin: number; solucaoMin: number }>;

// =====================================================================
// Fase 2.1 — Integrações
// =====================================================================

export interface ConfigLdap {
  ativo: boolean;
  url: string;
  bindDn: string;
  baseDn: string;
  atributoLogin: 'sAMAccountName' | 'uid';
  ignorarCertificado: boolean;
  criarUsuarios: boolean;
  perfilPadrao: Perfil;
  grupos: Partial<Record<Perfil, string>>;
  clienteId?: string | null;
  senhaDefinida: boolean;
}

export interface ConfigEmail {
  ativo: boolean;
  host: string;
  porta: number;
  seguro: boolean;
  usuario: string;
  remetente: string;
  urlSistema: string;
  ignorarCertificado: boolean;
  senhaDefinida: boolean;
}

export interface EtapaTeste {
  etapa: string;
  ok: boolean;
  detalhe: string;
}

// =====================================================================
// Fase 3 — Patrimônio, termos, licenças e estoque
// =====================================================================

export type StatusAtivo = 'EM_USO' | 'DISPONIVEL' | 'EM_MANUTENCAO' | 'EMPRESTADO' | 'DESCARTADO';

export const STATUS_ATIVO: Record<StatusAtivo, { nome: string; classe: string }> = {
  EM_USO: { nome: 'Em uso', classe: 'bg-emerald-100 text-emerald-800' },
  DISPONIVEL: { nome: 'Disponível', classe: 'bg-sky-100 text-sky-800' },
  EM_MANUTENCAO: { nome: 'Em manutenção', classe: 'bg-amber-100 text-amber-800' },
  EMPRESTADO: { nome: 'Emprestado', classe: 'bg-violet-100 text-violet-800' },
  DESCARTADO: { nome: 'Descartado', classe: 'bg-slate-100 text-slate-500' },
};

export const codigoAtivo = (n: number) => `AT-${String(n).padStart(5, '0')}`;

export interface AtivoResumo {
  id: string;
  codigo: number;
  patrimonio: string | null;
  tipo: string;
  marca: string | null;
  modelo: string | null;
  numeroSerie: string | null;
  hostname: string | null;
  status: StatusAtivo;
  garantiaAte: string | null;
  responsavel: Ref | null;
  setor: (Ref & { unidade: { nome: string } }) | null;
  sala: Ref | null;
  cliente: Ref;
}

export interface HistoricoAtivo {
  id: string;
  tipo: 'CADASTRO' | 'EDICAO' | 'TRANSFERENCIA' | 'STATUS' | 'MANUTENCAO' | 'CHAMADO' | 'TERMO' | 'LICENCA';
  texto: string;
  criadoEm: string;
  autor: Ref | null;
  chamado: { id: string; numero: number } | null;
}

export interface TermoResumo {
  id: string;
  usuarioId: string;
  aceitoEm: string | null;
  canceladoEm: string | null;
  criadoEm: string;
  usuario?: Ref;
  ativo?: { id: string; codigo: number; tipo: string; marca: string | null; modelo: string | null };
}

export interface Ativo extends AtivoResumo {
  especificacoes: string | null;
  observacoes: string | null;
  fornecedor: string | null;
  notaFiscal: string | null;
  dataAquisicao: string | null;
  valorAquisicao: string | null;
  responsavelId: string | null;
  setorId: string | null;
  salaId: string | null;
  clienteId: string;
  criadoEm: string;
  responsavel: (Ref & { email: string; cargo: string | null }) | null;
  cliente: Ref & { principal: boolean };
  historico: HistoricoAtivo[];
  termos: TermoResumo[];
  chamados: { id: string; numero: number; titulo: string; status: StatusChamado; criticidade: Criticidade; criadoEm: string }[];
  licencas: { licenca: { id: string; nome: string; validade: string | null } }[];
}

export interface Termo extends TermoResumo {
  conteudo: string;
  aceiteIp: string | null;
  usuario: Ref & { email: string };
  geradoPor: { nome: string } | null;
  ativo: { id: string; codigo: number; tipo: string; marca: string | null; modelo: string | null };
}

export interface Licenca {
  id: string;
  nome: string;
  fabricante: string | null;
  tipo: 'ASSINATURA' | 'PERPETUA';
  quantidade: number;
  validade: string | null;
  fornecedor: string | null;
  custo: string | null;
  observacoes: string | null;
  ativo: boolean;
  temChave?: boolean;
  emUso?: number;
  ativos?: { ativo: { id: string; codigo: number; tipo: string; marca: string | null; modelo: string | null; hostname: string | null } }[];
}

export interface ItemEstoque {
  id: string;
  nome: string;
  categoria: string | null;
  unidade: string;
  quantidade: number;
  estoqueMinimo: number;
  localizacao: string | null;
  ativo: boolean;
}

export interface MovEstoque {
  id: string;
  tipo: 'ENTRADA' | 'SAIDA' | 'AJUSTE';
  quantidade: number;
  saldoApos: number;
  motivo: string | null;
  custoUnitario: string | null;
  fornecedor: string | null;
  notaFiscal: string | null;
  criadoEm: string;
  usuario: Ref | null;
  retiradoPor: Ref | null;
  chamado: { id: string; numero: number; titulo: string } | null;
  ativo: { id: string; codigo: number; tipo: string } | null;
}

/** "Notebook Dell Latitude" */
export const descricaoAtivo = (a: { tipo: string; marca: string | null; modelo: string | null }) =>
  [a.tipo, a.marca, a.modelo].filter(Boolean).join(' ');

/** 2027-12-31 → 31/12/2027 (sem fuso: é só uma data) */
export const dataBr = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');

export const reais = (v: string | null) =>
  v === null ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// ---------- Fase 4: comunicação ----------

export interface PessoaChat {
  id: string;
  nome: string;
  email?: string;
  perfil?: Perfil;
  cargo: string | null;
  status: StatusDisponibilidade;
  cliente?: string | null;
}

export interface Conversa {
  id: string;
  tipo: 'CANAL' | 'DIRETA';
  nome: string | null;
  descricao: string | null;
  privado: boolean;
  clienteId: string | null;
  arquivado: boolean;
  ultimaMensagemEm: string | null;
  criadoEm: string;
  participando: boolean;
  souAdministrador: boolean;
  silenciada: boolean;
  naoLidas?: number;
  totalMembros?: number;
  ultimaMensagem?: { texto: string; autorNome: string | null; criadoEm: string } | null;
  outro: { id: string; nome: string; status: StatusDisponibilidade; cargo: string | null } | null;
}

export interface AnexoMensagem {
  id: string;
  nomeOriginal: string;
  mimeType: string;
  tamanho: number;
}

export interface Mensagem {
  id: string;
  conversaId: string;
  texto: string;
  autor: { id: string; nome: string } | null;
  sistema: boolean;
  respostaA: { id: string; autorNome: string | null; texto: string } | null;
  anexos: AnexoMensagem[];
  editadaEm: string | null;
  apagadaEm: string | null;
  criadoEm: string;
}

export type Importancia = 'NORMAL' | 'IMPORTANTE' | 'URGENTE';
export type AlcanceComunicado = 'TODOS' | 'EQUIPE_TI' | 'CLIENTE' | 'UNIDADE' | 'SETOR';

export interface ComunicadoResumo {
  id: string;
  titulo: string;
  importancia: Importancia;
  alcance: AlcanceComunicado;
  exigeConfirmacao: boolean;
  fixado: boolean;
  publicadoEm: string;
  expiraEm: string | null;
  expirado: boolean;
  cancelado: boolean;
  autorNome: string | null;
  lidoEm?: string | null;
  confirmadoEm?: string | null;
  total?: number;
  lidos?: number;
  confirmados?: number;
}

export type StatusIncidente = 'INVESTIGANDO' | 'IDENTIFICADO' | 'MONITORANDO' | 'RESOLVIDO';

export const STATUS_INCIDENTE: Record<StatusIncidente, { nome: string; cor: string }> = {
  INVESTIGANDO: { nome: 'Investigando', cor: 'bg-red-100 text-red-700' },
  IDENTIFICADO: { nome: 'Causa identificada', cor: 'bg-amber-100 text-amber-800' },
  MONITORANDO: { nome: 'Monitorando', cor: 'bg-blue-100 text-blue-700' },
  RESOLVIDO: { nome: 'Resolvido', cor: 'bg-emerald-100 text-emerald-700' },
};
