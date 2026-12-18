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
  setupConcluido: boolean;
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
