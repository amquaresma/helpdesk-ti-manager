import { BadRequestException, Controller, ForbiddenException, Get, Injectable, Module, Query } from '@nestjs/common';
import { SQL, sql } from 'drizzle-orm';
import { diasEntre, FUSO, hoje, somarDias } from '../common/datas';
import { Perfis, UsuarioAtual } from '../common/decorators';
import { ehEquipeTi, PERFIS_EQUIPE_TI, UsuarioAutenticado } from '../common/tipos';
import { Db, InjectDb } from '../db/db.module';

interface Filtros {
  de: string;
  ate: string;
  clienteId?: string;
  tecnicoId?: string;
  categoriaId?: string;
  setorId?: string;
}

const ABERTOS = sql.raw(`('ABERTO','EM_ATENDIMENTO','AGUARDANDO_SOLICITANTE')`);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const pct = (a: unknown, b: unknown) => (Number(b) ? Math.round((1000 * Number(a)) / Number(b)) / 10 : null);

/**
 * Indicadores. A TI vê tudo (e pode filtrar por cliente); o gestor de uma organização
 * vê só os chamados dela — é o relatório para levar à chefia.
 * Período em datas do fuso da organização, as duas pontas incluídas.
 */
@Injectable()
export class RelatoriosService {
  constructor(@InjectDb() private readonly db: Db) {}

  private async linhas<T>(q: SQL) {
    return (await this.db.execute(q)).rows as T[];
  }

  /** Começo e fim do período como instantes (meia-noite no fuso da organização). */
  private limites(f: Filtros) {
    return {
      ini: sql`((${f.de}::date)::timestamp at time zone ${FUSO})`,
      fim: sql`(((${f.ate}::date) + 1)::timestamp at time zone ${FUSO})`,
    };
  }

  /** Condições sobre o chamado (alias c), respeitando quem pergunta. */
  private escopo(u: UsuarioAutenticado, f: Filtros, alias = 'c'): SQL {
    const c = sql.raw(alias);
    const partes: SQL[] = [sql`true`];
    if (!ehEquipeTi(u.perfil)) partes.push(sql`${c}.cliente_id = ${u.clienteId}`);
    else if (f.clienteId) partes.push(sql`${c}.cliente_id = ${f.clienteId}`);
    if (f.tecnicoId) partes.push(sql`${c}.tecnico_id = ${f.tecnicoId}`);
    if (f.categoriaId) partes.push(sql`${c}.categoria_id = ${f.categoriaId}`);
    if (f.setorId) partes.push(sql`${c}.setor_id = ${f.setorId}`);
    return sql.join(partes, sql` and `);
  }

  async chamados(u: UsuarioAutenticado, f: Filtros) {
    const { ini, fim } = this.limites(f);
    const w = this.escopo(u, f);
    const noPeriodo = (col: string) => sql`(c.${sql.raw(col)} >= ${ini} and c.${sql.raw(col)} < ${fim})`;
    const minutos = (a: string, b: string) => sql`(extract(epoch from (c.${sql.raw(b)} - c.${sql.raw(a)})) / 60)`;

    const [r] = await this.linhas<Record<string, unknown>>(sql`
      select
        count(*) filter (where ${noPeriodo('criado_em')})::int as abertos,
        count(*) filter (where ${noPeriodo('resolvido_em')})::int as resolvidos,
        count(*) filter (where c.status = 'CANCELADO' and ${noPeriodo('criado_em')})::int as cancelados,
        count(*) filter (where c.status in ${ABERTOS})::int as backlog,
        count(*) filter (where c.status in ${ABERTOS} and c.prazo_solucao < now())::int as atrasados_agora,
        count(*) filter (where c.status in ${ABERTOS} and c.tecnico_id is null)::int as sem_tecnico,
        avg(${minutos('criado_em', 'primeira_resposta_em')}) filter (where ${noPeriodo('criado_em')} and c.primeira_resposta_em is not null) as resposta_media,
        percentile_cont(0.5) within group (order by ${minutos('criado_em', 'primeira_resposta_em')}) filter (where ${noPeriodo('criado_em')} and c.primeira_resposta_em is not null) as resposta_mediana,
        avg(${minutos('criado_em', 'resolvido_em')}) filter (where ${noPeriodo('resolvido_em')}) as solucao_media,
        percentile_cont(0.5) within group (order by ${minutos('criado_em', 'resolvido_em')}) filter (where ${noPeriodo('resolvido_em')}) as solucao_mediana,
        count(*) filter (where ${noPeriodo('resolvido_em')} and c.resolvido_em <= c.prazo_solucao)::int as sla_solucao_ok,
        count(*) filter (where ${noPeriodo('criado_em')} and c.primeira_resposta_em is not null and c.primeira_resposta_em <= c.prazo_resposta)::int as sla_resposta_ok,
        count(*) filter (where ${noPeriodo('criado_em')} and (c.primeira_resposta_em is not null or c.prazo_resposta < now()))::int as sla_resposta_base,
        avg(c.avaliacao_nota) filter (where ${noPeriodo('resolvido_em')} and c.avaliacao_nota is not null) as nota_media,
        count(c.avaliacao_nota) filter (where ${noPeriodo('resolvido_em')})::int as avaliacoes,
        count(*) filter (where ${noPeriodo('criado_em')} and c.preventiva_id is not null)::int as preventivas_geradas,
        count(*) filter (where ${noPeriodo('resolvido_em')} and c.preventiva_id is not null)::int as preventivas_concluidas,
        count(*) filter (where c.preventiva_id is not null and c.status in ${ABERTOS} and c.prazo_solucao < now())::int as preventivas_atrasadas
      from chamados c
      where ${w}`);

    const [reab] = await this.linhas<{ n: number }>(sql`
      select count(*)::int as n from chamado_interacoes i join chamados c on c.id = i.chamado_id
       where ${w} and i.tipo = 'STATUS' and i.dados->>'de' = 'RESOLVIDO' and i.dados->>'para' = 'EM_ATENDIMENTO'
         and i.criado_em >= ${ini} and i.criado_em < ${fim}`);

    const notas = await this.linhas<{ nota: number; n: number }>(sql`
      select c.avaliacao_nota as nota, count(*)::int as n from chamados c
       where ${w} and ${noPeriodo('resolvido_em')} and c.avaliacao_nota is not null group by 1 order by 1`);

    // Série: por dia até 2 meses, por semana até 1 ano, depois por mês
    const dias = diasEntre(f.de, f.ate) + 1;
    const g = dias <= 62 ? 'day' : dias <= 370 ? 'week' : 'month';
    const serie = await this.linhas<{ inicio: string; abertos: number; resolvidos: number }>(sql`
      with b as (
        select generate_series(date_trunc(${g}::text, ${f.de}::date::timestamp), date_trunc(${g}::text, ${f.ate}::date::timestamp), ${'1 ' + g}::interval) as inicio
      )
      select to_char(b.inicio, 'YYYY-MM-DD') as inicio,
        (select count(*)::int from chamados c where ${w} and ${noPeriodo('criado_em')}
            and date_trunc(${g}::text, c.criado_em at time zone ${FUSO}) = b.inicio) as abertos,
        (select count(*)::int from chamados c where ${w} and ${noPeriodo('resolvido_em')}
            and date_trunc(${g}::text, c.resolvido_em at time zone ${FUSO}) = b.inicio) as resolvidos
      from b order by b.inicio`);

    const porCategoria = await this.linhas<Record<string, unknown>>(sql`
      select coalesce(cat.nome, 'Sem categoria') as nome,
        count(*) filter (where ${noPeriodo('criado_em')})::int as abertos,
        count(*) filter (where ${noPeriodo('resolvido_em')})::int as resolvidos,
        avg(${minutos('criado_em', 'resolvido_em')}) filter (where ${noPeriodo('resolvido_em')}) as solucao_media
      from chamados c left join categorias cat on cat.id = c.categoria_id
      where ${w} and (${noPeriodo('criado_em')} or ${noPeriodo('resolvido_em')})
      group by 1 order by 2 desc, 1`);

    const porCriticidade = await this.linhas<Record<string, unknown>>(sql`
      select c.criticidade as nome,
        count(*) filter (where ${noPeriodo('criado_em')})::int as abertos,
        count(*) filter (where ${noPeriodo('resolvido_em')})::int as resolvidos,
        count(*) filter (where ${noPeriodo('resolvido_em')} and c.resolvido_em <= c.prazo_solucao)::int as no_prazo,
        avg(${minutos('criado_em', 'resolvido_em')}) filter (where ${noPeriodo('resolvido_em')}) as solucao_media
      from chamados c where ${w} and (${noPeriodo('criado_em')} or ${noPeriodo('resolvido_em')})
      group by 1 order by array_position(array['CRITICA','ALTA','MEDIA','BAIXA']::criticidade[], c.criticidade)`);

    const filtroHoras = !ehEquipeTi(u.perfil)
      ? sql`and a.cliente_id = ${u.clienteId}`
      : f.clienteId
        ? sql`and a.cliente_id = ${f.clienteId}`
        : sql``;
    const porTecnico = await this.linhas<Record<string, unknown>>(sql`
      select u.id, u.nome,
        (select count(*)::int from chamados c where ${w} and c.tecnico_id = u.id and ${noPeriodo('resolvido_em')}) as resolvidos,
        (select count(*)::int from chamados c where ${w} and c.tecnico_id = u.id and ${noPeriodo('resolvido_em')} and c.resolvido_em <= c.prazo_solucao) as no_prazo,
        (select avg(${minutos('criado_em', 'resolvido_em')}) from chamados c where ${w} and c.tecnico_id = u.id and ${noPeriodo('resolvido_em')}) as solucao_media,
        (select avg(c.avaliacao_nota) from chamados c where ${w} and c.tecnico_id = u.id and ${noPeriodo('resolvido_em')} and c.avaliacao_nota is not null) as nota_media,
        (select count(*)::int from chamados c where ${w} and c.tecnico_id = u.id and c.status in ${ABERTOS}) as em_aberto,
        (select coalesce(sum(a.minutos), 0)::int from apontamentos a where a.tecnico_id = u.id
            and a.data between ${f.de}::date and ${f.ate}::date ${filtroHoras}) as minutos_apontados
      from usuarios u
      where u.perfil in ('ADMIN','GESTOR_TI','TECNICO') and (u.ativo or exists (
        select 1 from chamados c where c.tecnico_id = u.id and ${noPeriodo('resolvido_em')}))
      order by 3 desc, 2`);

    const porSetor = await this.linhas<Record<string, unknown>>(sql`
      select coalesce(s.nome, 'Sem setor') as nome, count(*)::int as abertos
      from chamados c left join setores s on s.id = c.setor_id
      where ${w} and ${noPeriodo('criado_em')} group by 1 order by 2 desc, 1 limit 15`);

    const porCliente = ehEquipeTi(u.perfil)
      ? await this.linhas<Record<string, unknown>>(sql`
          select cl.nome, count(*)::int as abertos,
            count(*) filter (where ${noPeriodo('resolvido_em')} and c.resolvido_em <= c.prazo_solucao)::int as no_prazo,
            count(*) filter (where ${noPeriodo('resolvido_em')})::int as resolvidos
          from chamados c join clientes cl on cl.id = c.cliente_id
          where ${w} and (${noPeriodo('criado_em')} or ${noPeriodo('resolvido_em')}) group by 1 order by 2 desc, 1`)
      : [];

    const topSolicitantes = await this.linhas<Record<string, unknown>>(sql`
      select u.nome, s.nome as setor, count(*)::int as abertos
      from chamados c join usuarios u on u.id = c.solicitante_id left join setores s on s.id = u.setor_id
      where ${w} and ${noPeriodo('criado_em')} and c.preventiva_id is null
      group by u.id, u.nome, s.nome order by 3 desc, 1 limit 10`);

    const topEquipamentos = await this.linhas<Record<string, unknown>>(sql`
      select a.id, a.codigo, a.tipo, a.marca, a.modelo, count(*)::int as chamados
      from chamados c join ativos a on a.id = c.ativo_id
      where ${w} and ${noPeriodo('criado_em')} and c.preventiva_id is null
      group by a.id order by 6 desc, 2 limit 10`);

    // Categorias que mais cresceram: compara com o período anterior do mesmo tamanho
    const antDe = somarDias(f.de, -dias);
    const antAte = somarDias(f.de, -1);
    const emAlta = await this.linhas<Record<string, unknown>>(sql`
      select coalesce(cat.nome, 'Sem categoria') as nome,
        count(*) filter (where c.criado_em >= ${ini} and c.criado_em < ${fim})::int as atual,
        count(*) filter (where c.criado_em >= ((${antDe}::date)::timestamp at time zone ${FUSO})
                           and c.criado_em < (((${antAte}::date) + 1)::timestamp at time zone ${FUSO}))::int as anterior
      from chamados c left join categorias cat on cat.id = c.categoria_id
      where ${w} and c.criado_em >= ((${antDe}::date)::timestamp at time zone ${FUSO}) and c.criado_em < ${fim}
      group by 1 having count(*) filter (where c.criado_em >= ${ini}) > 0
      order by (count(*) filter (where c.criado_em >= ${ini}) - count(*) filter (where c.criado_em < ${ini})) desc, 2 desc limit 5`);

    const [inc] = await this.linhas<{ n: number }>(sql`
      select count(*)::int as n from incidentes i
       where i.criado_em >= ${ini} and i.criado_em < ${fim}
         ${!ehEquipeTi(u.perfil) ? sql`and (i.cliente_id is null or i.cliente_id = ${u.clienteId})` : f.clienteId ? sql`and (i.cliente_id is null or i.cliente_id = ${f.clienteId})` : sql``}`);

    const escalacoes = ehEquipeTi(u.perfil)
      ? await this.linhas<Record<string, unknown>>(sql`
          select fo.nome, count(*)::int as total,
            count(*) filter (where e.resolvido_em is null)::int as abertas,
            avg(extract(epoch from (e.resolvido_em - e.aberto_em)) / 3600) filter (where e.resolvido_em is not null) as horas_media
          from escalacoes e join fornecedores fo on fo.id = e.fornecedor_id join chamados c on c.id = e.chamado_id
          where ${w} and e.aberto_em >= ${ini} and e.aberto_em < ${fim}
          group by fo.id, fo.nome order by 2 desc`)
      : [];

    return {
      periodo: { de: f.de, ate: f.ate, granularidade: g === 'day' ? 'dia' : g === 'week' ? 'semana' : 'mes' },
      resumo: {
        abertos: r.abertos,
        resolvidos: r.resolvidos,
        cancelados: r.cancelados,
        backlog: r.backlog,
        atrasadosAgora: r.atrasados_agora,
        semTecnico: r.sem_tecnico,
        reabertos: reab.n,
        respostaMediaMin: num(r.resposta_media),
        respostaMedianaMin: num(r.resposta_mediana),
        solucaoMediaMin: num(r.solucao_media),
        solucaoMedianaMin: num(r.solucao_mediana),
        slaSolucao: pct(r.sla_solucao_ok, r.resolvidos),
        slaResposta: pct(r.sla_resposta_ok, r.sla_resposta_base),
        notaMedia: r.nota_media === null ? null : Math.round(Number(r.nota_media) * 10) / 10,
        avaliacoes: r.avaliacoes,
        incidentes: inc.n,
        preventivas: { geradas: r.preventivas_geradas, concluidas: r.preventivas_concluidas, atrasadas: r.preventivas_atrasadas },
      },
      notas: [1, 2, 3, 4, 5].map((n) => ({ nota: n, total: notas.find((x) => Number(x.nota) === n)?.n ?? 0 })),
      serie,
      porCategoria: porCategoria.map((x) => ({ ...x, solucao_media: num(x.solucao_media) })),
      porCriticidade: porCriticidade.map((x) => ({ ...x, sla: pct(x.no_prazo, x.resolvidos), solucao_media: num(x.solucao_media) })),
      porTecnico: porTecnico.map((x) => ({
        id: x.id,
        nome: x.nome,
        resolvidos: x.resolvidos,
        sla: pct(x.no_prazo, x.resolvidos),
        solucaoMediaMin: num(x.solucao_media),
        notaMedia: x.nota_media === null ? null : Math.round(Number(x.nota_media) * 10) / 10,
        emAberto: x.em_aberto,
        minutosApontados: x.minutos_apontados,
      })),
      porSetor,
      porCliente: porCliente.map((x) => ({ ...x, sla: pct(x.no_prazo, x.resolvidos) })),
      topSolicitantes,
      topEquipamentos,
      emAlta: emAlta.map((x) => ({ ...x, variacao: Number(x.atual) - Number(x.anterior) })),
      escalacoes: escalacoes.map((x) => ({ ...x, horas_media: num(x.horas_media) })),
    };
  }

  /** Linhas para exportar (CSV/Excel). */
  async lista(u: UsuarioAutenticado, f: Filtros) {
    const { ini, fim } = this.limites(f);
    return this.linhas<Record<string, unknown>>(sql`
      select c.numero, c.titulo, c.status, c.criticidade, cat.nome as categoria, cl.nome as cliente,
        so.nome as solicitante, s.nome as setor, t.nome as tecnico,
        c.criado_em, c.primeira_resposta_em, c.resolvido_em, c.prazo_resposta, c.prazo_solucao,
        case when c.resolvido_em is null then null else c.resolvido_em <= c.prazo_solucao end as dentro_sla,
        c.avaliacao_nota, (c.preventiva_id is not null) as preventiva,
        (select coalesce(sum(a.minutos), 0)::int from apontamentos a where a.chamado_id = c.id) as minutos_apontados
      from chamados c
        left join categorias cat on cat.id = c.categoria_id
        left join clientes cl on cl.id = c.cliente_id
        left join usuarios so on so.id = c.solicitante_id
        left join usuarios t on t.id = c.tecnico_id
        left join setores s on s.id = c.setor_id
      where ${this.escopo(u, f)}
        and ((c.criado_em >= ${ini} and c.criado_em < ${fim}) or (c.resolvido_em >= ${ini} and c.resolvido_em < ${fim}))
      order by c.numero
      limit 20000`);
  }

  /** Patrimônio, licenças, estoque, contratos e horas (só a TI). */
  async gestao(f: Filtros) {
    const { ini, fim } = this.limites(f);
    const dia = hoje();
    const ativosPorStatus = await this.linhas(sql`select status, count(*)::int as total from ativos group by 1 order by 2 desc`);
    const ativosPorTipo = await this.linhas(sql`
      select tipo, count(*)::int as total, coalesce(sum(valor_aquisicao), 0) as valor
      from ativos where status <> 'DESCARTADO' group by 1 order by 2 desc limit 12`);
    const [patr] = await this.linhas<Record<string, unknown>>(sql`
      select count(*) filter (where status <> 'DESCARTADO')::int as total,
        coalesce(sum(valor_aquisicao) filter (where status <> 'DESCARTADO'), 0) as valor,
        count(*) filter (where status = 'EM_USO' and responsavel_id is null and sala_id is null)::int as sem_local,
        count(*) filter (where status <> 'DESCARTADO' and garantia_ate between ${dia}::date and ${somarDias(dia, 90)}::date)::int as garantia_vencendo,
        count(*) filter (where status <> 'DESCARTADO' and data_aquisicao < (${dia}::date - interval '5 years'))::int as mais_de_5_anos
      from ativos`);
    const garantias = await this.linhas(sql`
      select id, codigo, tipo, marca, modelo, garantia_ate from ativos
      where status <> 'DESCARTADO' and garantia_ate between ${dia}::date and ${somarDias(dia, 90)}::date
      order by garantia_ate limit 20`);
    const licencas = await this.linhas(sql`
      select l.id, l.nome, l.quantidade, l.validade,
        (select count(*)::int from licenca_ativos la where la.licenca_id = l.id) as em_uso
      from licencas l where l.ativo order by l.validade nulls last, l.nome`);
    const estoqueBaixo = await this.linhas(sql`
      select id, nome, quantidade, estoque_minimo, unidade from itens_estoque
      where ativo and quantidade <= estoque_minimo order by (quantidade - estoque_minimo), nome limit 20`);
    const consumo = await this.linhas(sql`
      select i.id, i.nome, i.unidade, sum(-m.quantidade)::int as saidas,
        count(distinct m.chamado_id)::int as chamados
      from estoque_movimentacoes m join itens_estoque i on i.id = m.item_id
      where m.tipo = 'SAIDA' and m.criado_em >= ${ini} and m.criado_em < ${fim}
      group by i.id order by 4 desc limit 10`);
    const contratosVencendo = await this.linhas(sql`
      select c.id, c.titulo, c.fim, c.valor_mensal, c.renovacao_automatica, f.nome as fornecedor
      from contratos c join fornecedores f on f.id = c.fornecedor_id
      where c.encerrado_em is null and c.fim between ${dia}::date and ${somarDias(dia, 90)}::date
      order by c.fim`);
    const [custos] = await this.linhas<Record<string, unknown>>(sql`
      select coalesce(sum(valor_mensal), 0) as mensal, count(*)::int as vigentes
      from contratos where encerrado_em is null and inicio <= ${dia}::date and (fim is null or fim >= ${dia}::date)`);
    const custoPorFornecedor = await this.linhas(sql`
      select f.nome, sum(c.valor_mensal) as mensal from contratos c join fornecedores f on f.id = c.fornecedor_id
      where c.encerrado_em is null and c.inicio <= ${dia}::date and (c.fim is null or c.fim >= ${dia}::date) and c.valor_mensal is not null
      group by f.nome order by 2 desc limit 10`);
    const horas = await this.linhas(sql`
      select u.nome, sum(a.minutos)::int as minutos, coalesce(sum(a.minutos) filter (where a.faturavel), 0)::int as faturavel
      from apontamentos a join usuarios u on u.id = a.tecnico_id
      where a.data between ${f.de}::date and ${f.ate}::date
      group by u.nome order by 2 desc`);
    return {
      patrimonio: { ...patr, valor: Number(patr.valor), porStatus: ativosPorStatus, porTipo: ativosPorTipo, garantias },
      licencas,
      estoque: { abaixoDoMinimo: estoqueBaixo, consumo },
      contratos: { vencendo: contratosVencendo, custoMensal: Number(custos.mensal), vigentes: custos.vigentes, porFornecedor: custoPorFornecedor },
      horas,
    };
  }
}

function lerFiltros(q: Record<string, string | undefined>): Filtros {
  const data = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d)) ? d : undefined);
  const ate = data(q.ate) ?? hoje();
  const de = data(q.de) ?? somarDias(ate, -29);
  if (de > ate) throw new BadRequestException('A data inicial é depois da final');
  if (diasEntre(de, ate) > 3 * 366) throw new BadRequestException('Período de no máximo 3 anos');
  const id = (v?: string) => (v && UUID.test(v) ? v : undefined);
  return { de, ate, clienteId: id(q.cliente), tecnicoId: id(q.tecnico), categoriaId: id(q.categoria), setorId: id(q.setor) };
}

@Controller('relatorios')
@Perfis(...PERFIS_EQUIPE_TI, 'GESTOR')
export class RelatoriosController {
  constructor(private readonly relatorios: RelatoriosService) {}

  @Get('chamados')
  chamados(@UsuarioAtual() u: UsuarioAutenticado, @Query() q: Record<string, string>) {
    return this.relatorios.chamados(u, lerFiltros(q));
  }

  @Get('chamados/lista')
  lista(@UsuarioAtual() u: UsuarioAutenticado, @Query() q: Record<string, string>) {
    return this.relatorios.lista(u, lerFiltros(q));
  }

  @Get('gestao')
  gestao(@UsuarioAtual() u: UsuarioAutenticado, @Query() q: Record<string, string>) {
    if (!ehEquipeTi(u.perfil)) throw new ForbiddenException('Relatório da equipe de TI');
    return this.relatorios.gestao(lerFiltros(q));
  }
}

@Module({
  controllers: [RelatoriosController],
  providers: [RelatoriosService],
})
export class RelatoriosModule {}
