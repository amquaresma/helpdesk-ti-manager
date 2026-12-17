import { Controller, Get, Query } from '@nestjs/common';

import { Perfis } from '../common/decorators';
import { AuditoriaService } from './auditoria.service';

@Controller('auditoria')
@Perfis('ADMIN')
export class AuditoriaController {
  constructor(private readonly auditoria: AuditoriaService) {}

  @Get()
  listar(
    @Query('entidade') entidade?: string,
    @Query('usuarioId') usuarioId?: string,
    @Query('pagina') pagina = '1',
    @Query('porPagina') porPagina = '50',
  ) {
    return this.auditoria.listar({
      entidade,
      usuarioId,
      pagina: Math.max(1, Number(pagina) || 1),
      porPagina: Math.min(200, Math.max(1, Number(porPagina) || 50)),
    });
  }
}
