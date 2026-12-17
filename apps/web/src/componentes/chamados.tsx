import { AlarmClock, CheckCircle2 } from 'lucide-react';
import { Criticidade, CRITICIDADES, STATUS_ABERTOS, STATUS_CHAMADO, StatusChamado } from '../tipos';

export function SeloCriticidade({ valor }: { valor: Criticidade }) {
  const c = CRITICIDADES[valor] ?? { nome: valor, classe: 'bg-slate-100 text-slate-600' };
  return <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium ${c.classe}`}>{c.nome}</span>;
}

export function SeloStatusChamado({ valor }: { valor: StatusChamado }) {
  const s = STATUS_CHAMADO[valor] ?? { nome: valor, classe: 'bg-slate-100 text-slate-600' };
  return <span className={`inline-flex whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${s.classe}`}>{s.nome}</span>;
}

export function dataHora(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/** "há 5 min", "em 2 h", "há 3 d" */
export function relativo(iso: string) {
  const diff = new Date(iso).getTime() - Date.now();
  const futuro = diff > 0;
  const min = Math.round(Math.abs(diff) / 60000);
  let t: string;
  if (min < 1) return 'agora';
  if (min < 60) t = `${min} min`;
  else if (min < 60 * 24) t = `${Math.round(min / 60)} h`;
  else t = `${Math.round(min / 60 / 24)} d`;
  return futuro ? `em ${t}` : `há ${t}`;
}

/**
 * Situação do prazo de solução:
 * verde (folga), âmbar (menos de 25% do prazo restante), vermelho (estourado).
 */
export function PrazoSla({
  criadoEm,
  prazo,
  status,
  resolvidoEm,
  compacto = false,
}: {
  criadoEm: string;
  prazo: string;
  status: StatusChamado;
  resolvidoEm: string | null;
  compacto?: boolean;
}) {
  const fim = new Date(prazo).getTime();
  if (!STATUS_ABERTOS.includes(status)) {
    if (!resolvidoEm) return <span className="text-xs text-slate-400">—</span>;
    const noPrazo = new Date(resolvidoEm).getTime() <= fim;
    return (
      <span className={`inline-flex items-center gap-1 text-xs ${noPrazo ? 'text-emerald-700' : 'text-red-600'}`}>
        <CheckCircle2 size={13} /> {noPrazo ? 'No prazo' : 'Fora do prazo'}
      </span>
    );
  }
  const inicio = new Date(criadoEm).getTime();
  const restante = fim - Date.now();
  const estourado = restante < 0;
  const apertado = !estourado && restante < (fim - inicio) * 0.25;
  const cor = estourado ? 'text-red-600 font-medium' : apertado ? 'text-amber-600' : 'text-slate-500';
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap text-xs ${cor}`} title={`Prazo de solução: ${dataHora(prazo)}`}>
      <AlarmClock size={13} />
      {estourado ? `Atrasado ${relativo(prazo).replace('há ', '')}` : compacto ? relativo(prazo) : `Vence ${relativo(prazo)}`}
    </span>
  );
}
