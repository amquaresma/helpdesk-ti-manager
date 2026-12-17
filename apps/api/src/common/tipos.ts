import { Perfil } from '../db/schema';

export interface UsuarioAutenticado {
  id: string;
  nome: string;
  email: string;
  perfil: Perfil;
  clienteId: string | null;
}

export interface PayloadToken {
  sub: string;
}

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
