import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ParametrosService } from '../integracoes/parametros.service';
import { ChamadosService } from './chamados.service';

const UMA_HORA = 60 * 60 * 1000;

/** Tarefas periódicas do atendimento. Roda 1 minuto depois de subir e depois a cada hora. */
@Injectable()
export class RotinasService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Rotinas');
  private timers: NodeJS.Timeout[] = [];

  constructor(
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

  async executar() {
    try {
      const { fecharResolvidosAposDias } = await this.parametros.obter('chamados');
      const n = await this.chamados.fecharResolvidosAntigos(fecharResolvidosAposDias);
      if (n) this.log.log(`${n} chamado(s) resolvido(s) fechado(s) automaticamente`);
      return n;
    } catch (e) {
      this.log.error(`Falha na rotina de fechamento: ${(e as Error).message}`);
      return 0;
    }
  }
}
