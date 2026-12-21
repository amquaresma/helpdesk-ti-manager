import { Module } from '@nestjs/common';
import { OrganizacaoModule } from '../organizacao/organizacao.module';
import { ChamadosController } from './chamados.controller';
import { ChamadosService } from './chamados.service';
import { SlaService } from './sla.service';

@Module({
  imports: [OrganizacaoModule],
  controllers: [ChamadosController],
  providers: [ChamadosService, SlaService],
  exports: [ChamadosService],
})
export class ChamadosModule {}
