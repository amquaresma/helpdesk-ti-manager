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
