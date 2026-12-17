import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CriarUnidadeDto {
  /** Obrigatório no modo MSP; ignorado no modo INTERNO. */
  @IsOptional()
  @IsUUID()
  clienteId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nome: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  endereco?: string;
}

export class AtualizarUnidadeDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nome?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  endereco?: string;

  @IsOptional()
  @IsBoolean()
  ativo?: boolean;
}

export class CriarSetorDto {
  @IsUUID()
  unidadeId: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nome: string;
}

export class AtualizarSetorDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nome?: string;

  @IsOptional()
  @IsBoolean()
  ativo?: boolean;
}

export class CriarSalaDto {
  @IsUUID()
  setorId: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  nome: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  andar?: string;
}

export class AtualizarSalaDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  nome?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  andar?: string;

  @IsOptional()
  @IsBoolean()
  ativo?: boolean;
}
