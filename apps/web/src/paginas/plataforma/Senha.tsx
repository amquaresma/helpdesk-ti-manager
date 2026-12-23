import { ArrowLeft, KeyRound, MailCheck } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api, irPara, voltaSegura } from '../../api';
import { BotaoGrande, CampoSenha, CampoTexto, TelaAutenticacao } from '../../componentes/plataforma';
import { Alerta } from '../../componentes/ui';
import { useConta } from '../../contaSessao';
import { DadosConta } from '../../tipos';

/** Esqueci minha senha → e-mail com link de uso único. */
export function EsqueciSenha() {
  const [busca] = useSearchParams();
  const [email, setEmail] = useState(busca.get('email') ?? '');
  const [enviado, setEnviado] = useState(false);
  const [linkDev, setLinkDev] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      const r = await api<{ ok: boolean; linkDesenvolvimento?: string }>('/conta/esqueci-senha', { metodo: 'POST', token: null, corpo: { email } });
      setLinkDev(r?.linkDesenvolvimento ?? '');
      setEnviado(true);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  if (enviado) {
    return (
      <TelaAutenticacao
        titulo="Confira o seu e-mail"
        topo={<span className="mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-papel text-feito"><MailCheck size={24} /></span>}
        subtitulo={<>Se existir uma conta com <strong>{email}</strong>, mandamos um link para criar uma senha nova. Ele vale por 1 hora.</>}
      >
        {linkDev && (
          <div className="mb-6 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            <p className="font-semibold">Modo de desenvolvimento: o e-mail não foi enviado</p>
            <p className="mt-1">Não há SMTP configurado, então o link aparece aqui (em produção ele só vai por e-mail).</p>
            <a href={linkDev} className="mt-3 inline-block rounded-md bg-tinta px-3 py-2 font-semibold text-white hover:bg-slate-800">
              Abrir o link de redefinição
            </a>
          </div>
        )}
        <ul className="space-y-2.5 border-t border-slate-200 pt-4 text-sm text-slate-600">
          <li>Não chegou em alguns minutos? Olhe a caixa de spam.</li>
          <li>Ainda nada? O administrador do seu espaço pode definir uma senha provisória para você.</li>
        </ul>
        <Link to="/entrar" className="mt-8 inline-flex items-center gap-1.5 text-sm font-semibold text-caneta hover:underline">
          <ArrowLeft size={15} /> Voltar para entrar
        </Link>
      </TelaAutenticacao>
    );
  }

  return (
    <TelaAutenticacao
      titulo="Esqueci minha senha"
      subtitulo="Informe o e-mail da sua conta. Vamos mandar um link para você criar uma senha nova."
      rodape={<Link to="/entrar" className="inline-flex items-center gap-1.5 font-semibold text-caneta hover:underline"><ArrowLeft size={15} /> Voltar para entrar</Link>}
    >
      <form onSubmit={enviar} className="space-y-4">
        <CampoTexto rotulo="E-mail" type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        <Alerta>{erro}</Alerta>
        <BotaoGrande type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar link'}</BotaoGrande>
        <p className="text-xs text-slate-500">Quem entra com o usuário de rede (AD) troca a senha pelo Windows ou com a TI.</p>
      </form>
    </TelaAutenticacao>
  );
}

function FormNovaSenha({ aoSalvar, rotulo }: { aoSalvar: (senha: string) => Promise<void>; rotulo: string }) {
  const [s, setS] = useState({ nova: '', confirmacao: '' });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (s.nova !== s.confirmacao) return setErro('A confirmação não confere com a senha');
    setErro('');
    setEnviando(true);
    try {
      await aoSalvar(s.nova);
    } catch (e) {
      setErro((e as Error).message);
      setEnviando(false);
    }
  }
  return (
    <form onSubmit={enviar} className="space-y-4">
      <CampoSenha rotulo="Nova senha" autoComplete="new-password" required minLength={8} medidor autoFocus value={s.nova} onChange={(e) => setS({ ...s, nova: e.target.value })} />
      <CampoSenha rotulo="Confirmar a nova senha" autoComplete="new-password" required value={s.confirmacao} onChange={(e) => setS({ ...s, confirmacao: e.target.value })} />
      <Alerta>{erro}</Alerta>
      <BotaoGrande type="submit" disabled={enviando}>{enviando ? 'Salvando…' : rotulo}</BotaoGrande>
    </form>
  );
}

/** Link do e-mail: /redefinir-senha?token=… */
export function RedefinirSenha() {
  const [busca] = useSearchParams();
  const token = busca.get('token') ?? '';
  const { entrarConta } = useConta();
  const navegar = useNavigate();
  if (!token) return <Navigate to="/esqueci-senha" replace />;
  return (
    <TelaAutenticacao
      titulo="Criar uma senha nova"
      topo={<span className="mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-papel text-tinta"><KeyRound size={22} /></span>}
      subtitulo="A senha nova vale para todos os seus espaços. As sessões abertas em outros aparelhos são encerradas."
      rodape={<Link to="/esqueci-senha" className="text-caneta hover:underline">Pedir outro link</Link>}
    >
      <FormNovaSenha
        rotulo="Salvar e entrar"
        aoSalvar={async (novaSenha) => {
          const r = await api<DadosConta & { tokenConta: string }>('/conta/redefinir-senha', { metodo: 'POST', token: null, corpo: { token, novaSenha } });
          await entrarConta(r.tokenConta, r);
          navegar('/', { replace: true });
        }}
      />
    </TelaAutenticacao>
  );
}

/** Conta criada por um administrador (senha provisória): a pessoa cria a sua antes de seguir. */
export function CriarSenha() {
  const { conta, entrarConta, carregando } = useConta();
  const [busca] = useSearchParams();
  const navegar = useNavigate();
  if (carregando) return null;
  if (!conta) return <Navigate to={`/entrar?${busca}`} replace />;
  const volta = voltaSegura(busca.get('volta'));
  return (
    <TelaAutenticacao
      titulo={`Olá, ${conta.nome.split(' ')[0]}! Crie a sua senha`}
      topo={<span className="mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-papel text-tinta"><KeyRound size={22} /></span>}
      subtitulo={
        conta.senhaProvisoria
          ? 'Sua conta foi criada por um administrador com uma senha provisória. Escolha a sua senha para continuar: só você vai saber qual é.'
          : 'Escolha a sua nova senha.'
      }
    >
      <FormNovaSenha
        rotulo="Salvar e continuar"
        aoSalvar={async (novaSenha) => {
          const r = await api<DadosConta & { tokenConta: string }>('/conta/senha', { metodo: 'PATCH', corpo: { novaSenha } });
          await entrarConta(r.tokenConta, r);
          if (volta?.startsWith('/e/')) irPara(volta);
          else navegar(volta ?? '/', { replace: true });
        }}
      />
    </TelaAutenticacao>
  );
}
