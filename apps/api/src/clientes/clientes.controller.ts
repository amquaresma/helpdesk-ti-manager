import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';

import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Perfis, UsuarioAtual } from '../common/decorators';
import { UsuarioAutenticado } from '../common/tipos';
import { ClientesService } from './clientes.service';

class CriarClienteDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nome: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  documento?: string;
}

class AtualizarClienteDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nome?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  documento?: string;

  @IsOptional()
  @IsBoolean()
  ativo?: boolean;
}

@Controller('clientes')
export class ClientesController {
  constructor(private readonly clientes: ClientesService) {}

  @Get()
  listar(@UsuarioAtual() usuario: UsuarioAutenticado) {
    return this.clientes.listar(usuario);
  }

  @Perfis('ADMIN', 'GESTOR_TI')
  @Post()
  criar(@Body() dto: CriarClienteDto, @UsuarioAtual() usuario: UsuarioAutenticado) {
    return this.clientes.criar(dto, usuario.id);
  }

  @Perfis('ADMIN', 'GESTOR_TI')
  @Patch(':id')
  atualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtualizarClienteDto,
    @UsuarioAtual() usuario: UsuarioAutenticado,
  ) {
    return this.clientes.atualizar(id, dto, usuario.id);
  }
}
