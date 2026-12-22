import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, SQL } from 'drizzle-orm';
import { Db, InjectDb } from '../db/db.module';
import { auditoria } from '../db/schema';

export interface RegistroAuditoria {
  usuarioId?: string | null;
  acao: string;
  entidade: string;
  entidadeId?: string | null;
  /** Frase legível que aparece na tela de auditoria. */
  descricao?: string;
  dados?: unknown;
  ip?: string | null;
}

@Injectable()
export class AuditoriaService {
  constructor(@InjectDb() private readonly db: Db) {}

  /** Registra uma ação. Nunca derruba a operação principal se falhar. */
  async registrar(r: RegistroAuditoria): Promise<void> {
    try {
      await this.db.insert(auditoria).values(r);
    } catch (erro) {
      console.error('Falha ao registrar auditoria', erro);
    }
  }

  async listar(f: { entidade?: string; usuarioId?: string; pagina: number; porPagina: number }) {
    const condicoes: SQL[] = [];
    if (f.entidade) condicoes.push(eq(auditoria.entidade, f.entidade));
    if (f.usuarioId) condicoes.push(eq(auditoria.usuarioId, f.usuarioId));
    const where = condicoes.length ? and(...condicoes) : undefined;

    // Em sequência: dentro da transação do espaço é uma conexão só
    const itens = await this.db.query.auditoria.findMany({
        where,
        orderBy: desc(auditoria.criadoEm),
        offset: (f.pagina - 1) * f.porPagina,
        limit: f.porPagina,
        with: { usuario: { columns: { id: true, nome: true, email: true } } },
      });
    const [{ total }] = await this.db.select({ total: count() }).from(auditoria).where(where);
    return { itens, total, pagina: f.pagina, porPagina: f.porPagina };
  }
}
