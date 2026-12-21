import { and, eq, isNull } from 'drizzle-orm';
import { PERFIS_EQUIPE_TI } from '../common/tipos';
import type { Db, Tx } from '../db/db.module';
import { conversaMembros, conversas, usuarios } from '../db/schema';

type Banco = Db | Tx;

/**
 * Canais com que todo ambiente começa:
 *  - #equipe-ti (só a equipe de TI)
 *  - #geral (TI interna: a organização toda)
 */
export async function criarCanaisPadrao(db: Banco, clientePrincipalId: string | null) {
  await db.insert(conversas).values([
    { tipo: 'CANAL', nome: 'equipe-ti', descricao: 'Conversa da equipe de TI', clienteId: null, entradaAutomatica: true },
    ...(clientePrincipalId
      ? [{ tipo: 'CANAL' as const, nome: 'geral', descricao: 'Avisos e conversas de todos', clienteId: clientePrincipalId, entradaAutomatica: true }]
      : []),
  ]);
}

/** Coloca a pessoa nos canais de entrada automática do escopo dela (chamado ao criar o usuário). */
export async function incluirEmCanaisAutomaticos(db: Banco, usuarioId: string) {
  const u = await db.query.usuarios.findFirst({ where: eq(usuarios.id, usuarioId), columns: { perfil: true, clienteId: true } });
  if (!u) return;
  const ti = PERFIS_EQUIPE_TI.includes(u.perfil);
  const canais = await db
    .select({ id: conversas.id })
    .from(conversas)
    .where(
      and(
        eq(conversas.tipo, 'CANAL'),
        eq(conversas.entradaAutomatica, true),
        eq(conversas.arquivado, false),
        ti ? undefined : u.clienteId ? eq(conversas.clienteId, u.clienteId) : isNull(conversas.id),
      ),
    );
  if (!canais.length) return;
  await db
    .insert(conversaMembros)
    .values(canais.map((c) => ({ conversaId: c.id, usuarioId, administrador: u.perfil === 'ADMIN' || u.perfil === 'GESTOR_TI' })))
    .onConflictDoNothing();
}
