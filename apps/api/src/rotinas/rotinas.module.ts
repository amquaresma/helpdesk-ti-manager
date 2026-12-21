import { Controller, Injectable, Logger, Module, OnApplicationBootstrap, OnApplicationShutdown, Post } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { AmbienteContexto, Db, InjectDb } from '../db/db.module';
import { ambientes } from '../db/schema';
import { ChamadosModule } from '../chamados/chamados.module';
import { ChamadosService } from '../chamados/chamados.service';
import { Perfis } from '../common/decorators';
import { FornecedoresModule, FornecedoresService } from '../fornecedores/fornecedores.module';
import { ParametrosService } from '../integracoes/parametros.service';
import { PreventivasModule, PreventivasService } from '../preventivas/preventivas.module';

const UMA_HORA = 60 * 60 * 1000;

/**
 * Tarefas periódicas, em cada ambiente: fechar resolvidos antigos, abrir as preventivas do dia
 * e avisar/renovar contratos. Roda 1 minuto depois de subir e depois a cada hora.
 * Tudo é idempotente: rodar de novo não duplica nada.
 */
@Injectable()
export class RotinasService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Rotinas');
  private timers: NodeJS.Timeout[] = [];

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly ctx: AmbienteContexto,
    private readonly chamados: ChamadosService,
    private readonly parametros: ParametrosService,
    private readonly preventivas: PreventivasService,
    private readonly fornecedores: FornecedoresService,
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
    const lista = await this.db.select({ id: ambientes.id, slug: ambientes.slug }).from(ambientes).where(eq(ambientes.ativo, true));
    for (const amb of lista) {
      try {
        const r = await this.ctx.executar(amb.id, () => this.executarNoAmbiente());
        const partes = [
          r.fechados && `${r.fechados} chamado(s) resolvido(s) fechado(s)`,
          r.preventivas && `${r.preventivas} preventiva(s) aberta(s)`,
          r.contratos.avisos && `${r.contratos.avisos} aviso(s) de contrato`,
          r.contratos.renovados && `${r.contratos.renovados} contrato(s) renovado(s)`,
        ].filter(Boolean);
        if (partes.length) this.log.log(`[${amb.slug}] ${partes.join(', ')}`);
      } catch (e) {
        this.log.error(`[${amb.slug}] Falha nas rotinas: ${(e as Error).message}`);
      }
    }
  }

  /** Só o ambiente atual (botão "rodar agora" e testes). Cada tarefa no seu ponto de salvamento. */
  async executarNoAmbiente() {
    const { fecharResolvidosAposDias } = await this.parametros.obter('chamados');
    const fechados = await this.db.transaction(() => this.chamados.fecharResolvidosAntigos(fecharResolvidosAposDias));
    const preventivas = await this.preventivas.gerarPendentes();
    const contratos = await this.db.transaction(() => this.fornecedores.rotinaVencimentos());
    return { fechados, preventivas, contratos };
  }
}

@Controller()
@Perfis('ADMIN', 'GESTOR_TI')
export class RotinasController {
  constructor(private readonly rotinas: RotinasService) {}

  /** Roda agora todas as rotinas do ambiente (normalmente rodam de hora em hora). */
  @Post('rotinas/executar')
  executar() {
    return this.rotinas.executarNoAmbiente();
  }

  /** Mantido por compatibilidade (Configurações → "rodar agora"). */
  @Post('chamados/rotinas/fechar-resolvidos')
  async fecharResolvidos() {
    const r = await this.rotinas.executarNoAmbiente();
    return { fechados: r.fechados };
  }
}

@Module({
  imports: [ChamadosModule, PreventivasModule, FornecedoresModule],
  controllers: [RotinasController],
  providers: [RotinasService],
})
export class RotinasModule {}
