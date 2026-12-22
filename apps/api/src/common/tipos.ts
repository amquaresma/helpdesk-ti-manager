import { Perfil } from '../db/schema';

export interface UsuarioAutenticado {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  clienteId: string | null;
  ambienteId: string;
  /** a conta da plataforma por trás deste usuário */
  contaId?: string | null;
}

/** Quem está logado na plataforma (fora de um espaço). */
export interface ContaAutenticada {
  id: string;
  email: string;
  nome: string;
  origem: 'LOCAL' | 'LDAP';
  senhaProvisoria: boolean;
  /** quando a requisição veio de dentro de um espaço */
  ambienteId?: string;
}

/**
 * Dois tipos de sessão:
 *  - da conta (tipo "conta"): página inicial, minha conta, notificações de todos os espaços;
 *  - de um espaço (amb): tudo de dentro do espaço; leva junto a conta (cta).
 * "v" é a versão da sessão da conta: trocar a senha derruba as sessões antigas.
 */
export interface PayloadToken {
  sub: string;
  /** ambiente (espaço) do usuário */
  amb?: string;
  /** conta da plataforma */
  cta?: string;
  tipo?: 'conta';
  v?: number;
}

export const NOMES_PERFIL: Record<Perfil, string> = {
  ADMIN: 'Administrador',
  GESTOR_TI: 'Gestor de TI',
  TECNICO: 'Técnico',
  GESTOR: 'Gestor',
  COLABORADOR: 'Colaborador',
};

/** Perfis que formam a equipe de TI (atendem todos os clientes). */
export const PERFIS_EQUIPE_TI: Perfil[] = ['ADMIN', 'GESTOR_TI', 'TECNICO'];

export function ehEquipeTi(perfil: Perfil): boolean {
  return PERFIS_EQUIPE_TI.includes(perfil);
}

/**
 * Escopo por cliente: equipe de TI vê tudo (retorna null);
 * gestores e colaboradores só enxergam o próprio cliente.
 */
export function clienteDoEscopo(usuario: UsuarioAutenticado): string | null {
  if (ehEquipeTi(usuario.perfil)) return null;
  return usuario.clienteId ?? '00000000-0000-0000-0000-000000000000';
}
