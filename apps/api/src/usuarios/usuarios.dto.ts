import { Perfil, perfil, StatusDisponibilidade, statusDisponibilidade } from '../db/schema';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class CriarUsuarioDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nome: string;

  @IsEmail({}, { message: 'Informe um e-mail válido' })
  email: string;

  /** Senha PROVISÓRIA, só quando o e-mail ainda não tem conta na plataforma (a pessoa troca no primeiro acesso). */
  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'A senha precisa ter pelo menos 8 caracteres' })
  senha?: string;

  @IsIn(perfil.enumValues)
  perfil: Perfil;

  /** Só para GESTOR/COLABORADOR no modo MSP. */
  @IsOptional()
  @IsUUID()
  clienteId?: string;

  @IsOptional()
  @IsUUID()
  setorId?: string;

  @IsOptional()
  @IsUUID()
  salaId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  cargo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  telefone?: string;
}

export class AtualizarUsuarioDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nome?: string;

  @IsOptional()
  @IsEmail({}, { message: 'Informe um e-mail válido' })
  email?: string;

  @IsOptional()
  @IsIn(perfil.enumValues)
  perfil?: Perfil;

  @IsOptional()
  @IsUUID()
  clienteId?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  setorId?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  salaId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  cargo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  telefone?: string;

  @IsOptional()
  @IsBoolean()
  ativo?: boolean;

  /** Só admin: vincula a conta a um usuário do AD (a senha passa a ser a da rede). null desvincula. */
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  usuarioRede?: string | null;
}

export class PreferenciasDto {
  @IsBoolean()
  receberEmail: boolean;
}

export class AtualizarStatusDto {
  @IsIn(statusDisponibilidade.enumValues)
  status: StatusDisponibilidade;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  statusMensagem?: string;

  /** Onde a pessoa está agora — informado por ela mesma. */
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  salaId?: string | null;
}

export class RedefinirSenhaDto {
  @IsString()
  @MinLength(8, { message: 'A senha precisa ter pelo menos 8 caracteres' })
  novaSenha: string;
}

export class TrocarSenhaDto {
  @IsString()
  senhaAtual: string;

  @IsString()
  @MinLength(8, { message: 'A senha precisa ter pelo menos 8 caracteres' })
  novaSenha: string;
}
