import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Db, InjectDb } from '../db/db.module';
import { Criticidade, criticidade, slaCriticidade } from '../db/schema';
import { AtualizarSlaDto } from './chamados.dto';

export interface Prazos {
  respostaMin: number;
  solucaoMin: number;
}

/** Usado se a tabela não tiver a linha (ex.: alguém apagou). */
const PADRAO: Record<Criticidade, Prazos> = {
  CRITICA: { respostaMin: 30, solucaoMin: 240 },
  ALTA: { respostaMin: 60, solucaoMin: 480 },
  MEDIA: { respostaMin: 240, solucaoMin: 1440 },
  BAIXA: { respostaMin: 480, solucaoMin: 4320 },
};

@Injectable()
export class SlaService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly auditoria: AuditoriaService,
  ) {}

  async obter(): Promise<Record<Criticidade, Prazos>> {
    const linhas = await this.db.select().from(slaCriticidade);
    const resultado = { ...PADRAO };
    for (const l of linhas) resultado[l.criticidade] = { respostaMin: l.respostaMin, solucaoMin: l.solucaoMin };
    return resultado;
  }

  /** Prazos contados a partir da abertura do chamado. */
  async calcularPrazos(c: Criticidade, abertura: Date) {
    const p = (await this.obter())[c];
    return {
      prazoResposta: new Date(abertura.getTime() + p.respostaMin * 60_000),
      prazoSolucao: new Date(abertura.getTime() + p.solucaoMin * 60_000),
    };
  }

  async atualizar(dto: AtualizarSlaDto, usuarioId: string) {
    for (const i of dto.itens) {
      if (i.respostaMin > i.solucaoMin) {
        throw new BadRequestException(`${i.criticidade}: o prazo de resposta não pode passar o de solução`);
      }
    }
    for (const i of dto.itens) {
      await this.db
        .insert(slaCriticidade)
        .values(i)
        .onConflictDoUpdate({
          target: [slaCriticidade.ambienteId, slaCriticidade.criticidade],
          set: { respostaMin: i.respostaMin, solucaoMin: i.solucaoMin },
        });
    }
    await this.auditoria.registrar({
      usuarioId,
      acao: 'ATUALIZAR',
      entidade: 'SLA',
      descricao: 'Alterou os prazos de SLA',
      dados: dto.itens,
    });
    return this.obter();
  }

  static ordem(): readonly Criticidade[] {
    return criticidade.enumValues;
  }
}
