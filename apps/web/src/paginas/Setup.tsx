import { Building2, Network } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { api } from '../api';
import { Alerta, Botao, Campo, Cartao, Entrada } from '../componentes/ui';
import { useSessao } from '../sessao';
import { ModoOperacao, Usuario } from '../tipos';

const MODOS: { valor: ModoOperacao; titulo: string; texto: string; icone: typeof Building2 }[] = [
  {
    valor: 'INTERNO',
    titulo: 'TI interna',
    texto: 'O setor de TI atende a própria organização (unidades, setores e salas).',
    icone: Building2,
  },
  {
    valor: 'MSP',
    titulo: 'Prestador de serviços (MSP)',
    texto: 'Sua equipe atende várias empresas clientes, com dados separados por cliente.',
    icone: Network,
  },
];

/** Assistente da primeira execução. */
export default function Setup() {
  const { entrar, recarregarConfig } = useSessao();
  const [passo, setPasso] = useState(1);
  const [nomeOrganizacao, setNomeOrganizacao] = useState('');
  const [corPrimaria, setCorPrimaria] = useState('#2563eb');
  const [modo, setModo] = useState<ModoOperacao>('INTERNO');
  const [admin, setAdmin] = useState({ nome: '', email: '', senha: '', confirmacao: '' });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function concluir(e: FormEvent) {
    e.preventDefault();
    if (admin.senha !== admin.confirmacao) return setErro('As senhas não conferem');
    setErro('');
    setEnviando(true);
    try {
      const { confirmacao: _c, ...dadosAdmin } = admin;
      const r = await api<{ token: string; usuario: Usuario }>('/setup', {
        metodo: 'POST',
        corpo: { nomeOrganizacao, corPrimaria, modo, admin: dadosAdmin },
      });
      entrar(r.token, r.usuario);
      await recarregarConfig();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Cartao className="w-full max-w-xl p-8">
        <p className="text-sm font-medium text-primaria">Configuração inicial · passo {passo} de 3</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">Bem-vindo ao Helpdesk TI</h1>

        {passo === 1 && (
          <form
            className="mt-6 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              setPasso(2);
            }}
          >
            <Campo rotulo="Nome da organização" dica="Aparece no topo do sistema e nos relatórios.">
              <Entrada required minLength={2} value={nomeOrganizacao} onChange={(e) => setNomeOrganizacao(e.target.value)} autoFocus />
            </Campo>
            <Campo rotulo="Cor principal">
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={corPrimaria}
                  onChange={(e) => {
                    setCorPrimaria(e.target.value);
                    document.documentElement.style.setProperty('--cor-primaria', e.target.value);
                  }}
                  className="h-10 w-14 cursor-pointer rounded border border-slate-300"
                />
                <span className="text-sm text-slate-500">{corPrimaria}</span>
              </div>
            </Campo>
            <div className="flex justify-end">
              <Botao type="submit">Continuar</Botao>
            </div>
          </form>
        )}

        {passo === 2 && (
          <div className="mt-6 space-y-4">
            <p className="text-sm text-slate-600">Como a sua equipe de TI trabalha?</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {MODOS.map(({ valor, titulo, texto, icone: Icone }) => (
                <button
                  key={valor}
                  type="button"
                  onClick={() => setModo(valor)}
                  className={`rounded-xl border-2 p-4 text-left transition ${
                    modo === valor ? 'border-primaria bg-primaria/5' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <Icone className="text-primaria" size={22} />
                  <p className="mt-2 font-medium text-slate-900">{titulo}</p>
                  <p className="mt-1 text-sm text-slate-500">{texto}</p>
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500">O modo não pode ser alterado depois da instalação.</p>
            <div className="flex justify-between">
              <Botao variante="secundario" onClick={() => setPasso(1)}>Voltar</Botao>
              <Botao onClick={() => setPasso(3)}>Continuar</Botao>
            </div>
          </div>
        )}

        {passo === 3 && (
          <form className="mt-6 space-y-4" onSubmit={concluir}>
            <p className="text-sm text-slate-600">Crie a conta do administrador do sistema.</p>
            <Campo rotulo="Nome">
              <Entrada required minLength={2} value={admin.nome} onChange={(e) => setAdmin({ ...admin, nome: e.target.value })} autoFocus />
            </Campo>
            <Campo rotulo="E-mail">
              <Entrada type="email" required value={admin.email} onChange={(e) => setAdmin({ ...admin, email: e.target.value })} />
            </Campo>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Senha" dica="Mínimo de 8 caracteres">
                <Entrada type="password" required minLength={8} value={admin.senha} onChange={(e) => setAdmin({ ...admin, senha: e.target.value })} />
              </Campo>
              <Campo rotulo="Confirmar senha">
                <Entrada type="password" required value={admin.confirmacao} onChange={(e) => setAdmin({ ...admin, confirmacao: e.target.value })} />
              </Campo>
            </div>
            <Alerta>{erro}</Alerta>
            <div className="flex justify-between">
              <Botao type="button" variante="secundario" onClick={() => setPasso(2)}>Voltar</Botao>
              <Botao type="submit" disabled={enviando}>{enviando ? 'Configurando…' : 'Concluir instalação'}</Botao>
            </div>
          </form>
        )}
      </Cartao>
    </div>
  );
}
