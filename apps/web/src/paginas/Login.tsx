import { FormEvent, useState } from 'react';
import { api } from '../api';
import { Alerta, Botao, Campo, Cartao, Entrada } from '../componentes/ui';
import { useSessao } from '../sessao';
import { Usuario } from '../tipos';

export default function Login() {
  const { config, entrar } = useSessao();
  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      const r = await api<{ token: string; usuario: Usuario }>('/auth/login', {
        metodo: 'POST',
        corpo: { login, senha },
      });
      entrar(r.token, r.usuario);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Cartao className="w-full max-w-sm p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primaria text-lg font-bold text-white">
            {config?.nomeOrganizacao?.charAt(0) ?? 'H'}
          </div>
          <h1 className="text-xl font-semibold text-slate-900">{config?.nomeOrganizacao}</h1>
          <p className="text-sm text-slate-500">Helpdesk TI</p>
        </div>
        <form className="space-y-4" onSubmit={enviar}>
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
          <Botao type="submit" className="w-full" disabled={enviando}>
            {enviando ? 'Entrando…' : 'Entrar'}
          </Botao>
        </form>
      </Cartao>
    </div>
  );
}
