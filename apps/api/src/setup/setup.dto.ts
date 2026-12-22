import { modoOperacao } from '../db/schema';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

class AdminInicialDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nome: string;

  @IsEmail({}, { message: 'Informe um e-mail válido' })
  email: string;

  @IsString()
  @MinLength(8, { message: 'A senha precisa ter pelo menos 8 caracteres' })
  senha: string;
}

/** Criar um espaço (quem já tem conta: só os dados da organização). */
export class CriarEspacoDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nomeOrganizacao: string;

  /** Endereço do ambiente (modo multi): /entrar/<slug>. Sem ele, é gerado do nome. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  slug?: string;

  @IsIn(modoOperacao.enumValues, { message: 'Modo deve ser INTERNO ou MSP' })
  modo: (typeof modoOperacao.enumValues)[number];

  @IsOptional()
  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'Cor deve estar no formato #RRGGBB' })
  corPrimaria?: string;

  /** Modo multi: aceite dos termos de uso e da política de privacidade */
  @IsOptional()
  @IsBoolean()
  aceiteTermos?: boolean;
}

/** Formulário antigo / instalação: organização e administrador (a conta é criada junto). */
export class ConcluirSetupDto extends CriarEspacoDto {
  @ValidateNested()
  @Type(() => AdminInicialDto)
  admin: AdminInicialDto;
}

export class AtualizarConfiguracaoDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nomeOrganizacao?: string;

  @IsOptional()
  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'Cor deve estar no formato #RRGGBB' })
  corPrimaria?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  logoUrl?: string;
}
