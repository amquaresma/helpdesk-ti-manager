import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { eq } from 'drizzle-orm';
import { AmbienteContexto, Db, InjectDb } from '../../db/db.module';
import { contas, usuarios } from '../../db/schema';
import { CHAVE_CONTA, CHAVE_PUBLICO } from '../decorators';
import { ContaAutenticada, PayloadToken, UsuarioAutenticado } from '../tipos';

const EXPIRADA = 'Sessão expirada ou inválida';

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
    const alvos = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(CHAVE_PUBLICO, alvos)) return true;

    const req = ctx.switchToHttp().getRequest();
    const [tipo, token] = (req.headers.authorization ?? '').split(' ');
    if (tipo !== 'Bearer' || !token) throw new UnauthorizedException('Faça login para continuar');

    let payload: PayloadToken;
    try {
      payload = await this.jwt.verifyAsync<PayloadToken>(token);
    } catch {
      throw new UnauthorizedException(EXPIRADA);
    }

    // Rotas da plataforma (conta): aceitam a sessão da conta ou a de um espaço
    if (this.reflector.getAllAndOverride<boolean>(CHAVE_CONTA, alvos)) {
      const contaId = payload.tipo === 'conta' ? payload.sub : payload.cta;
      if (!contaId) throw new UnauthorizedException(EXPIRADA);
      req.conta = { ...(await this.conta(contaId, payload.v)), ...(payload.amb && { ambienteId: payload.amb }) } satisfies ContaAutenticada;
      return true;
    }

    // Rotas de dentro de um espaço: precisam da sessão do espaço
    if (!payload.amb) throw new UnauthorizedException(payload.tipo === 'conta' ? 'Escolha um espaço para continuar' : EXPIRADA);

    // Consulta o banco a cada requisição: usuário desativado perde o acesso na hora.
    // Dentro do ambiente do token: um token de outro ambiente simplesmente não acha ninguém.
    const [usuario] = await this.ctx.executar(payload.amb, () =>
      this.db
        .select({
          id: usuarios.id,
          nome: usuarios.nome,
          email: usuarios.email,
          perfil: usuarios.perfil,
          clienteId: usuarios.clienteId,
          ativo: usuarios.ativo,
          contaId: usuarios.contaId,
          versaoSessao: contas.versaoSessao,
        })
        .from(usuarios)
        .leftJoin(contas, eq(contas.id, usuarios.contaId))
        .where(eq(usuarios.id, payload.sub)),
    );
    if (!usuario || !usuario.ativo) throw new UnauthorizedException('Usuário inativo');
    // Senha trocada (ou conta desvinculada) depois do login: sessão antiga não vale mais
    if (payload.cta && (payload.cta !== usuario.contaId || (payload.v ?? 1) !== usuario.versaoSessao)) {
      throw new UnauthorizedException(EXPIRADA);
    }

    const { ativo: _ativo, versaoSessao: _v, ...resto } = usuario;
    req.usuario = { ...resto, ambienteId: payload.amb } satisfies UsuarioAutenticado;
    return true;
  }

  private async conta(id: string, versao?: number) {
    const c = await this.db.query.contas.findFirst({
      where: eq(contas.id, id),
      columns: { id: true, email: true, nome: true, origem: true, senhaProvisoria: true, versaoSessao: true },
    });
    if (!c || (versao ?? 1) !== c.versaoSessao) throw new UnauthorizedException(EXPIRADA);
    const { versaoSessao: _v, ...resto } = c;
    return resto;
  }
}
