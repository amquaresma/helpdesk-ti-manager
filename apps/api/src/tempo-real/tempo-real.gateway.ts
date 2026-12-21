import { Logger, Module } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { eq } from 'drizzle-orm';
import type { Server, Socket } from 'socket.io';
import { ChamadosModule } from '../chamados/chamados.module';
import { ChamadosService } from '../chamados/chamados.service';
import { ChatModule } from '../chat/chat.module';
import { ChatService } from '../chat/chat.service';
import { ehEquipeTi, PayloadToken, UsuarioAutenticado } from '../common/tipos';
import { AmbienteContexto, Db, InjectDb } from '../db/db.module';
import { usuarios } from '../db/schema';
import { TempoReal } from './tempo-real.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SocketComUsuario = Socket & { data: { usuario: UsuarioAutenticado } };

/**
 * Conexão em tempo real do navegador. Entra com o mesmo token do login;
 * só recebe avisos do próprio ambiente e do que tem permissão de ver.
 */
@WebSocketGateway({ path: '/api/socket.io', serveClient: false })
export class TempoRealGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly log = new Logger('TempoReal');

  constructor(
    private readonly jwt: JwtService,
    private readonly ctx: AmbienteContexto,
    @InjectDb() private readonly db: Db,
    private readonly tempoReal: TempoReal,
    private readonly chamados: ChamadosService,
    private readonly chat: ChatService,
  ) {}

  afterInit(servidor: Server) {
    this.tempoReal.definirServidor(servidor);
    // Autentica no aperto de mão: sem token válido, nem conecta
    servidor.use((socket, next) => {
      this.autenticar(socket).then(
        (u) => {
          socket.data.usuario = u;
          next();
        },
        () => next(new Error('Sessão expirada ou inválida')),
      );
    });
  }

  private async autenticar(socket: Socket): Promise<UsuarioAutenticado> {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string') throw new Error('sem token');
    const payload = await this.jwt.verifyAsync<PayloadToken>(token);
    if (!payload.amb) throw new Error('token antigo');
    const [u] = await this.ctx.executar(payload.amb, () =>
      this.db
        .select({
          id: usuarios.id,
          nome: usuarios.nome,
          email: usuarios.email,
          perfil: usuarios.perfil,
          clienteId: usuarios.clienteId,
          ativo: usuarios.ativo,
        })
        .from(usuarios)
        .where(eq(usuarios.id, payload.sub)),
    );
    if (!u?.ativo) throw new Error('inativo');
    const { ativo: _a, ...resto } = u;
    return { ...resto, ambienteId: payload.amb } as UsuarioAutenticado;
  }

  handleConnection(socket: SocketComUsuario) {
    const u = socket.data.usuario;
    void socket.join([`u:${u.id}`, `amb:${u.ambienteId}`, ...(ehEquipeTi(u.perfil) ? [`ti:${u.ambienteId}`] : [])]);
  }

  /** Abriu a tela de um chamado: passa a receber as mudanças dele (se puder ver). */
  @SubscribeMessage('chamado:acompanhar')
  async acompanhar(@ConnectedSocket() socket: SocketComUsuario, @MessageBody() id: unknown) {
    const u = socket.data.usuario;
    if (typeof id !== 'string' || !UUID.test(id)) return { ok: false };
    try {
      await this.ctx.executar(u.ambienteId, () => this.chamados.detalhar(id, u));
    } catch {
      return { ok: false };
    }
    await socket.join(`c:${id}`);
    return { ok: true };
  }

  @SubscribeMessage('chamado:sair')
  async sair(@ConnectedSocket() socket: SocketComUsuario, @MessageBody() id: unknown) {
    if (typeof id === 'string') await socket.leave(`c:${id}`);
    return { ok: true };
  }

  /** "Fulano está digitando…" — só membros da conversa avisam e recebem. Nada vai para o banco. */
  @SubscribeMessage('chat:digitando')
  async digitando(@ConnectedSocket() socket: SocketComUsuario, @MessageBody() conversaId: unknown) {
    const u = socket.data.usuario;
    if (typeof conversaId !== 'string' || !UUID.test(conversaId)) return;
    try {
      const membros = await this.ctx.executar(u.ambienteId, () => this.chat.membrosSeParticipa(conversaId, u.id));
      if (!membros) return;
      socket
        .to(membros.filter((id) => id !== u.id).map((id) => `u:${id}`))
        .emit('chat:digitando', { conversaId, usuario: { id: u.id, nome: u.nome } });
    } catch (e) {
      this.log.debug(`digitando: ${(e as Error).message}`);
    }
  }
}

@Module({
  imports: [ChamadosModule, ChatModule],
  providers: [TempoRealGateway],
})
export class TempoRealGatewayModule {}
