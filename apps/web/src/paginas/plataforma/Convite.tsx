import { ArrowRight, Mail, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, irPara, salvarTokenEspaco } from '../../api';
import { BotaoGrande, TelaAutenticacao } from '../../componentes/plataforma';
import { Alerta } from '../../componentes/ui';
import { useConta } from '../../contaSessao';
import { Perfil } from '../../tipos';

export interface InfoConvite {
  espaco: { slug: string; nome: string; corPrimaria: string; logoUrl: string | null };
  perfil: Perfil;
  perfilNome: string;
  dominio: string | null;
  expiraEm: string | null;
}

export function CartaoConvite({ c }: { c: InfoConvite }) {
  return (
    <div className="mb-6 overflow-hidden rounded-xl border border-slate-200">
      <div className="h-1.5" style={{ background: c.espaco.corPrimaria }} />
      <div className="flex items-center gap-3 p-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-sm font-semibold text-white" style={{ background: c.espaco.corPrimaria }}>
          {c.espaco.nome.slice(0, 2).toUpperCase()}
        </span>
        <span className="min-w-0">
          <span className="block text-xs text-slate-500">Você foi convidado para</span>
          <span className="block truncate font-semibold text-slate-900">{c.espaco.nome}</span>
          <span className="block text-xs text-slate-600">como {c.perfilNome.toLowerCase()}</span>
        </span>
      </div>
    </div>
  );
}

/** Link de convite: /convite/<código>. */
export default function Convite() {
  const { codigo = '' } = useParams();
  const { conta } = useConta();
  const [c, setC] = useState<InfoConvite | null>(null);
  const [erro, setErro] = useState('');
  const [entrando, setEntrando] = useState(false);

  useEffect(() => {
    api<InfoConvite>(`/conta/convites/${encodeURIComponent(codigo)}`, { token: null }).then(setC).catch((e) => setErro(e.message));
  }, [codigo]);

  async function aceitar() {
    setErro('');
    setEntrando(true);
    try {
      const s = await api<{ token: string; espaco: { slug: string } }>(`/conta/convites/${encodeURIComponent(codigo)}/aceitar`, { metodo: 'POST' });
      salvarTokenEspaco(s.espaco.slug, s.token);
      irPara(`/e/${s.espaco.slug}`);
    } catch (e) {
      setErro((e as Error).message);
      setEntrando(false);
    }
  }

  if (!c) {
    return (
      <TelaAutenticacao titulo={erro ? 'Convite indisponível' : 'Abrindo o convite…'}>
        {erro && (
          <>
            <Alerta>{erro}</Alerta>
            <Link to="/" className="mt-6 block text-center text-sm text-blue-700 hover:underline">Ir para a página inicial</Link>
          </>
        )}
      </TelaAutenticacao>
    );
  }

  const volta = `/convite/${codigo}`;
  return (
    <TelaAutenticacao
      titulo={`Entrar em ${c.espaco.nome}`}
      subtitulo="Cada espaço é um helpdesk separado. Com a sua conta você participa de quantos quiser."
      topo={<CartaoConvite c={c} />}
    >
      {conta ? (
        <div className="space-y-4">
          <p className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
            <ShieldCheck size={16} className="mt-0.5 shrink-0 text-emerald-600" />
            <span>
              Você vai entrar como <strong>{conta.nome}</strong> ({conta.email}). O espaço aparece na sua página inicial.
            </span>
          </p>
          {c.dominio && (
            <p className="flex items-center gap-2 text-xs text-slate-600"><Mail size={14} /> Convite só para e-mails @{c.dominio}</p>
          )}
          <Alerta>{erro}</Alerta>
          <BotaoGrande onClick={aceitar} disabled={entrando}>
            {entrando ? 'Entrando…' : <>Aceitar e entrar <ArrowRight size={16} /></>}
          </BotaoGrande>
          <Link to="/" className="block text-center text-sm text-slate-600 hover:underline">Agora não</Link>
        </div>
      ) : (
        <div className="space-y-3">
          <Link to={`/criar-conta?convite=${encodeURIComponent(codigo)}`} className="block">
            <BotaoGrande type="button">Criar conta e entrar <ArrowRight size={16} /></BotaoGrande>
          </Link>
          <Link
            to={`/entrar?volta=${encodeURIComponent(volta)}`}
            className="flex w-full items-center justify-center rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Já tenho conta
          </Link>
          {c.dominio && <p className="pt-1 text-center text-xs text-slate-600">Este convite é só para e-mails @{c.dominio}</p>}
        </div>
      )}
    </TelaAutenticacao>
  );
}
