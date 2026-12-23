import { AsyncLocalStorage } from 'node:async_hooks';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from './schema';

type Base = NodePgDatabase<typeof schema>;
type TxBase = Parameters<Parameters<Base['transaction']>[0]>[0];

/**
 * Ambiente da requisição atual.
 * Tudo o que roda dentro de executarNoAmbiente() usa a MESMA transação, que começa com
 * set_config('app.ambiente_id') — é esse valor que as políticas de RLS do Postgres conferem.
 */
interface Contexto {
  ambienteId: string;
  tx: TxBase;
  aberto: boolean;
  /** o que só pode acontecer se tudo for gravado (e-mail, por exemplo) */
  aoConfirmar: (() => void)[];
  /** o que precisa ser desfeito fora do banco se der erro (arquivo já gravado, por exemplo) */
  aoDesfazer: (() => void)[];
}

const armazem = new AsyncLocalStorage<Contexto>();

let usarPapelApp = false;
/** Ligado pelo DbModule quando o usuário do banco pode assumir o papel helpdesk_app. */
export function definirPapelApp(usar: boolean) {
  usarPapelApp = usar;
}

/** "unico" (padrão, instalação própria) ou "multi" (nuvem: qualquer um cria o seu ambiente). */
/**
 * multi (padrão): plataforma com contas e vários espaços (a nuvem, o Codespace).
 * unico: instalação própria de UMA organização (o docker compose de produção já define).
 */
export function modoAmbientes(): 'unico' | 'multi' {
  return process.env.MODO_AMBIENTES === 'unico' ? 'unico' : 'multi';
}

export function ambienteAtual(): string {
  const c = armazem.getStore();
  if (!c?.aberto) throw new Error('Nenhum ambiente ativo neste ponto do código');
  return c.ambienteId;
}

export function temAmbiente(): boolean {
  return !!armazem.getStore()?.aberto;
}

/**
 * Roda fn dentro do ambiente: uma transação com o ambiente marcado.
 * Se já está no mesmo ambiente, reaproveita a transação atual.
 */
export async function executarNoAmbiente<T>(base: Base, ambienteId: string, fn: () => Promise<T>): Promise<T> {
  const atual = armazem.getStore();
  if (atual?.aberto) {
    if (atual.ambienteId === ambienteId) return fn();
    throw new Error('Troca de ambiente no meio de uma operação');
  }
  const pendentes: (() => void)[] = [];
  const desfazer: (() => void)[] = [];
  let resultado: T;
  try {
    resultado = await base.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.ambiente_id', ${ambienteId}, true)`);
      // Reforço para poolers em modo transação, onde o "set role" da conexão pode não valer
      if (usarPapelApp) await tx.execute(sql`set local role helpdesk_app`);
      const ctx: Contexto = { ambienteId, tx, aberto: true, aoConfirmar: pendentes, aoDesfazer: desfazer };
      try {
        return await armazem.run(ctx, fn);
      } finally {
        ctx.aberto = false;
      }
    });
  } catch (erro) {
    armazem.exit(() => desfazer.forEach((f) => f()));
    throw erro;
  }
  // Confirmado: dispara o que estava esperando, fora desta transação
  armazem.exit(() => pendentes.forEach((f) => f()));
  return resultado;
}

/**
 * Agenda fn para depois que a transação do ambiente for confirmada.
 * Se a requisição der erro e desfizer tudo, fn não roda (ninguém recebe e-mail de algo que não aconteceu).
 */
export function seDesfizer(fn: () => void) {
  armazem.getStore()?.aoDesfazer.push(fn);
}

export function depoisDeConfirmar(fn: () => void) {
  const c = armazem.getStore();
  if (c?.aberto) c.aoConfirmar.push(fn);
  else fn();
}

/**
 * Para trabalho em segundo plano (e-mail, por exemplo): roda numa transação própria,
 * que não depende da requisição que a disparou já ter terminado ou não.
 */
export function executarSeparado<T>(base: Base, ambienteId: string, fn: () => Promise<T>): Promise<T> {
  return armazem.exit(() => executarNoAmbiente(base, ambienteId, fn));
}

/**
 * O "db" que os serviços recebem: dentro de um ambiente vira a transação dele;
 * fora (login, cadastro, rotinas), é a conexão comum — e aí o RLS não deixa ver dado de ninguém.
 */
export function dbConsciente(base: Base): Base {
  return new Proxy(base, {
    get(alvo, prop) {
      const c = armazem.getStore();
      if (c && !c.aberto) {
        throw new Error('Acesso ao banco depois que a requisição terminou: use executarSeparado()');
      }
      const fonte = (c ? c.tx : alvo) as object;
      const valor = Reflect.get(fonte, prop, fonte);
      return typeof valor === 'function' ? valor.bind(fonte) : valor;
    },
  });
}
