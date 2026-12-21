import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { from, lastValueFrom, Observable } from 'rxjs';
import { AmbienteContexto } from '../db/db.module';
import { UsuarioAutenticado } from './tipos';

/**
 * Toda requisição de usuário logado roda numa transação marcada com o ambiente dele.
 * Erro em qualquer ponto desfaz tudo o que a requisição gravou.
 */
@Injectable()
export class AmbienteInterceptor implements NestInterceptor {
  constructor(private readonly ctx: AmbienteContexto) {}

  intercept(execucao: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (execucao.getType() !== 'http') return next.handle();
    const usuario: UsuarioAutenticado | undefined = execucao.switchToHttp().getRequest().usuario;
    if (!usuario) return next.handle();
    return from(this.ctx.executar(usuario.ambienteId, () => lastValueFrom(next.handle(), { defaultValue: undefined })));
  }
}
