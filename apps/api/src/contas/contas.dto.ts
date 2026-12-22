import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Perfil } from '../db/schema';

const SENHA = { message: 'A senha precisa ter pelo menos 8 caracteres' };

export class CadastroDto {
  @IsString()
  @MinLength(2, { message: 'Informe o seu nome' })
  @MaxLength(120)
  nome: string;

  @IsEmail({}, { message: 'Informe um e-mail válido' })
  @MaxLength(200)
  email: string;

  @IsString()
  @MinLength(8, SENHA)
  @MaxLength(200)
  senha: string;

  @IsOptional()
  @IsBoolean()
  aceiteTermos?: boolean;

  /** Código do convite (libera o cadastro mesmo com o cadastro público fechado) */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  convite?: string;
}

export class LoginContaDto {
  /** E-mail (ou usuário de rede, quando informado o espaço) */
  @IsString()
  @MinLength(1, { message: 'Informe o e-mail' })
  @MaxLength(200)
  login: string;

  @IsString()
  @MinLength(1, { message: 'Informe a senha' })
  @MaxLength(200)
  senha: string;

  /** Espaço da tela de login (para o login de rede dele) */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  espaco?: string;
}

export class AtualizarContaDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nome?: string;

  @IsOptional()
  @IsEmail({}, { message: 'Informe um e-mail válido' })
  @MaxLength(200)
  email?: string;

  /** Obrigatória para trocar o e-mail */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  senhaAtual?: string;

  @IsOptional()
  @IsBoolean()
  passoAPassoOculto?: boolean;
}

export class SenhaContaDto {
  /** Dispensada quando a senha atual é provisória (acabou de entrar com ela) */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  senhaAtual?: string;

  @IsString()
  @MinLength(8, SENHA)
  @MaxLength(200)
  novaSenha: string;
}

export class EsqueciDto {
  @IsEmail({}, { message: 'Informe um e-mail válido' })
  @MaxLength(200)
  email: string;
}

export class RedefinirDto {
  @IsString()
  @MinLength(20)
  @MaxLength(200)
  token: string;

  @IsString()
  @MinLength(8, SENHA)
  @MaxLength(200)
  novaSenha: string;
}

class ItemLido {
  @IsString()
  @MaxLength(40)
  espaco: string;

  @IsUUID()
  id: string;
}

export class LerNotificacoesDto {
  /** Sem itens: marca todas, de todos os espaços */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ItemLido)
  itens?: ItemLido[];
}

export const PERFIS_CONVITE: Perfil[] = ['COLABORADOR', 'GESTOR', 'TECNICO', 'GESTOR_TI'];

export class ConviteDto {
  @IsIn(PERFIS_CONVITE, { message: 'Perfil inválido para convite' })
  perfil: Perfil;

  @IsOptional()
  @IsUUID()
  clienteId?: string;

  /** Só e-mails deste domínio, ex.: prefeitura.sp.gov.br */
  @IsOptional()
  @ValidateIf((o) => o.dominio !== null && o.dominio !== '')
  @Matches(/^@?[a-z0-9.-]+\.[a-z]{2,}$/i, { message: 'Domínio inválido (ex.: empresa.com.br)' })
  dominio?: string | null;

  /** Validade em dias (vazio: não expira) */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  dias?: number | null;
}
