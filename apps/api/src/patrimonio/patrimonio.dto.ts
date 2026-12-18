import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { statusAtivo, StatusAtivo } from '../db/schema';

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const VALOR = /^\d{1,10}(\.\d{1,2})?$/;

/** Campos opcionais aceitam null para "limpar". */
const Limpavel = () => ValidateIf((_, v) => v !== null && v !== undefined);

class CamposAtivo {
  @IsOptional() @Limpavel() @IsString() @MaxLength(60) patrimonio?: string | null;

  @IsOptional() @Limpavel() @IsString() @MaxLength(80) marca?: string | null;
  @IsOptional() @Limpavel() @IsString() @MaxLength(120) modelo?: string | null;
  @IsOptional() @Limpavel() @IsString() @MaxLength(120) numeroSerie?: string | null;
  @IsOptional() @Limpavel() @IsString() @MaxLength(120) hostname?: string | null;
  @IsOptional() @Limpavel() @IsString() @MaxLength(2000) especificacoes?: string | null;
  @IsOptional() @Limpavel() @IsString() @MaxLength(2000) observacoes?: string | null;

  @IsOptional() @IsIn(statusAtivo.enumValues) status?: StatusAtivo;

  /** Modo MSP: obrigatório. Modo interno: ignorado. */
  @IsOptional() @IsUUID() clienteId?: string;
  @IsOptional() @Limpavel() @IsUUID() responsavelId?: string | null;
  @IsOptional() @Limpavel() @IsUUID() setorId?: string | null;
  @IsOptional() @Limpavel() @IsUUID() salaId?: string | null;

  @IsOptional() @Limpavel() @IsString() @MaxLength(120) fornecedor?: string | null;
  @IsOptional() @Limpavel() @IsString() @MaxLength(60) notaFiscal?: string | null;
  @IsOptional() @Limpavel() @Matches(DATA, { message: 'Data de aquisição inválida' }) dataAquisicao?: string | null;
  @IsOptional() @Limpavel() @Matches(VALOR, { message: 'Valor inválido (use 1234.56)' }) valorAquisicao?: string | null;
  @IsOptional() @Limpavel() @Matches(DATA, { message: 'Data de garantia inválida' }) garantiaAte?: string | null;

  /** Ao trocar o responsável, já gera o termo para ele aceitar. */
  @IsOptional() @IsBoolean() gerarTermo?: boolean;
}

export class AtivoDto extends CamposAtivo {
  @IsString() @MinLength(2, { message: 'Informe o tipo do equipamento' }) @MaxLength(60) tipo: string;
}

export class AtualizarAtivoDto extends CamposAtivo {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(60) tipo?: string;
}

export class AnotacaoDto {
  @IsString() @MinLength(3, { message: 'Descreva o que foi feito' }) @MaxLength(5000) texto: string;
}

export class ImportarDto {
  @IsArray()
  @ArrayMaxSize(2000, { message: 'No máximo 2000 linhas por importação' })
  @IsObject({ each: true })
  linhas: Record<string, unknown>[];

  /** true = só valida e mostra o que aconteceria */
  @IsBoolean() simular: boolean;

  @IsOptional() @IsUUID() clienteId?: string;
}

export class LicencaDto {
  @IsString() @MinLength(2) @MaxLength(120) nome: string;
  @IsOptional() @Limpavel() @IsString() @MaxLength(80) fabricante?: string | null;
  @IsIn(['ASSINATURA', 'PERPETUA']) tipo: 'ASSINATURA' | 'PERPETUA';
  @Type(() => Number) @IsInt() @Min(1) quantidade: number;
  @IsOptional() @Limpavel() @Matches(DATA, { message: 'Validade inválida' }) validade?: string | null;
  /** Só manda quando quer trocar. "" limpa. */
  @IsOptional() @IsString() @MaxLength(2000) chave?: string;
  @IsOptional() @Limpavel() @IsString() @MaxLength(120) fornecedor?: string | null;
  @IsOptional() @Limpavel() @Matches(VALOR, { message: 'Custo inválido (use 1234.56)' }) custo?: string | null;
  @IsOptional() @Limpavel() @IsString() @MaxLength(2000) observacoes?: string | null;
  @IsOptional() @IsBoolean() ativo?: boolean;
}

export class VincularLicencaDto {
  @IsUUID() ativoId: string;
}
