import { ArrowRight, Network } from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api, irPara, voltaSegura } from '../../api';
import { BotaoGrande, CampoSenha, CampoTexto, TelaAutenticacao } from '../../componentes/plataforma';
import { Alerta } from '../../componentes/ui';
import { useConta } from '../../contaSessao';
import { DadosConta, StatusSetup } from '../../tipos';

/** De qual espaço é a tela (?espaco=… ou o endereço de volta /e/<espaço>/…). */
function espacoDaTela(busca: URLSearchParams) {
  const direto = busca.get('espaco');
  if (direto) return direto.toLowerCase();
  return voltaSegura(busca.get('volta'))?.match(/^\/e\/([a-z0-9-]+)/i)?.[1]?.toLowerCase() ?? null;
}

/** Para onde ir depois de entrar. */
export function destinoDepoisDoLogin(busca: URLSearchParams, d: DadosConta) {
  const volta = voltaSegura(busca.get('volta'));
  if (d.conta.senhaProvisoria) return `/criar-senha${volta ? `?volta=${encodeURIComponent(volta)}` : ''}`;
  if (volta) return volta;
  const espaco = busca.get('espaco');
  if (espaco) return `/e/${espaco}`;
  return '/';
}

export default function Entrar() {
  const { conta, status, entrarConta } = useConta();
  const [busca] = useSearchParams();
  const navegar = useNavigate();
  const slug = espacoDaTela(busca);
  const [espaco, setEspaco] = useState<StatusSetup | null>(null);
  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const entrou = useRef(false);

  useEffect(() => {
    if (!slug) return;
    api<StatusSetup>(`/setup/status?ambiente=${encodeURIComponent(slug)}`, { token: null })
      .then((s) => setEspaco(s.ambienteNaoEncontrado ? null : s))
      .catch(() => {});
  }, [slug]);

  // Já está logado (e não acabou de entrar por este formulário): segue direto
  if (conta && !entrou.current) {
    const destino = destinoDepoisDoLogin(busca, { conta, espacos: [] });
    if (destino.startsWith('/e/') || destino.startsWith('/p/')) {
      irPara(destino);
      return null;
    }
    return <Navigate to={destino} replace />;
  }

  const loginRede = espaco?.loginRede || (status?.modoInstalacao === 'unico' && status.loginRede);
  const podeCriar = status?.cadastroAberto;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      const r = await api<DadosConta & { tokenConta: string }>('/conta/login', {
        metodo: 'POST',
        token: null,
        corpo: { login, senha, ...(slug && { espaco: slug }) },
      });
      entrou.current = true;
      await entrarConta(r.tokenConta, r);
      const destino = destinoDepoisDoLogin(busca, r);
      if (destino.startsWith('/e/') || destino.startsWith('/p/')) irPara(destino);
      else navegar(destino, { replace: true });
    } catch (e) {
      entrou.current = false;
      setErro((e as Error).message);
      setEnviando(false);
    }
  }

  const volta = busca.toString();
  return (
    <TelaAutenticacao
      titulo={espaco?.nomeOrganizacao ? `Entrar em ${espaco.nomeOrganizacao}` : 'Entrar'}
      subtitulo={
        espaco?.nomeOrganizacao
          ? 'Use a sua conta da plataforma. A mesma conta serve para todos os espaços de que você participa.'
          : 'Bem-vindo de volta. Entre com o e-mail e a senha da sua conta.'
      }
      topo={
        espaco?.nomeOrganizacao && (
          <div className="mb-6 flex items-center gap-3 rounded-xl border border-slate-200 p-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-semibold text-white" style={{ background: espaco.corPrimaria }}>
              {espaco.nomeOrganizacao.slice(0, 2).toUpperCase()}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-slate-900">{espaco.nomeOrganizacao}</span>
              <span className="block text-xs text-slate-500">Espaço de helpdesk</span>
            </span>
          </div>
        )
      }
      rodape={
        podeCriar ? (
          <>
            Ainda não tem conta?{' '}
            <Link to={`/criar-conta${volta ? `?${volta}` : ''}`} className="font-medium text-blue-700 hover:underline">
              Criar conta
            </Link>
          </>
        ) : (
          'Não tem acesso? Peça um convite ao administrador do seu espaço.'
        )
      }
    >
      <form onSubmit={enviar} className="space-y-4">
        <CampoTexto
          rotulo={loginRede ? 'E-mail ou usuário de rede' : 'E-mail'}
          type={loginRede ? 'text' : 'email'}
          autoComplete="username"
          required
          autoFocus
          value={login}
          onChange={(e) => setLogin(e.target.value)}
          placeholder={loginRede ? 'voce@empresa.com ou joao.silva' : 'voce@empresa.com'}
        />
        <div>
          <CampoSenha rotulo="Senha" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
          <div className="mt-1.5 text-right">
            <Link to={`/esqueci-senha${login.includes('@') ? `?email=${encodeURIComponent(login)}` : ''}`} className="text-sm text-blue-700 hover:underline">
              Esqueci minha senha
            </Link>
          </div>
        </div>
        {loginRede && (
          <p className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <Network size={14} className="mt-0.5 shrink-0" />
            Neste espaço dá para entrar também com o usuário e a senha do computador (rede).
          </p>
        )}
        <Alerta>{erro}</Alerta>
        <BotaoGrande type="submit" disabled={enviando}>
          {enviando ? 'Entrando…' : <>Entrar <ArrowRight size={16} /></>}
        </BotaoGrande>
      </form>
    </TelaAutenticacao>
  );
}
