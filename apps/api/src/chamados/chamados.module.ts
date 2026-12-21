import { Module } from '@nestjs/common';
import { OrganizacaoModule } from '../organizacao/organizacao.module';
import { ChamadosController } from './chamados.controller';
import { ChamadosService } from './chamados.service';
import { RotinasService } from './rotinas.service';
import { SlaService } from './sla.service';

@Module({
  imports: [OrganizacaoModule],
  controllers: [ChamadosController],
  providers: [ChamadosService, SlaService, RotinasService],
  exports: [ChamadosService],
})
export class ChamadosModule {}
