import { Module } from '@nestjs/common';
import { OrganizacaoModule } from '../organizacao/organizacao.module';
import { ImportacaoService } from './importacao.service';
import { LicencasService } from './licencas.service';
import { PatrimonioController } from './patrimonio.controller';
import { PatrimonioService } from './patrimonio.service';

@Module({
  imports: [OrganizacaoModule],
  controllers: [PatrimonioController],
  providers: [PatrimonioService, ImportacaoService, LicencasService],
  exports: [PatrimonioService],
})
export class PatrimonioModule {}
