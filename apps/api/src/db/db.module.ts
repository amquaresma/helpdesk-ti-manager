import { Global, Inject, Injectable, Logger, Module, OnApplicationShutdown } from '@nestjs/common';
import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Client, Pool } from 'pg';
import { ambienteAtual, dbConsciente, definirPapelApp, depoisDeConfirmar, executarNoAmbiente, executarSeparado, modoAmbientes } from './contexto';
import * as schema from './schema';

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export const DB = Symbol('DB');
const BASE = Symbol('DB_BASE');
const POOL = Symbol('POOL');

/** Injeta a conexão do Drizzle: constructor(@InjectDb() private readonly db: Db) */
export const InjectDb = () => Inject(DB);

const log = new Logger('Banco');

/** Conexão que assume o papel helpdesk_app antes de ser entregue para qualquer consulta. */
class ClienteComPapel extends Client {}
// O pool chama connect(callback); o resto do código, connect() com promise
const connectOriginal = Client.prototype.connect as unknown as (this: Client) => Promise<unknown>;
Object.defineProperty(ClienteComPapel.prototype, 'connect', {
  value(this: Client, callback?: (err?: Error) => void) {
    const pronto = connectOriginal
      .call(this)
      .then(() => this.query('set role helpdesk_app'))
      .then(() => this);
    if (!callback) return pronto;
    pronto.then(() => callback(), (e: Error) => callback(e));
  },
});

/**
 * Conecta como o papel "helpdesk_app" (criado pela migration), que obedece ao RLS.
 * Superusuário — e o usuário "postgres" do Supabase — ignoram RLS; esse papel não.
 */
async function criarPool(): Promise<Pool> {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.DB_CONEXOES ?? 10),
  });
  const { rows } = await pool.query<{ pode: boolean }>(
    `select coalesce((select pg_has_role(current_user, 'helpdesk_app', 'MEMBER')
                      from pg_roles where rolname = 'helpdesk_app'), false) as pode`,
  );
  const usarPapel = rows[0].pode;
  definirPapelApp(usarPapel);
  if (usarPapel) {
    // Descarta as conexões abertas antes desta configuração
    await pool.end();
    const comPapel = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.DB_CONEXOES ?? 10),
      Client: ClienteComPapel,
    });
    await verificarIsolamento(comPapel);
    return comPapel;
  }
  await verificarIsolamento(pool);
  return pool;
}

/** Recusa subir em modo multi se o banco não estiver garantindo o isolamento. */
async function verificarIsolamento(pool: Pool) {
  const { rows } = await pool.query<{ ignora: boolean; usuario: string; semRls: string | null }>(`
    select (r.rolsuper or r.rolbypassrls) as ignora, current_user as usuario,
           (select string_agg(c.relname, ', ')
              from pg_class c
              join pg_attribute a on a.attrelid = c.oid and a.attname = 'ambiente_id' and not a.attisdropped
             where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
               -- tabelas da plataforma (contas): ligam conta a espaço, sem dado de dentro do espaço
               and c.relname not in ('conta_espacos', 'convites')
               and not (c.relrowsecurity and c.relforcerowsecurity)) as "semRls"
      from pg_roles r where r.rolname = current_user`);
  const { ignora, usuario, semRls } = rows[0];
  const problemas: string[] = [];
  if (ignora) problemas.push(`o usuário "${usuario}" ignora RLS e não foi possível assumir o papel helpdesk_app`);
  if (semRls) problemas.push(`tabelas sem RLS: ${semRls}`);
  if (problemas.length === 0) return;

  const texto = `Isolamento entre ambientes incompleto: ${problemas.join('; ')}.`;
  if (modoAmbientes() === 'multi') throw new Error(`${texto} Corrija antes de usar MODO_AMBIENTES=multi.`);
  log.warn(`${texto} (No modo único isso não expõe dados de ninguém.)`);
}

/** Atalhos para rodar código dentro de um ambiente (rotinas, login, cadastro). */
@Injectable()
export class AmbienteContexto {
  constructor(@Inject(BASE) private readonly base: Db) {}

  executar<T>(ambienteId: string, fn: () => Promise<T>) {
    return executarNoAmbiente(this.base, ambienteId, fn);
  }

  separado<T>(ambienteId: string, fn: () => Promise<T>) {
    return executarSeparado(this.base, ambienteId, fn);
  }

  atual() {
    return ambienteAtual();
  }

  /** Roda fn (em segundo plano, no mesmo ambiente) só depois que o que está sendo gravado for confirmado. */
  emSegundoPlanoAposConfirmar(fn: () => Promise<unknown>) {
    const id = ambienteAtual();
    depoisDeConfirmar(() => {
      void this.separado(id, fn).catch((e) => log.warn(`Tarefa em segundo plano falhou: ${(e as Error).message}`));
    });
  }
}

@Global()
@Module({
  providers: [
    { provide: POOL, useFactory: criarPool },
    { provide: BASE, inject: [POOL], useFactory: (pool: Pool): Db => drizzle(pool, { schema }) },
    { provide: DB, inject: [BASE], useFactory: (base: Db): Db => dbConsciente(base) },
    AmbienteContexto,
  ],
  exports: [DB, AmbienteContexto],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(POOL) private readonly pool: Pool) {}

  async onApplicationShutdown() {
    await this.pool.end();
  }
}

/** Código do Postgres para violação de UNIQUE. */
export function ehViolacaoUnica(erro: unknown): boolean {
  const e = erro as { code?: string; cause?: { code?: string } };
  return e?.code === '23505' || e?.cause?.code === '23505';
}
