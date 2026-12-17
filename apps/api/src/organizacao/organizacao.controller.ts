import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Perfil } from '../db/schema';
import { Perfis, UsuarioAtual } from '../common/decorators';
import { UsuarioAutenticado } from '../common/tipos';
import {
  AtualizarSalaDto,
  AtualizarSetorDto,
  AtualizarUnidadeDto,
  CriarSalaDto,
  CriarSetorDto,
  CriarUnidadeDto,
} from './organizacao.dto';
import { OrganizacaoService } from './organizacao.service';

const GESTAO: Perfil[] = ['ADMIN', 'GESTOR_TI'];

@Controller('organizacao')
export class OrganizacaoController {
  constructor(private readonly org: OrganizacaoService) {}

  @Get('arvore')
  arvore(@UsuarioAtual() usuario: UsuarioAutenticado, @Query('clienteId') clienteId?: string) {
    return this.org.arvore(usuario, clienteId);
  }

  @Perfis(...GESTAO)
  @Post('unidades')
  criarUnidade(@Body() dto: CriarUnidadeDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.org.criarUnidade(dto, u.id);
  }

  @Perfis(...GESTAO)
  @Patch('unidades/:id')
  atualizarUnidade(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtualizarUnidadeDto,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.org.atualizarUnidade(id, dto, u.id);
  }

  @Perfis(...GESTAO)
  @Post('setores')
  criarSetor(@Body() dto: CriarSetorDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.org.criarSetor(dto, u.id);
  }

  @Perfis(...GESTAO)
  @Patch('setores/:id')
  atualizarSetor(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtualizarSetorDto,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.org.atualizarSetor(id, dto, u.id);
  }

  @Perfis(...GESTAO)
  @Post('salas')
  criarSala(@Body() dto: CriarSalaDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.org.criarSala(dto, u.id);
  }

  @Perfis(...GESTAO)
  @Patch('salas/:id')
  atualizarSala(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtualizarSalaDto,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.org.atualizarSala(id, dto, u.id);
  }
}
