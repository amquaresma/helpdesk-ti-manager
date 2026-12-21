import { ArrayMaxSize, IsArray, IsBoolean, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CriarCanalDto {
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  nome: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  descricao?: string;

  @IsOptional()
  @IsBoolean()
  privado?: boolean;

  /** null/ausente = canal só da equipe de TI */
  @IsOptional()
  @IsUUID()
  clienteId?: string;

  /** Canal da organização (TI interna: todos; gestor: a organização dele) sem precisar saber o id */
  @IsOptional()
  @IsBoolean()
  organizacao?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  membros?: string[];
}

export class EditarCanalDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  nome?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  descricao?: string;

  @IsOptional()
  @IsBoolean()
  arquivado?: boolean;
}

export class AdicionarMembrosDto {
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  usuarioIds: string[];
}

export class NovaDiretaDto {
  @IsUUID()
  usuarioId: string;
}

export class EditarMensagemDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  texto: string;
}

export class SilenciarDto {
  @IsBoolean()
  silenciada: boolean;
}

/** Vem como multipart (texto + arquivos) */
export class EnviarMensagemDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  texto?: string;

  @IsOptional()
  @IsUUID()
  respostaAId?: string;
}
