/** Formatos usados nos relatórios e telas de gestão. */

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export function moeda(v: number | string | null | undefined) {
  if (v === null || v === undefined || v === '') return '—';
  return brl.format(Number(v));
}

/** 135 → "2h15"; 60 → "1h"; 45 → "45 min" */
export function horas(minutos: number | null | undefined) {
  if (!minutos) return '0 h';
  const h = Math.floor(minutos / 60);
  const m = Math.round(minutos % 60);
  if (!h) return `${m} min`;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h} h`;
}

/** Tempo médio: "35 min", "3,2 h", "2,1 dias" */
export function duracao(minutos: number | null | undefined) {
  if (minutos === null || minutos === undefined) return '—';
  if (minutos < 60) return `${Math.round(minutos)} min`;
  if (minutos < 48 * 60) return `${(minutos / 60).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`;
  return `${(minutos / 1440).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dias`;
}

export function percentual(v: number | null | undefined) {
  return v === null || v === undefined ? '—' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
}

/** "2026-12-21" → "21/12/2026" (sem fuso: é data de calendário) */
export function dataBr(d: string | null | undefined) {
  if (!d) return '—';
  const [a, m, dia] = d.slice(0, 10).split('-');
  return `${dia}/${m}/${a}`;
}

/** Data de hoje no fuso do navegador, AAAA-MM-DD */
export function hojeIso() {
  return new Date().toLocaleDateString('sv-SE');
}

export function somarDiasIso(d: string, n: number) {
  const t = new Date(`${d}T12:00:00`);
  t.setDate(t.getDate() + n);
  return t.toLocaleDateString('sv-SE');
}

/** Baixa linhas como CSV que o Excel em português abre direto (";" e BOM). */
export function baixarCsv(nome: string, colunas: { titulo: string; valor: (l: any) => unknown }[], linhas: any[]) {
  const escapar = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const texto = [colunas.map((c) => escapar(c.titulo)).join(';'), ...linhas.map((l) => colunas.map((c) => escapar(c.valor(l))).join(';'))].join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff' + texto], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
