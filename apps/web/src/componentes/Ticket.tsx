import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { AUTOR } from '../autor';

/**
 * A "cara" da plataforma: a senha de atendimento em papel e a etiqueta de alumínio
 * do patrimônio, as duas coisas que todo mundo já viu num setor de TI.
 * O QR é de verdade: leva para o código da plataforma no GitHub.
 */
export function TicketDeAtendimento({ compacto = false }: { compacto?: boolean }) {
  const [qr, setQr] = useState('');
  useEffect(() => {
    QRCode.toString(AUTOR.repositorio, { type: 'svg', margin: 0, color: { dark: '#16213a', light: '#00000000' } })
      .then(setQr)
      .catch(() => {});
  }, []);

  return (
    <figure
      className={`relative select-none ${compacto ? 'w-64' : 'w-72 sm:w-80'}`}
      aria-label="Exemplo de chamado: impressora do 3º andar sem toner, em atendimento pela técnica Ana Ribeiro, etiqueta de patrimônio AT-00412"
    >
      {/* Senha de atendimento */}
      <div className="-rotate-2 drop-shadow-[0_18px_28px_rgba(22,33,58,0.22)]">
        <div className="picote h-2" aria-hidden />
        <div className="bg-white px-6 pb-7 pt-4 text-tinta">
          <div className="flex items-baseline justify-between text-[13px] text-slate-600">
            <span>Atendimento de TI</span>
            <span>23/12, 09:14</span>
          </div>
          <p className="mt-5 text-[13px] text-slate-600">Chamado</p>
          <p className={`font-semibold leading-none tracking-tight tabular-nums ${compacto ? 'text-6xl' : 'text-7xl'}`}>128</p>
          <p className="mt-4 text-[17px] font-medium leading-snug">Impressora do 3º andar sem toner</p>
          <div className="my-5 border-t-2 border-dashed border-slate-300" aria-hidden />
          <dl className="grid grid-cols-2 gap-y-3 text-[13px]">
            <div>
              <dt className="text-slate-600">Prazo</dt>
              <dd className="font-medium">hoje, 13:14</dd>
            </div>
            <div>
              <dt className="text-slate-600">Técnica</dt>
              <dd className="font-medium">Ana Ribeiro</dd>
            </div>
          </dl>
          <p className="mt-5 inline-flex items-center gap-2 rounded-sm bg-etiqueta px-2.5 py-1 text-[13px] font-semibold">
            <span className="h-1.5 w-1.5 rounded-full bg-tinta" aria-hidden />
            Em atendimento
          </p>
        </div>
        <div className="picote h-2 rotate-180" aria-hidden />
      </div>

      {/* Etiqueta de patrimônio colada por cima */}
      <div
        className={`aluminio absolute rotate-[5deg] rounded-[3px] border border-slate-400/60 p-2.5 text-tinta shadow-[0_6px_14px_rgba(22,33,58,0.25)] ${
          compacto ? '-bottom-12 -right-10 w-48' : '-bottom-10 -right-10 w-48'
        }`}
        aria-hidden
      >
        <div className="flex gap-2.5">
          <div className="h-14 w-14 shrink-0 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
          <div className="min-w-0 leading-tight">
            <p className="text-[10px] text-slate-700">Patrimônio</p>
            <p className="whitespace-nowrap text-[19px] font-bold tracking-tight tabular-nums">AT-00412</p>
            <p className="mt-0.5 text-[10px] text-slate-700">Impressora laser</p>
          </div>
        </div>
      </div>
    </figure>
  );
}
