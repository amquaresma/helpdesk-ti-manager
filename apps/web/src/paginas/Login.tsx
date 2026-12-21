import { RodapeLegal } from './Legal';
import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, salvarAmbiente } from '../api';
import { Alerta, Botao, Campo, Cartao, Entrada } from '../componentes/ui';
import { useSessao } from '../sessao';
import { Usuario } from '../tipos';

/**
 * Modo único: aparece em qualquer endereço (depois do login a pessoa continua onde estava).
 * Modo multi: /entrar/<ambiente> — o login vale só para aquele ambiente.
 */
export default function Login() {
  const { config, entrar, recarregarConfig } = useSessao();
  const { slug } = useParams();
  const multi = config?.modoInstalacao === 'multi';
  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  // Endereço trocado (ou primeira visita): carrega nome, cor e tipo de login daquele ambiente
  useEffect(() => {
    if (multi && slug && config?.slug !== slug.toLowerCase()) void recarregarConfig(slug.toLowerCase());
  }, [multi, slug, config?.slug, recarregarConfig]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      const r = await api<{ token: string; usuario: Usuario }>('/auth/login', {
        metodo: 'POST',
        corpo: { login, senha, ...(multi && { ambiente: slug }) },
      });
      // No modo multi, a rota /entrar/* (já logado) leva de volta ao ?volta=
      entrar(r.token, r.usuario, multi ? slug?.toLowerCase() : undefined);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  if (multi && config?.ambienteNaoEncontrado) {
    return (
      <Tela>
        <h1 className="text-lg font-semibold text-slate-900">Ambiente não encontrado</h1>
        <p className="mt-2 text-sm text-slate-600">
          Não existe ambiente em <span className="font-mono">/entrar/{slug}</span>. Confira o endereço com a TI da sua organização.
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <Link to="/?trocar=1" onClick={() => salvarAmbiente(null)}><Botao variante="secundario">Escolher outro</Botao></Link>
          {config.cadastroAberto && <Link to="/criar-ambiente"><Botao>Criar meu ambiente</Botao></Link>}
        </div>
      </Tela>
    );
  }

  return (
    <Tela>
      <div className="mb-6">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primaria text-lg font-bold text-white">
          {config?.nomeOrganizacao?.charAt(0) ?? 'H'}
        </div>
        <h1 className="text-xl font-semibold text-slate-900">{config?.nomeOrganizacao ?? '…'}</h1>
        <p className="text-sm text-slate-500">Helpdesk TI</p>
      </div>
      <form className="space-y-4 text-left" onSubmit={enviar}>
        <Campo rotulo={config?.loginRede ? 'Usuário de rede ou e-mail' : 'E-mail'} dica={config?.loginRede ? 'O mesmo usuário e senha do computador' : undefined}>
          <Entrada
            type={config?.loginRede ? 'text' : 'email'}
            autoComplete="username"
            required
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            autoFocus
          />
        </Campo>
        <Campo rotulo="Senha">
          <Entrada type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
        </Campo>
        <Alerta>{erro}</Alerta>
        <Botao type="submit" className="w-full" disabled={enviando || (multi && !config?.slug)}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </Botao>
      </form>
      {multi && (
        <p className="mt-5 text-xs text-slate-500">
          Ambiente <span className="font-mono">{slug}</span> ·{' '}
          <Link to="/?trocar=1" className="text-primaria hover:underline" onClick={() => salvarAmbiente(null)}>trocar</Link>
        </p>
      )}
      {multi && <RodapeLegal />}
    </Tela>
  );
}

function Tela({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Cartao className="w-full max-w-sm p-8 text-center">{children}</Cartao>
    </div>
  );
}
