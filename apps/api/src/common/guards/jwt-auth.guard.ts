import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { eq } from 'drizzle-orm';
import { Db, InjectDb } from '../../db/db.module';
import { usuarios } from '../../db/schema';
import { CHAVE_PUBLICO } from '../decorators';
import { PayloadToken, UsuarioAutenticado } from '../tipos';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    @InjectDb() private readonly db: Db,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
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

    // Consulta o banco a cada requisição: usuário desativado perde o acesso na hora.
    const [usuario] = await this.db
      .select({
        id: usuarios.id,
        nome: usuarios.nome,
        email: usuarios.email,
        perfil: usuarios.perfil,
        clienteId: usuarios.clienteId,
        ativo: usuarios.ativo,
      })
      .from(usuarios)
      .where(eq(usuarios.id, payload.sub));
    if (!usuario || !usuario.ativo) throw new UnauthorizedException('Usuário inativo');

    const { ativo: _ativo, ...autenticado } = usuario;
    req.usuario = autenticado satisfies UsuarioAutenticado;
    return true;
  }
}
