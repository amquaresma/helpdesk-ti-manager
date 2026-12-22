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
import { contaEspacos, contas, usuarios } from '../db/schema';
import { TempoReal } from './tempo-real.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Na página inicial a conexão é só da conta (usuario vazio): recebe apenas o sino. */
type SocketComUsuario = Socket & { data: { usuario?: UsuarioAutenticado; sinos: string[] } };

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
        (d) => {
          socket.data.usuario = d.usuario;
          socket.data.sinos = d.sinos;
          next();
        },
        () => next(new Error('Sessão expirada ou inválida')),
      );
    });
  }

  private async autenticar(socket: Socket): Promise<{ usuario?: UsuarioAutenticado; sinos: string[] }> {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string') throw new Error('sem token');
    const payload = await this.jwt.verifyAsync<PayloadToken>(token);
    const contaId = payload.tipo === 'conta' ? payload.sub : payload.cta;
    const conta = contaId ? await this.db.query.contas.findFirst({ where: eq(contas.id, contaId), columns: { versaoSessao: true } }) : undefined;
    if (contaId && (!conta || conta.versaoSessao !== (payload.v ?? 1))) throw new Error('sessão antiga');
    // O sino escuta os usuários da conta em todos os espaços dela
    const sinos = contaId
      ? (await this.db.select({ id: contaEspacos.usuarioId }).from(contaEspacos).where(eq(contaEspacos.contaId, contaId))).map((v) => v.id)
      : [];
    if (payload.tipo === 'conta') return { sinos };
    if (!payload.amb) throw new Error('token antigo');
    const amb = payload.amb;
    const [u] = await this.ctx.executar(amb, () =>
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
    return { usuario: { ...resto, ambienteId: amb } as UsuarioAutenticado, sinos: sinos.length ? sinos : [u.id] };
  }

  handleConnection(socket: SocketComUsuario) {
    const u = socket.data.usuario;
    const sinos = (socket.data.sinos ?? []).map((id: string) => `n:${id}`);
    if (!u) return void socket.join(sinos);
    void socket.join([`u:${u.id}`, `amb:${u.ambienteId}`, ...(ehEquipeTi(u.perfil) ? [`ti:${u.ambienteId}`] : []), ...sinos]);
  }

  /** Abriu a tela de um chamado: passa a receber as mudanças dele (se puder ver). */
  @SubscribeMessage('chamado:acompanhar')
  async acompanhar(@ConnectedSocket() socket: SocketComUsuario, @MessageBody() id: unknown) {
    const u = socket.data.usuario;
    if (!u) return { ok: false };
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
    if (!u) return;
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
