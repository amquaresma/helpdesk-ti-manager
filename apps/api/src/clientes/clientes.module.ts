import { Global, Module } from '@nestjs/common';
import { SetupModule } from '../setup/setup.module';
import { ClientesController } from './clientes.controller';
import { ClientesService } from './clientes.service';

@Global()
@Module({
  imports: [SetupModule],
  controllers: [ClientesController],
  providers: [ClientesService],
  exports: [ClientesService],
})
export class ClientesModule {}
