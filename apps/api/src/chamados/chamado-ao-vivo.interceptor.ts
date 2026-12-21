import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { TempoReal } from '../tempo-real/tempo-real.service';

/**
 * Qualquer mudança num chamado avisa quem está com ele aberto (a tela recarrega sozinha)
 * e a equipe de TI (as filas se atualizam). Só depois de gravado.
 */
@Injectable()
export class ChamadoAoVivoInterceptor implements NestInterceptor {
  constructor(private readonly tempoReal: TempoReal) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest();
    if (req.method === 'GET') return next.handle();
    return next.handle().pipe(
      tap((resposta: { id?: string } | undefined) => {
        const id: string | undefined = req.params?.id ?? (req.route?.path?.endsWith('/chamados') ? resposta?.id : undefined);
        if (id) this.tempoReal.paraChamado(id, 'chamado:atualizado', { id });
        this.tempoReal.paraEquipeTi('chamados:alterados', { id });
      }),
    );
  }
}
