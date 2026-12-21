import { Body, Controller, Get, Ip, Param, Patch, Post, Query } from '@nestjs/common';

import { Perfis, Publico, UsuarioAtual } from '../common/decorators';
import { UsuarioAutenticado } from '../common/tipos';
import { AtualizarConfiguracaoDto, ConcluirSetupDto } from './setup.dto';
import { SetupService } from './setup.service';

@Controller()
export class SetupController {
  constructor(private readonly setup: SetupService) {}

  /** Para o monitor/despertador: confirma que a API e o banco respondem. */
  @Publico()
  @Get('saude')
  saude() {
    return this.setup.saude();
  }

  /** Antes do login: instalação, cadastro ou tela de login de um ambiente (?ambiente=slug). */
  @Publico()
  @Get('setup/status')
  status(@Query('ambiente') slug?: string) {
    return this.setup.status(slug?.slice(0, 40));
  }

  /** Cria um ambiente (modo único: a instalação; modo multi: "Criar meu ambiente"). */
  @Publico()
  @Post('setup')
  criar(@Body() dto: ConcluirSetupDto, @Ip() ip: string) {
    return this.setup.criar(dto, ip);
  }

  @Publico()
  @Get('ambientes/disponivel/:slug')
  disponivel(@Param('slug') slug: string) {
    return this.setup.disponivel(slug.slice(0, 60));
  }

  /** Dados do ambiente de quem está logado (nome, cor, modo…). */
  @Get('ambientes/atual')
  atual() {
    return this.setup.atual();
  }

  @Perfis('ADMIN')
  @Patch('setup/configuracao')
  atualizar(@Body() dto: AtualizarConfiguracaoDto, @UsuarioAtual() usuario: UsuarioAutenticado) {
    return this.setup.atualizar(dto, usuario.id);
  }
}
