import { Download, Printer } from "lucide-react";
import { ReactNode, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import {
  Barras,
  ComTabela,
  GraficoLinhas,
  Indicador,
} from "../componentes/graficos";
import {
  Alerta,
  Botao,
  Cabecalho,
  Cartao,
  Entrada,
  Selecao,
} from "../componentes/ui";
import {
  baixarCsv,
  dataBr,
  duracao,
  hojeIso,
  horas,
  moeda,
  percentual,
  somarDiasIso,
} from "../formatos";
import { useSessao } from "../sessao";
import {
  Categoria,
  Cliente,
  codigoAtivo,
  CRITICIDADES,
  Criticidade,
  EQUIPE_TI,
  MembroEquipe,
} from "../tipos";

interface Relatorio {
  periodo: { de: string; ate: string; granularidade: "dia" | "semana" | "mes" };
  resumo: {
    abertos: number;
    resolvidos: number;
    cancelados: number;
    backlog: number;
    atrasadosAgora: number;
    semTecnico: number;
    reabertos: number;
    respostaMediaMin: number | null;
    respostaMedianaMin: number | null;
    solucaoMediaMin: number | null;
    solucaoMedianaMin: number | null;
    slaSolucao: number | null;
    slaResposta: number | null;
    notaMedia: number | null;
    avaliacoes: number;
    incidentes: number;
    preventivas: { geradas: number; concluidas: number; atrasadas: number };
  };
  notas: { nota: number; total: number }[];
  serie: { inicio: string; abertos: number; resolvidos: number }[];
  porCategoria: {
    nome: string;
    abertos: number;
    resolvidos: number;
    solucao_media: number | null;
  }[];
  porCriticidade: {
    nome: string;
    abertos: number;
    resolvidos: number;
    sla: number | null;
    solucao_media: number | null;
  }[];
  porTecnico: {
    id: string;
    nome: string;
    resolvidos: number;
    sla: number | null;
    solucaoMediaMin: number | null;
    notaMedia: number | null;
    emAberto: number;
    minutosApontados: number;
  }[];
  porSetor: { nome: string; abertos: number }[];
  porCliente: { nome: string; abertos: number; sla: number | null }[];
  topSolicitantes: { nome: string; setor: string | null; abertos: number }[];
  topEquipamentos: {
    id: string;
    codigo: number;
    tipo: string;
    marca: string | null;
    modelo: string | null;
    chamados: number;
  }[];
  emAlta: { nome: string; atual: number; anterior: number; variacao: number }[];
  escalacoes: {
    nome: string;
    total: number;
    abertas: number;
    horas_media: number | null;
  }[];
}

interface Gestao {
  patrimonio: {
    total: number;
    valor: number;
    sem_local: number;
    garantia_vencendo: number;
    mais_de_5_anos: number;
    porStatus: { status: string; total: number }[];
    porTipo: { tipo: string; total: number; valor: string }[];
    garantias: {
      id: string;
      codigo: number;
      tipo: string;
      modelo: string | null;
      garantia_ate: string;
    }[];
  };
  licencas: {
    id: string;
    nome: string;
    quantidade: number;
    validade: string | null;
    em_uso: number;
  }[];
  estoque: {
    abaixoDoMinimo: {
      id: string;
      nome: string;
      quantidade: number;
      estoque_minimo: number;
      unidade: string;
    }[];
    consumo: {
      id: string;
      nome: string;
      unidade: string;
      saidas: number;
      chamados: number;
    }[];
  };
  contratos: {
    vencendo: {
      id: string;
      titulo: string;
      fim: string;
      valor_mensal: string | null;
      renovacao_automatica: boolean;
      fornecedor: string;
    }[];
    custoMensal: number;
    vigentes: number;
    porFornecedor: { nome: string; mensal: string }[];
  };
  horas: { nome: string; minutos: number; faturavel: number }[];
}

const NOMES_STATUS_ATIVO: Record<string, string> = {
  EM_USO: "Em uso",
  DISPONIVEL: "Disponível",
  EM_MANUTENCAO: "Em manutenção",
  EMPRESTADO: "Emprestado",
  DESCARTADO: "Descartado",
};

const PERIODOS = [
  { rotulo: "7 dias", dias: 7 },
  { rotulo: "30 dias", dias: 30 },
  { rotulo: "90 dias", dias: 90 },
  { rotulo: "12 meses", dias: 365 },
];

function rotuloSerie(inicio: string, g: Relatorio["periodo"]["granularidade"]) {
  const [a, m, d] = inicio.split("-");
  if (g === "mes")
    return new Date(Number(a), Number(m) - 1, 1).toLocaleDateString("pt-BR", {
      month: "short",
      year: "2-digit",
    });
  return `${d}/${m}`;
}

export default function Relatorios() {
  const { usuario, config } = useSessao();
  const ti = !!usuario && EQUIPE_TI.includes(usuario.perfil);
  const msp = config?.modo === "MSP";
  const [aba, setAba] = useState<"chamados" | "gestao">("chamados");
  const [de, setDe] = useState(somarDiasIso(hojeIso(), -29));
  const [ate, setAte] = useState(hojeIso());
  const [filtros, setFiltros] = useState({
    cliente: "",
    tecnico: "",
    categoria: "",
  });
  const [dados, setDados] = useState<Relatorio | null>(null);
  const [gestao, setGestao] = useState<Gestao | null>(null);
  const [erro, setErro] = useState("");
  const [opcoes, setOpcoes] = useState<{
    clientes: Cliente[];
    tecnicos: MembroEquipe[];
    categorias: Categoria[];
  }>({ clientes: [], tecnicos: [], categorias: [] });

  const consulta = useMemo(() => {
    const q = new URLSearchParams({ de, ate });
    Object.entries(filtros).forEach(([k, v]) => v && q.set(k, v));
    return q.toString();
  }, [de, ate, filtros]);

  useEffect(() => {
    if (!ti) return;
    Promise.all([
      msp ? api<Cliente[]>("/clientes") : Promise.resolve([]),
      api<MembroEquipe[]>("/usuarios/disponibilidade"),
      api<Categoria[]>("/categorias"),
    ])
      .then(([clientes, tecnicos, categorias]) =>
        setOpcoes({ clientes, tecnicos, categorias }),
      )
      .catch(() => {});
  }, [ti, msp]);

  useEffect(() => {
    setErro("");
    const t = setTimeout(() => {
      if (aba === "chamados")
        api<Relatorio>(`/relatorios/chamados?${consulta}`)
          .then(setDados)
          .catch((e) => setErro(e.message));
      else
        api<Gestao>(`/relatorios/gestao?${consulta}`)
          .then(setGestao)
          .catch((e) => setErro(e.message));
    }, 200);
    return () => clearTimeout(t);
  }, [consulta, aba]);

  async function exportar() {
    const linhas = await api<Record<string, any>[]>(
      `/relatorios/chamados/lista?${consulta}`,
    );
    const dt = (v: string | null) =>
      v ? new Date(v).toLocaleString("pt-BR") : "";
    baixarCsv(
      `chamados_${de}_a_${ate}.csv`,
      [
        { titulo: "Número", valor: (l) => l.numero },
        { titulo: "Título", valor: (l) => l.titulo },
        { titulo: "Status", valor: (l) => l.status },
        { titulo: "Criticidade", valor: (l) => l.criticidade },
        { titulo: "Categoria", valor: (l) => l.categoria },
        ...(msp ? [{ titulo: "Cliente", valor: (l: any) => l.cliente }] : []),
        { titulo: "Solicitante", valor: (l) => l.solicitante },
        { titulo: "Setor", valor: (l) => l.setor },
        { titulo: "Técnico", valor: (l) => l.tecnico },
        { titulo: "Aberto em", valor: (l) => dt(l.criado_em) },
        {
          titulo: "Primeira resposta",
          valor: (l) => dt(l.primeira_resposta_em),
        },
        { titulo: "Resolvido em", valor: (l) => dt(l.resolvido_em) },
        { titulo: "Prazo de solução", valor: (l) => dt(l.prazo_solucao) },
        {
          titulo: "Dentro do SLA",
          valor: (l) =>
            l.dentro_sla === null ? "" : l.dentro_sla ? "Sim" : "Não",
        },
        { titulo: "Nota", valor: (l) => l.avaliacao_nota ?? "" },
        { titulo: "Preventiva", valor: (l) => (l.preventiva ? "Sim" : "Não") },
        ...(ti
          ? [
              {
                titulo: "Horas registradas",
                valor: (l: any) =>
                  (l.minutos_apontados / 60).toFixed(2).replace(".", ","),
              },
            ]
          : []),
      ],
      linhas,
    );
  }

  return (
    <div className="space-y-5">
      <Cabecalho
        titulo="Relatórios"
        descricao={
          ti
            ? "Indicadores do atendimento e da gestão de TI"
            : "Atendimento da TI à sua organização"
        }
        acoes={
          <div className="flex gap-2 print:hidden">
            {aba === "chamados" && (
              <Botao variante="secundario" onClick={exportar}>
                <Download size={16} /> Exportar (Excel)
              </Botao>
            )}
            <Botao variante="secundario" onClick={() => window.print()}>
              <Printer size={16} /> Imprimir / PDF
            </Botao>
          </div>
        }
      />

      {ti && (
        <div className="flex gap-1 border-b border-slate-200 print:hidden">
          {(["chamados", "gestao"] as const).map((a) => (
            <button
              key={a}
              onClick={() => setAba(a)}
              className={`-mb-px border-b-2 px-4 py-2 text-sm ${aba === a ? "border-primaria font-medium text-primaria" : "border-transparent text-slate-500 hover:text-slate-700"}`}
            >
              {a === "chamados"
                ? "Atendimento"
                : "Patrimônio, contratos e horas"}
            </button>
          ))}
        </div>
      )}

      {/* Filtros: uma linha só, acima de tudo */}
      <Cartao className="flex flex-wrap items-end gap-3 p-4 print:hidden">
        <div className="flex gap-1">
          {PERIODOS.map((p) => {
            const ativo =
              ate === hojeIso() &&
              de === somarDiasIso(hojeIso(), -(p.dias - 1));
            return (
              <button
                key={p.dias}
                onClick={() => {
                  setAte(hojeIso());
                  setDe(somarDiasIso(hojeIso(), -(p.dias - 1)));
                }}
                className={`rounded-lg px-3 py-2 text-sm ${ativo ? "bg-primaria text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
              >
                {p.rotulo}
              </button>
            );
          })}
        </div>
        <label className="text-xs text-slate-500">
          De
          <Entrada
            type="date"
            value={de}
            max={ate}
            onChange={(e) => e.target.value && setDe(e.target.value)}
          />
        </label>
        <label className="text-xs text-slate-500">
          Até
          <Entrada
            type="date"
            value={ate}
            min={de}
            max={hojeIso()}
            onChange={(e) => e.target.value && setAte(e.target.value)}
          />
        </label>
        {ti && aba === "chamados" && (
          <>
            {msp && (
              <label className="text-xs text-slate-500">
                Cliente
                <Selecao
                  value={filtros.cliente}
                  onChange={(e) =>
                    setFiltros({ ...filtros, cliente: e.target.value })
                  }
                  aria-label="Cliente"
                >
                  <option value="">Todos os clientes</option>
                  {opcoes.clientes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </Selecao>
              </label>
            )}
            <label className="text-xs text-slate-500">
              Técnico
              <Selecao
                value={filtros.tecnico}
                onChange={(e) =>
                  setFiltros({ ...filtros, tecnico: e.target.value })
                }
                aria-label="Técnico"
              >
                <option value="">Toda a equipe</option>
                {opcoes.tecnicos.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nome}
                  </option>
                ))}
              </Selecao>
            </label>
            <label className="text-xs text-slate-500">
              Categoria
              <Selecao
                value={filtros.categoria}
                onChange={(e) =>
                  setFiltros({ ...filtros, categoria: e.target.value })
                }
                aria-label="Categoria"
              >
                <option value="">Todas as categorias</option>
                {opcoes.categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </Selecao>
            </label>
          </>
        )}
      </Cartao>
      <p className="hidden text-sm text-slate-600 print:block">
        Período: {dataBr(de)} a {dataBr(ate)}
      </p>

      <Alerta>{erro}</Alerta>
      {aba === "chamados" && dados && (
        <Atendimento d={dados} ti={ti} msp={msp} />
      )}
      {aba === "gestao" && gestao && <PainelGestao g={gestao} />}
    </div>
  );
}

function Bloco({
  titulo,
  children,
  className = "",
}: {
  titulo: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Cartao className={`break-inside-avoid p-5 ${className}`}>
      <h2 className="mb-3 font-semibold text-slate-900">{titulo}</h2>
      {children}
    </Cartao>
  );
}

function Atendimento({
  d,
  ti,
  msp,
}: {
  d: Relatorio;
  ti: boolean;
  msp: boolean;
}) {
  const r = d.resumo;
  const rotulos = d.serie.map((s) =>
    rotuloSerie(s.inicio, d.periodo.granularidade),
  );
  const nomeCrit = (v: string) => CRITICIDADES[v as Criticidade]?.nome ?? v;
  const totalNotas = d.notas.reduce((s, n) => s + n.total, 0);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Indicador
          rotulo="Abertos"
          valor={r.abertos}
          detalhe={`${r.resolvidos} resolvidos no período`}
        />
        <Indicador
          rotulo="Em aberto agora"
          valor={r.backlog}
          detalhe={`${r.atrasadosAgora} atrasado(s) · ${r.semTecnico} sem técnico`}
          tom={r.atrasadosAgora ? "alerta" : undefined}
        />
        <Indicador
          rotulo="Resolvidos no prazo"
          valor={percentual(r.slaSolucao)}
          detalhe={`1ª resposta no prazo: ${percentual(r.slaResposta)}`}
          tom={
            r.slaSolucao !== null && r.slaSolucao < 80 ? "alerta" : undefined
          }
        />
        <Indicador
          rotulo="Satisfação"
          valor={
            r.notaMedia !== null
              ? `${r.notaMedia.toLocaleString("pt-BR")} / 5`
              : "—"
          }
          detalhe={`${r.avaliacoes} avaliação(ões)`}
        />
        <Indicador
          rotulo="Tempo de 1ª resposta"
          valor={duracao(r.respostaMediaMin)}
          detalhe={`mediana ${duracao(r.respostaMedianaMin)}`}
        />
        <Indicador
          rotulo="Tempo de solução"
          valor={duracao(r.solucaoMediaMin)}
          detalhe={`mediana ${duracao(r.solucaoMedianaMin)}`}
        />
        <Indicador
          rotulo="Reabertos"
          valor={r.reabertos}
          detalhe={`${r.cancelados} cancelado(s) · ${r.incidentes} incidente(s)`}
        />
        <Indicador
          rotulo="Preventivas"
          valor={`${r.preventivas.concluidas}/${r.preventivas.geradas}`}
          detalhe={`concluídas · ${r.preventivas.atrasadas} atrasada(s)`}
        />
      </div>

      <Bloco
        titulo={`Abertos e resolvidos por ${d.periodo.granularidade === "mes" ? "mês" : d.periodo.granularidade}`}
      >
        <ComTabela
          grafico={
            <GraficoLinhas
              rotulos={rotulos}
              series={[
                { nome: "Abertos", valores: d.serie.map((s) => s.abertos) },
                {
                  nome: "Resolvidos",
                  valores: d.serie.map((s) => s.resolvidos),
                },
              ]}
            />
          }
          colunas={["Período", "Abertos", "Resolvidos"]}
          linhas={d.serie.map((s, i) => [rotulos[i], s.abertos, s.resolvidos])}
        />
      </Bloco>

      <div className="grid gap-5 lg:grid-cols-2">
        <Bloco titulo="Por categoria">
          <Barras
            itens={d.porCategoria
              .filter((c) => c.abertos)
              .map((c) => ({
                nome: c.nome,
                valor: c.abertos,
                dica: `${c.nome}: ${c.abertos} abertos, solução média ${duracao(c.solucao_media)}`,
              }))}
          />
        </Bloco>
        <Bloco titulo="Por criticidade">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="py-1 font-medium">Criticidade</th>
                <th className="py-1 text-right font-medium">Abertos</th>
                <th className="py-1 text-right font-medium">No prazo</th>
                <th className="py-1 text-right font-medium">Solução média</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {d.porCriticidade.map((c) => (
                <tr key={c.nome}>
                  <td className="py-2 text-slate-700">{nomeCrit(c.nome)}</td>
                  <td className="py-2 text-right">{c.abertos}</td>
                  <td
                    className={`py-2 text-right ${c.sla !== null && c.sla < 80 ? "font-medium text-red-600" : ""}`}
                  >
                    {percentual(c.sla)}
                  </td>
                  <td className="py-2 text-right">
                    {duracao(c.solucao_media)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {totalNotas > 0 && (
            <div className="mt-5">
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">
                Notas da avaliação
              </p>
              <Barras
                itens={[...d.notas]
                  .reverse()
                  .map((n) => ({
                    nome: `${n.nota} estrela${n.nota > 1 ? "s" : ""}`,
                    valor: n.total,
                  }))}
              />
            </div>
          )}
        </Bloco>
      </div>

      {(ti || d.porTecnico.some((t) => t.resolvidos)) && (
        <Bloco titulo="Equipe de TI">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-1 font-medium">Técnico</th>
                  <th className="py-1 text-right font-medium">Resolvidos</th>
                  <th className="py-1 text-right font-medium">No prazo</th>
                  <th className="py-1 text-right font-medium">Solução média</th>
                  <th className="py-1 text-right font-medium">Nota</th>
                  <th className="py-1 text-right font-medium">Em aberto</th>
                  {ti && (
                    <th className="py-1 text-right font-medium">
                      Horas registradas
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {d.porTecnico.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2 text-slate-800">{t.nome}</td>
                    <td className="py-2 text-right">{t.resolvidos}</td>
                    <td className="py-2 text-right">{percentual(t.sla)}</td>
                    <td className="py-2 text-right">
                      {duracao(t.solucaoMediaMin)}
                    </td>
                    <td className="py-2 text-right">{t.notaMedia ?? "—"}</td>
                    <td className="py-2 text-right">{t.emAberto}</td>
                    {ti && (
                      <td className="py-2 text-right">
                        {horas(t.minutosApontados)}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Bloco>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Bloco titulo={msp && ti ? "Por cliente" : "Por setor"}>
          <Barras
            itens={(msp && ti ? d.porCliente : d.porSetor).map((x) => ({
              nome: x.nome,
              valor: x.abertos,
            }))}
          />
        </Bloco>
        <Bloco titulo="Quem mais abriu chamados">
          <Barras
            itens={d.topSolicitantes.map((s) => ({
              nome: s.setor ? `${s.nome} (${s.setor})` : s.nome,
              valor: s.abertos,
            }))}
          />
        </Bloco>
        <Bloco titulo="Equipamentos com mais chamados">
          {d.topEquipamentos.length ? (
            <ul className="divide-y divide-slate-100 text-sm">
              {d.topEquipamentos.map((a) => (
                <li
                  key={a.id}
                  className="flex items-center justify-between py-2"
                >
                  <Link
                    to={`/patrimonio/${a.id}`}
                    className="text-slate-700 hover:underline"
                  >
                    <span className="text-slate-400">
                      {codigoAtivo(a.codigo)}
                    </span>{" "}
                    {a.tipo} {[a.marca, a.modelo].filter(Boolean).join(" ")}
                  </Link>
                  <span className="font-medium tabular-nums">{a.chamados}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-slate-400">
              Nenhum chamado ligado a equipamento
            </p>
          )}
        </Bloco>
        <Bloco titulo="Categorias em alta">
          <p className="-mt-2 mb-3 text-xs text-slate-500">
            Comparando com o período anterior do mesmo tamanho
          </p>
          {d.emAlta.length ? (
            <ul className="divide-y divide-slate-100 text-sm">
              {d.emAlta.map((c) => (
                <li
                  key={c.nome}
                  className="flex items-center justify-between py-2"
                >
                  <span className="text-slate-700">{c.nome}</span>
                  <span className="tabular-nums text-slate-600">
                    {c.anterior} →{" "}
                    <span className="font-medium text-slate-900">
                      {c.atual}
                    </span>
                    <span
                      className={`ml-2 text-xs ${c.variacao > 0 ? "text-red-600" : "text-emerald-600"}`}
                    >
                      {c.variacao > 0 ? `+${c.variacao}` : c.variacao}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-slate-400">
              Sem dados no período
            </p>
          )}
        </Bloco>
        {ti && d.escalacoes.length > 0 && (
          <Bloco titulo="Escalações para fornecedores">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-1 font-medium">Fornecedor</th>
                  <th className="py-1 text-right font-medium">Escalados</th>
                  <th className="py-1 text-right font-medium">Em aberto</th>
                  <th className="py-1 text-right font-medium">Tempo médio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {d.escalacoes.map((e) => (
                  <tr key={e.nome}>
                    <td className="py-2 text-slate-800">{e.nome}</td>
                    <td className="py-2 text-right">{e.total}</td>
                    <td className="py-2 text-right">{e.abertas}</td>
                    <td className="py-2 text-right">
                      {e.horas_media === null
                        ? "—"
                        : duracao(e.horas_media * 60)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Bloco>
        )}
      </div>
    </>
  );
}

function PainelGestao({ g }: { g: Gestao }) {
  const p = g.patrimonio;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Indicador
          rotulo="Equipamentos"
          valor={p.total}
          detalhe={`${moeda(p.valor)} em aquisição`}
        />
        <Indicador
          rotulo="Garantia vencendo"
          valor={p.garantia_vencendo}
          detalhe="nos próximos 90 dias"
          tom={p.garantia_vencendo ? "alerta" : undefined}
        />
        <Indicador
          rotulo="Contratos vigentes"
          valor={g.contratos.vigentes}
          detalhe={`${moeda(g.contratos.custoMensal)}/mês`}
        />
        <Indicador
          rotulo="Estoque abaixo do mínimo"
          valor={g.estoque.abaixoDoMinimo.length}
          tom={g.estoque.abaixoDoMinimo.length ? "alerta" : undefined}
          detalhe={`${p.mais_de_5_anos} equip. com mais de 5 anos`}
        />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Bloco titulo="Equipamentos por tipo">
          <Barras
            itens={p.porTipo.map((t) => ({
              nome: t.tipo,
              valor: t.total,
              dica: `${t.tipo}: ${t.total} (${moeda(t.valor)})`,
            }))}
          />
        </Bloco>
        <Bloco titulo="Equipamentos por situação">
          <Barras
            itens={p.porStatus.map((s) => ({
              nome: NOMES_STATUS_ATIVO[s.status] ?? s.status,
              valor: s.total,
            }))}
          />
        </Bloco>
        <Bloco titulo="Contratos vencendo (90 dias)">
          {g.contratos.vencendo.length ? (
            <ul className="divide-y divide-slate-100 text-sm">
              {g.contratos.vencendo.map((c) => (
                <li
                  key={c.id}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <Link
                    to={`/contratos/${c.id}`}
                    className="min-w-0 truncate text-slate-700 hover:underline"
                  >
                    {c.titulo}{" "}
                    <span className="text-slate-400">· {c.fornecedor}</span>
                  </Link>
                  <span className="shrink-0 text-xs text-slate-600">
                    {dataBr(c.fim)}
                    {c.renovacao_automatica && " · renova"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-slate-400">
              Nenhum vence nos próximos 90 dias
            </p>
          )}
        </Bloco>
        <Bloco titulo="Custo mensal por fornecedor">
          <Barras
            itens={g.contratos.porFornecedor.map((f) => ({
              nome: f.nome,
              valor: Number(f.mensal),
            }))}
            formatar={moeda}
            vazio="Nenhum contrato com valor mensal"
          />
        </Bloco>
        <Bloco titulo="Garantias vencendo">
          {p.garantias.length ? (
            <ul className="divide-y divide-slate-100 text-sm">
              {p.garantias.map((a) => (
                <li key={a.id} className="flex justify-between py-2">
                  <Link
                    to={`/patrimonio/${a.id}`}
                    className="text-slate-700 hover:underline"
                  >
                    <span className="text-slate-400">
                      {codigoAtivo(a.codigo)}
                    </span>{" "}
                    {a.tipo} {a.modelo}
                  </Link>
                  <span className="text-xs text-slate-600">
                    {dataBr(a.garantia_ate)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-slate-400">
              Nenhuma nos próximos 90 dias
            </p>
          )}
        </Bloco>
        <Bloco titulo="Licenças">
          {g.licencas.length ? (
            <ul className="divide-y divide-slate-100 text-sm">
              {g.licencas.map((l) => (
                <li key={l.id} className="flex justify-between gap-3 py-2">
                  <span className="text-slate-700">{l.nome}</span>
                  <span
                    className={`text-xs tabular-nums ${l.em_uso > l.quantidade ? "text-red-600" : "text-slate-600"}`}
                  >
                    {l.em_uso}/{l.quantidade} em uso
                    {l.validade && ` · vence ${dataBr(l.validade)}`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-slate-400">
              Nenhuma licença cadastrada
            </p>
          )}
        </Bloco>
        <Bloco titulo="Estoque: mais usados no período">
          <Barras
            itens={g.estoque.consumo.map((c) => ({
              nome: c.nome,
              valor: c.saidas,
              dica: `${c.saidas} ${c.unidade} em ${c.chamados} chamado(s)`,
            }))}
            formatar={(v) => String(v)}
            vazio="Nenhuma saída no período"
          />
          {g.estoque.abaixoDoMinimo.length > 0 && (
            <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-900">
              <p className="font-medium">Abaixo do mínimo</p>
              <ul className="mt-1">
                {g.estoque.abaixoDoMinimo.map((i) => (
                  <li key={i.id}>
                    <Link to={`/estoque/${i.id}`} className="hover:underline">
                      {i.nome}
                    </Link>
                    : {i.quantidade} {i.unidade} (mínimo {i.estoque_minimo})
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Bloco>
        <Bloco titulo="Horas registradas no período">
          <Barras
            itens={g.horas.map((h) => ({
              nome: h.nome,
              valor: h.minutos,
              dica: `${h.nome}: ${horas(h.minutos)} (${horas(h.faturavel)} faturáveis)`,
            }))}
            formatar={horas}
            vazio="Nenhuma hora registrada"
          />
        </Bloco>
      </div>
    </>
  );
}
