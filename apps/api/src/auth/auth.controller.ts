import { Body, Controller, Get, HttpCode, Ip, Post } from '@nestjs/common';
import { IsOptional, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { Publico, UsuarioAtual } from '../common/decorators';
import { UsuarioAutenticado } from '../common/tipos';
import { AuthService } from './auth.service';

class LoginDto {
  /** E-mail ou usuário de rede (joao, EMPRESA\\joao, joao@empresa.local) */
  @ValidateIf((o) => !o.email)
  @IsString()
  @MinLength(1, { message: 'Informe o e-mail ou usuário' })
  @MaxLength(200)
  login?: string;

  /** Nome antigo do campo, ainda aceito */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  email?: string;

  @IsString()
  @MinLength(1, { message: 'Informe a senha' })
  senha: string;

  /** Endereço do ambiente (só no modo multi) */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  ambiente?: string;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Publico()
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto, @Ip() ip: string) {
    return this.auth.login((dto.login ?? dto.email)!, dto.senha, ip, dto.ambiente);
  }

  @Get('me')
  me(@UsuarioAtual() usuario: UsuarioAutenticado) {
    return this.auth.perfil(usuario.id);
  }
}
