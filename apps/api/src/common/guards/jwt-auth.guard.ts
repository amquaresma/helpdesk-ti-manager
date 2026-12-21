import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { eq } from 'drizzle-orm';
import { AmbienteContexto, Db, InjectDb } from '../../db/db.module';
import { usuarios } from '../../db/schema';
import { CHAVE_PUBLICO } from '../decorators';
import { PayloadToken, UsuarioAutenticado } from '../tipos';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    @InjectDb() private readonly db: Db,
    private readonly ctx: AmbienteContexto,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    // WebSocket autentica no aperto de mão (TempoRealGateway)
    if (ctx.getType() !== 'http') return true;
    const publico = this.reflector.getAllAndOverride<boolean>(CHAVE_PUBLICO, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (publico) return true;

    const req = ctx.switchToHttp().getRequest();
    const [tipo, token] = (req.headers.authorization ?? '').split(' ');
    if (tipo !== 'Bearer' || !token) throw new UnauthorizedException('Faça login para continuar');

    let payload: PayloadToken;
    try {
      payload = await this.jwt.verifyAsync<PayloadToken>(token);
    } catch {
      throw new UnauthorizedException('Sessão expirada ou inválida');
    }
    // Token antigo (antes dos ambientes) não diz de onde é: precisa entrar de novo
    if (!payload.amb) throw new UnauthorizedException('Sessão expirada ou inválida');

    // Consulta o banco a cada requisição: usuário desativado perde o acesso na hora.
    // Dentro do ambiente do token: um token de outro ambiente simplesmente não acha ninguém.
    const [usuario] = await this.ctx.executar(payload.amb, () => this.db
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
    if (!usuario || !usuario.ativo) throw new UnauthorizedException('Usuário inativo');

    const { ativo: _ativo, ...resto } = usuario;
    req.usuario = { ...resto, ambienteId: payload.amb } satisfies UsuarioAutenticado;
    return true;
  }
}
