import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { criticidade, Criticidade, StatusChamado, tentouReiniciar } from '../db/schema';

export class CriarChamadoDto {
  @IsString()
  @MinLength(5, { message: 'O título precisa ter pelo menos 5 caracteres' })
  @MaxLength(150)
  titulo: string;

  @IsString()
  @MinLength(10, { message: 'Descreva o problema com pelo menos 10 caracteres' })
  @MaxLength(10000)
  descricao: string;

  @IsIn(criticidade.enumValues, { message: 'Criticidade inválida' })
  criticidade: Criticidade;

  @IsOptional()
  @IsUUID()
  categoriaId?: string;

  @IsIn(tentouReiniciar.enumValues)
  tentouReiniciar: (typeof tentouReiniciar.enumValues)[number];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  observacoes?: string;

  /** Onde está o problema. Se omitido, usa o local do solicitante. */
  @IsOptional()
  @IsUUID()
  salaId?: string;

  /** Só a equipe de TI pode abrir em nome de outra pessoa. */
  @IsOptional()
  @IsUUID()
  solicitanteId?: string;

  /** Equipamento com problema (patrimônio). */
  @IsOptional()
  @IsUUID()
  ativoId?: string;

  /** Modo MSP: cliente do chamado quando o solicitante é da equipe de TI. */
  @IsOptional()
  @IsUUID()
  clienteId?: string;
}

export class AtualizarChamadoDto {
  @IsOptional()
  @IsIn(criticidade.enumValues)
  criticidade?: Criticidade;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  categoriaId?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  ativoId?: string | null;
}

export const STATUS_ALTERAVEIS = [
  'EM_ATENDIMENTO',
  'AGUARDANDO_SOLICITANTE',
  'RESOLVIDO',
  'FECHADO',
  'CANCELADO',
] as const satisfies readonly StatusChamado[];

export class AlterarStatusDto {
  @IsIn(STATUS_ALTERAVEIS)
  status: (typeof STATUS_ALTERAVEIS)[number];

  /** Obrigatório para aguardar, resolver, cancelar e reabrir. */
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  texto?: string;
}

export class ComentarDto {
  @IsString()
  @MinLength(1, { message: 'Escreva uma mensagem' })
  @MaxLength(10000)
  texto: string;

  /** Nota interna: só a equipe de TI vê. */
  @IsOptional()
  @IsBoolean()
  interna?: boolean;
}

export class AtribuirDto {
  @IsUUID()
  tecnicoId: string;
}

export class AvaliarDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  nota: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comentario?: string;
}

export class VincularArtigoDto {
  @IsUUID()
  artigoId: string;
}

export class AnexarDto {
  /** Opcional: liga os arquivos a um comentário. */
  @IsOptional()
  @IsUUID()
  interacaoId?: string;
}

class ItemSlaDto {
  @IsIn(criticidade.enumValues)
  criticidade: Criticidade;

  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(525600)
  respostaMin: number;

  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(525600)
  solucaoMin: number;
}

export class AtualizarSlaDto {
  @ValidateNested({ each: true })
  @Type(() => ItemSlaDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  itens: ItemSlaDto[];
}
