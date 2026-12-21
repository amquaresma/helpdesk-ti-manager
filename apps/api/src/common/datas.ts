/**
 * Datas "de calendário" (YYYY-MM-DD) no fuso da organização, não no do servidor:
 * um servidor em UTC acharia que já é amanhã às 21h de São Paulo.
 */
export const FUSO = process.env.FUSO_HORARIO || 'America/Sao_Paulo';

export function hoje(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: FUSO });
}

export function mesAtual(): string {
  return hoje().slice(0, 7);
}

function partes(d: string) {
  const [a, m, dia] = d.split('-').map(Number);
  return { a, m, dia };
}

function formatar(a: number, m: number, dia: number) {
  return `${a}-${String(m).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

function diasNoMes(a: number, m: number) {
  return new Date(Date.UTC(a, m, 0)).getUTCDate();
}

/** Soma dias corridos. */
export function somarDias(d: string, n: number): string {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** Soma meses sem "pular" mês: 31/01 + 1 mês = 28/02 (ou 29). */
export function somarMeses(d: string, n: number): string {
  const { a, m, dia } = partes(d);
  const total = a * 12 + (m - 1) + n;
  const na = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return formatar(na, nm, Math.min(dia, diasNoMes(na, nm)));
}

export type Frequencia = 'DIAS' | 'SEMANAS' | 'MESES' | 'ANOS';

export function somarPeriodo(d: string, freq: Frequencia, n: number): string {
  switch (freq) {
    case 'DIAS':
      return somarDias(d, n);
    case 'SEMANAS':
      return somarDias(d, 7 * n);
    case 'MESES':
      return somarMeses(d, n);
    case 'ANOS':
      return somarMeses(d, 12 * n);
  }
}

/** Dias entre duas datas (b - a). */
export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function dataBr(d: string) {
  const { a, m, dia } = partes(d);
  return `${String(dia).padStart(2, '0')}/${String(m).padStart(2, '0')}/${a}`;
}

/** Primeiro e último dia de um mês "2026-12". */
export function limitesDoMes(mes: string): { de: string; ate: string } {
  const [a, m] = mes.split('-').map(Number);
  return { de: formatar(a, m, 1), ate: formatar(a, m, diasNoMes(a, m)) };
}
