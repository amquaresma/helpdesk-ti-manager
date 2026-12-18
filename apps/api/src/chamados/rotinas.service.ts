import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { AmbienteContexto, Db, InjectDb } from '../db/db.module';
import { ambientes } from '../db/schema';
import { ParametrosService } from '../integracoes/parametros.service';
import { ChamadosService } from './chamados.service';

const UMA_HORA = 60 * 60 * 1000;

/** Tarefas periódicas do atendimento. Roda 1 minuto depois de subir e depois a cada hora. */
@Injectable()
export class RotinasService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Rotinas');
  private timers: NodeJS.Timeout[] = [];

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly ctx: AmbienteContexto,
    private readonly chamados: ChamadosService,
    private readonly parametros: ParametrosService,
  ) {}

  onApplicationBootstrap() {
    if (process.env.ROTINAS === 'false') return;
    this.timers.push(setTimeout(() => this.executar(), 60_000).unref());
    this.timers.push(setInterval(() => this.executar(), UMA_HORA).unref());
  }

  onApplicationShutdown() {
    this.timers.forEach(clearTimeout);
  }

  /** Roda em cada ambiente ativo, um de cada vez, cada um com as próprias regras. */
  async executar() {
    let total = 0;
    const lista = await this.db.select({ id: ambientes.id, slug: ambientes.slug }).from(ambientes).where(eq(ambientes.ativo, true));
    for (const amb of lista) {
      try {
        const n = await this.ctx.executar(amb.id, () => this.executarNoAmbiente());
        if (n) this.log.log(`[${amb.slug}] ${n} chamado(s) resolvido(s) fechado(s) automaticamente`);
        total += n;
      } catch (e) {
        this.log.error(`[${amb.slug}] Falha na rotina de fechamento: ${(e as Error).message}`);
      }
    }
    return total;
  }

  /** Só o ambiente atual (usado pelo botão "rodar agora" de Configurações). */
  async executarNoAmbiente() {
    const { fecharResolvidosAposDias } = await this.parametros.obter('chamados');
    return this.chamados.fecharResolvidosAntigos(fecharResolvidosAposDias);
  }
}
