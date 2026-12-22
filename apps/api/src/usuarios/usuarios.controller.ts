import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Perfil, perfil as perfilEnum } from '../db/schema';
import { Perfis, UsuarioAtual } from '../common/decorators';
import { UsuarioAutenticado } from '../common/tipos';
import {
  AtualizarStatusDto,
  AtualizarUsuarioDto,
  CriarUsuarioDto,
  PreferenciasDto,
  RedefinirSenhaDto,
  TrocarSenhaDto,
} from './usuarios.dto';
import { UsuariosService } from './usuarios.service';

const GESTAO: Perfil[] = ['ADMIN', 'GESTOR_TI'];

@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) {}

  // Rotas "me" e fixas vêm antes das rotas com :id

  @Patch('me/status')
  meuStatus(@Body() dto: AtualizarStatusDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.usuarios.atualizarStatus(u.id, dto);
  }

  @Patch('me/senha')
  minhaSenha(@Body() dto: TrocarSenhaDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.usuarios.trocarSenha(u.id, dto);
  }

  @Patch('me/preferencias')
  minhasPreferencias(@Body() dto: PreferenciasDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.usuarios.preferencias(u.id, dto);
  }

  @Perfis(...GESTAO)
  @Get('verificar-email')
  verificarEmail(@Query('email') email = '') {
    return this.usuarios.verificarEmail(email.slice(0, 200));
  }

  @Get('disponibilidade')
  disponibilidade() {
    return this.usuarios.disponibilidadeEquipe();
  }

  @Get()
  listar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Query('perfil') perfil?: Perfil,
    @Query('clienteId') clienteId?: string,
    @Query('busca') busca?: string,
    @Query('ativo') ativo?: string,
  ) {
    return this.usuarios.listar(u, {
      perfil: perfil && perfilEnum.enumValues.includes(perfil) ? perfil : undefined,
      clienteId,
      busca,
      ativo: ativo === undefined ? undefined : ativo === 'true',
    });
  }

  @Perfis(...GESTAO)
  @Post()
  criar(@Body() dto: CriarUsuarioDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.usuarios.criar(dto, u);
  }

  @Perfis(...GESTAO)
  @Patch(':id')
  atualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtualizarUsuarioDto,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.usuarios.atualizar(id, dto, u);
  }

  @Perfis(...GESTAO)
  @Post(':id/redefinir-senha')
  redefinirSenha(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RedefinirSenhaDto,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.usuarios.redefinirSenha(id, dto, u);
  }
}
