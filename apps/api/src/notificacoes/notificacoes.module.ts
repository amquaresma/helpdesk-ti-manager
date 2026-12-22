import { Controller, Get, Global, Injectable, Module, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { and, count, desc, eq, inArray } from 'drizzle-orm';
import { UsuarioAtual } from '../common/decorators';
import { UsuarioAutenticado } from '../common/tipos';
import { AmbienteContexto, Db, InjectDb } from '../db/db.module';
import { TempoReal } from '../tempo-real/tempo-real.service';
import { notificacoes } from '../db/schema';
import { EmailService } from '../integracoes/email.service';

export interface NovaNotificacao {
  titulo: string;
  texto?: string;
  link?: string;
}

@Injectable()
export class NotificacoesService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly email: EmailService,
    private readonly ctx: AmbienteContexto,
    private readonly tempoReal: TempoReal,
  ) {}

  /** Envia a mesma notificação para várias pessoas (ignora repetidos e quem causou o evento). */
  async notificar(usuarioIds: (string | null | undefined)[], n: NovaNotificacao, exceto?: string) {
    const destinos = [...new Set(usuarioIds.filter((id): id is string => !!id && id !== exceto))];
    if (destinos.length === 0) return;
    try {
      await this.db.insert(notificacoes).values(destinos.map((usuarioId) => ({ usuarioId, ...n })));
    } catch (erro) {
      console.error('Falha ao criar notificação', erro);
    }
    // Sino atualiza na hora
    this.tempoReal.paraSino(destinos, { titulo: n.titulo, link: n.link ?? null, ambienteId: this.ctx.atual() });
    // E-mail vai em segundo plano, e só se a operação for gravada: a tela não espera o servidor de e-mail
    this.ctx.emSegundoPlanoAposConfirmar(() => this.email.enviarNotificacao(destinos, n));
  }

  async listar(usuarioId: string) {
    // Em sequência: dentro da transação do espaço é uma conexão só
    const itens = await this.db.query.notificacoes.findMany({
      where: eq(notificacoes.usuarioId, usuarioId),
      orderBy: desc(notificacoes.criadoEm),
      limit: 30,
    });
    const [{ naoLidas }] = await this.db
      .select({ naoLidas: count() })
      .from(notificacoes)
      .where(and(eq(notificacoes.usuarioId, usuarioId), eq(notificacoes.lida, false)));
    return { itens, naoLidas };
  }

  async marcarLida(usuarioId: string, ids?: string[]) {
    await this.db
      .update(notificacoes)
      .set({ lida: true })
      .where(
        and(
          eq(notificacoes.usuarioId, usuarioId),
          eq(notificacoes.lida, false),
          ids ? inArray(notificacoes.id, ids) : undefined,
        ),
      );
    return { ok: true };
  }
}

@Controller('notificacoes')
export class NotificacoesController {
  constructor(private readonly notificacoes: NotificacoesService) {}

  @Get()
  listar(@UsuarioAtual() u: UsuarioAutenticado) {
    return this.notificacoes.listar(u.id);
  }

  @Patch(':id/lida')
  lida(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.notificacoes.marcarLida(u.id, [id]);
  }

  @Post('ler-todas')
  lerTodas(@UsuarioAtual() u: UsuarioAutenticado) {
    return this.notificacoes.marcarLida(u.id);
  }
}

@Global()
@Module({
  controllers: [NotificacoesController],
  providers: [NotificacoesService],
  exports: [NotificacoesService],
})
export class NotificacoesModule {}
