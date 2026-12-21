import { ReactNode, useRef, useState } from 'react';

/**
 * Gráficos simples em SVG/HTML, sem biblioteca.
 * Cores: as duas primeiras da paleta categórica validada (azul e laranja),
 * sempre na mesma ordem. O valor exato aparece ao passar o mouse, e todo gráfico
 * tem a opção "ver como tabela" (a cor nunca é a única forma de ler).
 */
export const CORES = ['#257de0', '#f47230'];

export interface Serie {
  nome: string;
  valores: number[];
}

/** Linhas ao longo do tempo, com régua e caixinha no hover. */
export function GraficoLinhas({ rotulos, series, altura = 220 }: { rotulos: string[]; series: Serie[]; altura?: number }) {
  const [foco, setFoco] = useState<number | null>(null);
  const caixa = useRef<SVGSVGElement>(null);
  const largura = 720;
  const m = { t: 12, r: 12, b: 26, l: 36 };
  const w = largura - m.l - m.r;
  const h = altura - m.t - m.b;
  const maximo = Math.max(1, ...series.flatMap((s) => s.valores));
  const passo = maximo <= 5 ? 1 : Math.ceil(maximo / 4 / Math.pow(10, Math.floor(Math.log10(maximo / 4)))) * Math.pow(10, Math.floor(Math.log10(maximo / 4)));
  const teto = Math.ceil(maximo / passo) * passo;
  const linhasGrade = Array.from({ length: Math.round(teto / passo) + 1 }, (_, i) => i * passo);
  const x = (i: number) => m.l + (rotulos.length <= 1 ? w / 2 : (i * w) / (rotulos.length - 1));
  const y = (v: number) => m.t + h - (v / teto) * h;
  const intervaloRotulo = Math.max(1, Math.ceil(rotulos.length / 8));

  function mover(e: React.PointerEvent<SVGSVGElement>) {
    const r = caixa.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * largura;
    const i = Math.round(((px - m.l) / w) * (rotulos.length - 1));
    setFoco(Math.max(0, Math.min(rotulos.length - 1, i)));
  }

  return (
    <div className="relative">
      <Legenda itens={series.map((s, i) => ({ nome: s.nome, cor: CORES[i] }))} />
      <svg
        ref={caixa}
        viewBox={`0 0 ${largura} ${altura}`}
        className="w-full touch-none select-none"
        onPointerMove={mover}
        onPointerLeave={() => setFoco(null)}
        role="img"
        aria-label={`Gráfico de ${series.map((s) => s.nome).join(' e ')}`}
      >
        {linhasGrade.map((v) => (
          <g key={v}>
            <line x1={m.l} x2={largura - m.r} y1={y(v)} y2={y(v)} stroke="#e2e8f0" strokeWidth={1} />
            <text x={m.l - 6} y={y(v) + 4} textAnchor="end" className="fill-slate-400 text-[11px]">{v}</text>
          </g>
        ))}
        {rotulos.map((r, i) => {
          const ultimo = i === rotulos.length - 1;
          // o último rótulo sempre aparece; o regular anterior some se ficar colado nele
          const mostra = ultimo || (i % intervaloRotulo === 0 && rotulos.length - 1 - i >= Math.ceil(intervaloRotulo * 0.6));
          if (!mostra) return null;
          const ancora = rotulos.length > 1 && i === 0 ? 'start' : rotulos.length > 1 && ultimo ? 'end' : 'middle';
          return <text key={i} x={x(i)} y={altura - 6} textAnchor={ancora} className="fill-slate-400 text-[11px]">{r}</text>;
        })}
        {foco !== null && <line x1={x(foco)} x2={x(foco)} y1={m.t} y2={m.t + h} stroke="#94a3b8" strokeWidth={1} strokeDasharray="3 3" />}
        {series.map((s, si) => (
          <g key={s.nome}>
            <polyline
              fill="none"
              stroke={CORES[si]}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={s.valores.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
            />
            {foco !== null && <circle cx={x(foco)} cy={y(s.valores[foco])} r={4} fill={CORES[si]} stroke="#fff" strokeWidth={2} />}
          </g>
        ))}
      </svg>
      {foco !== null && (
        <div
          className="pointer-events-none absolute top-8 z-10 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md"
          style={{ left: `${(x(foco) / largura) * 100}%`, transform: x(foco) > largura / 2 ? 'translateX(calc(-100% - 10px))' : 'translateX(10px)' }}
        >
          <p className="mb-1 font-medium text-slate-900">{rotulos[foco]}</p>
          {series.map((s, i) => (
            <p key={s.nome} className="flex items-center gap-2 text-slate-600">
              <span className="h-2 w-2 rounded-full" style={{ background: CORES[i] }} />
              {s.nome}: <span className="font-medium text-slate-900">{s.valores[foco]}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

export function Legenda({ itens }: { itens: { nome: string; cor: string }[] }) {
  if (itens.length < 2) return null;
  return (
    <div className="mb-2 flex flex-wrap gap-4 text-xs text-slate-600">
      {itens.map((i) => (
        <span key={i.nome} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.cor }} /> {i.nome}
        </span>
      ))}
    </div>
  );
}

/** Barras horizontais com o número escrito ao lado (uma série, uma cor). */
export function Barras({
  itens,
  formatar = (v) => String(v),
  extra,
  vazio = 'Sem dados no período',
}: {
  itens: { nome: string; valor: number; dica?: string }[];
  formatar?: (v: number) => string;
  extra?: (i: number) => ReactNode;
  vazio?: string;
}) {
  const maximo = Math.max(1, ...itens.map((i) => i.valor));
  if (!itens.length) return <p className="py-6 text-center text-sm text-slate-500">{vazio}</p>;
  return (
    <ul className="space-y-2">
      {itens.map((i, k) => (
        <li key={i.nome + k} className="group text-sm" title={i.dica ?? `${i.nome}: ${formatar(i.valor)}`}>
          <div className="mb-0.5 flex items-baseline justify-between gap-3">
            <span className="truncate text-slate-700">{i.nome}</span>
            <span className="shrink-0 font-medium tabular-nums text-slate-900">
              {formatar(i.valor)}
              {extra?.(k)}
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-100">
            <div className="h-2 rounded-full transition-all group-hover:brightness-110" style={{ width: `${(i.valor / maximo) * 100}%`, background: CORES[0], minWidth: i.valor ? 4 : 0 }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Alterna entre o gráfico e a mesma informação em tabela. */
export function ComTabela({ grafico, colunas, linhas }: { grafico: ReactNode; colunas: string[]; linhas: (string | number)[][] }) {
  const [tabela, setTabela] = useState(false);
  return (
    <div>
      <div className="mb-2 flex justify-end print:hidden">
        <button onClick={() => setTabela((t) => !t)} className="text-xs text-primaria hover:underline">
          {tabela ? 'Ver gráfico' : 'Ver como tabela'}
        </button>
      </div>
      {tabela ? (
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>{colunas.map((c) => <th key={c} className="px-2 py-1 font-medium">{c}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {linhas.map((l, i) => (
                <tr key={i}>{l.map((v, j) => <td key={j} className="px-2 py-1 text-slate-700">{v}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        grafico
      )}
    </div>
  );
}

/** Número de destaque com rótulo e um complemento opcional. */
export function Indicador({ rotulo, valor, detalhe, tom }: { rotulo: string; valor: ReactNode; detalhe?: ReactNode; tom?: 'alerta' | 'ok' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{rotulo}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${tom === 'alerta' ? 'text-red-600' : tom === 'ok' ? 'text-emerald-600' : 'text-slate-900'}`}>{valor}</p>
      {detalhe && <p className="mt-0.5 text-xs text-slate-500">{detalhe}</p>}
    </div>
  );
}
