import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api, irPara, salvarTokenEspaco, voltaSegura } from '../../api';
import { BotaoGrande, CampoSenha, CampoTexto, TelaAutenticacao } from '../../componentes/plataforma';
import { Alerta } from '../../componentes/ui';
import { useConta } from '../../contaSessao';
import { DadosConta } from '../../tipos';
import { CartaoConvite, InfoConvite } from './Convite';

export default function CriarConta() {
  const { conta, status, entrarConta } = useConta();
  const [busca] = useSearchParams();
  const navegar = useNavigate();
  const codigo = busca.get('convite') ?? voltaSegura(busca.get('volta'))?.match(/^\/convite\/([\w-]+)/)?.[1] ?? null;
  const [convite, setConvite] = useState<InfoConvite | null>(null);
  const [erroConvite, setErroConvite] = useState('');
  const [f, setF] = useState({ nome: '', email: '', senha: '' });
  const [aceite, setAceite] = useState(false);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  // Depois de criar, quem decide o caminho é o envio (boas-vindas ou o espaço do convite)
  const criou = useRef(false);
  const multi = status?.modoInstalacao === 'multi';

  useEffect(() => {
    if (!codigo) return;
    api<InfoConvite>(`/conta/convites/${encodeURIComponent(codigo)}`, { token: null })
      .then((c) => {
        setConvite(c);
        if (c.dominio) setF((x) => ({ ...x, email: x.email || `@${c.dominio}` }));
      })
      .catch((e) => setErroConvite(e.message));
  }, [codigo]);

  if (conta && !criou.current) return <Navigate to={codigo ? `/convite/${codigo}` : '/'} replace />;

  const fechado = status && !status.cadastroAberto && !convite;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      const r = await api<DadosConta & { tokenConta: string }>('/conta/cadastro', {
        metodo: 'POST',
        token: null,
        corpo: { ...f, ...(multi && { aceiteTermos: aceite }), ...(convite && codigo && { convite: codigo }) },
      });
      criou.current = true;
      await entrarConta(r.tokenConta, r);
      if (convite && codigo) {
        // Já entra no espaço do convite
        const s = await api<{ token: string; espaco: { slug: string } }>(`/conta/convites/${encodeURIComponent(codigo)}/aceitar`, {
          metodo: 'POST',
          token: r.tokenConta,
        });
        salvarTokenEspaco(s.espaco.slug, s.token);
        return irPara(`/e/${s.espaco.slug}`);
      }
      navegar('/boas-vindas', { replace: true });
    } catch (e) {
      criou.current = false;
      setErro((e as Error).message);
      setEnviando(false);
    }
  }

  if (fechado) {
    return (
      <TelaAutenticacao titulo="Cadastro por convite" subtitulo="Nesta instalação, as contas são criadas pelo administrador ou por um link de convite.">
        <p className="text-sm text-slate-600">Peça ao administrador do seu espaço para adicionar o seu e-mail ou mandar um link de convite.</p>
        <Link to="/entrar" className="mt-6 block">
          <BotaoGrande type="button">Já tenho conta</BotaoGrande>
        </Link>
      </TelaAutenticacao>
    );
  }

  return (
    <TelaAutenticacao
      titulo="Criar a sua conta"
      subtitulo={
        convite
          ? `Depois de criar, você já entra em ${convite.espaco.nome}.`
          : 'Uma conta só para criar o seu espaço ou entrar nos espaços para os quais for convidado.'
      }
      topo={convite ? <CartaoConvite c={convite} /> : erroConvite ? <div className="mb-5"><Alerta>{erroConvite}</Alerta></div> : null}
      rodape={
        <>
          Já tem conta?{' '}
          <Link to={`/entrar${busca.toString() ? `?${busca}` : ''}`} className="font-medium text-blue-700 hover:underline">
            Entrar
          </Link>
        </>
      }
    >
      <form onSubmit={enviar} className="space-y-4">
        <CampoTexto rotulo="Seu nome" autoComplete="name" required minLength={2} maxLength={120} autoFocus value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
        <CampoTexto
          rotulo="E-mail"
          type="email"
          autoComplete="email"
          required
          value={f.email}
          onChange={(e) => setF({ ...f, email: e.target.value })}
          dica={convite?.dominio ? `Este convite é para e-mails @${convite.dominio}` : 'É com ele que você entra e recupera a senha.'}
        />
        <CampoSenha rotulo="Senha" autoComplete="new-password" required minLength={8} medidor value={f.senha} onChange={(e) => setF({ ...f, senha: e.target.value })} />
        {multi && (
          <label className="flex items-start gap-2.5 text-sm text-slate-700">
            <input type="checkbox" required checked={aceite} onChange={(e) => setAceite(e.target.checked)} className="mt-0.5 h-4 w-4" />
            <span>
              Li e aceito os{' '}
              <a href="/termos-de-uso" target="_blank" rel="noreferrer" className="text-blue-700 underline underline-offset-2">termos de uso</a> e a{' '}
              <a href="/privacidade" target="_blank" rel="noreferrer" className="text-blue-700 underline underline-offset-2">política de privacidade</a>.
            </span>
          </label>
        )}
        <Alerta>{erro}</Alerta>
        <BotaoGrande type="submit" disabled={enviando || (multi && !aceite)}>
          {enviando ? 'Criando…' : convite ? <>Criar conta e entrar <ArrowRight size={16} /></> : <>Criar conta <ArrowRight size={16} /></>}
        </BotaoGrande>
        <ul className="space-y-1 pt-1 text-xs text-slate-500">
          {['Crie quantos espaços quiser', 'Entre nos espaços para os quais for convidado', 'Os dados de cada espaço ficam separados'].map((t) => (
            <li key={t} className="flex items-center gap-1.5"><CheckCircle2 size={13} className="text-emerald-600" /> {t}</li>
          ))}
        </ul>
      </form>
    </TelaAutenticacao>
  );
}
