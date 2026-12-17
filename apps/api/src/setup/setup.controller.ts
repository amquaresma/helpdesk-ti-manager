import { Body, Controller, Get, Patch, Post } from '@nestjs/common';

import { Perfis, Publico, UsuarioAtual } from '../common/decorators';
import { UsuarioAutenticado } from '../common/tipos';
import { AtualizarConfiguracaoDto, ConcluirSetupDto } from './setup.dto';
import { SetupService } from './setup.service';

@Controller('setup')
export class SetupController {
  constructor(private readonly setup: SetupService) {}

  /** Usado pelo front para decidir entre a tela de instalação e o login. */
  @Publico()
  @Get('status')
  status() {
    return this.setup.status();
  }

  @Publico()
  @Post()
  concluir(@Body() dto: ConcluirSetupDto) {
    return this.setup.concluir(dto);
  }

  @Perfis('ADMIN')
  @Patch('configuracao')
  atualizar(@Body() dto: AtualizarConfiguracaoDto, @UsuarioAtual() usuario: UsuarioAutenticado) {
    return this.setup.atualizar(dto, usuario.id);
  }
}
