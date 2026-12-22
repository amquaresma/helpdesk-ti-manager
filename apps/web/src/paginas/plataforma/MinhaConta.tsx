import { CheckCircle2, ExternalLink, KeyRound, LogOut, Network, UserRound } from 'lucide-react';
import { FormEvent, ReactNode, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api } from '../../api';
import { CabecalhoPlataforma, CampoSenha } from '../../componentes/plataforma';
import { Alerta, Botao, Campo, Entrada } from '../../componentes/ui';
import { useConta } from '../../contaSessao';
import { TempoRealProvider } from '../../tempoReal';
import { DadosConta, NOMES_PERFIL } from '../../tipos';

type Msg = { ok: boolean; texto: string } | null;

function Aviso({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return msg.ok ? (
    <p className="flex items-center gap-1.5 text-sm text-emerald-700" role="status"><CheckCircle2 size={16} /> {msg.texto}</p>
  ) : (
    <Alerta>{msg.texto}</Alerta>
  );
}

function Secao({ icone, titulo, descricao, children }: { icone: ReactNode; titulo: string; descricao?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white">
      <div className="border-b border-slate-100 px-6 py-4">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">{icone} {titulo}</h2>
        {descricao && <p className="mt-0.5 text-sm text-slate-600">{descricao}</p>}
      </div>
      <div className="p-6">{children}</div>
    </section>
  );
}

/** Minha conta: a mesma em toda a plataforma (nome, e-mail, senha e espaços). */
export default function MinhaConta() {
  const { conta, espacos, carregando, entrarConta, recarregar, sair } = useConta();
  const navegar = useNavigate();
  const [dados, setDados] = useState<{ nome: string; email: string; senhaAtual: string } | null>(null);
  const [msgDados, setMsgDados] = useState<Msg>(null);
  const [senhas, setSenhas] = useState({ atual: '', nova: '', confirmacao: '' });
  const [msgSenha, setMsgSenha] = useState<Msg>(null);
  const [msgEspacos, setMsgEspacos] = useState<Msg>(null);

  if (carregando) return null;
  if (!conta) return <Navigate to="/entrar?volta=/conta" replace />;
  const rede = conta.origem === 'LDAP';
  const f = dados ?? { nome: conta.nome, email: conta.email, senhaAtual: '' };
  const mudaEmail = f.email.trim().toLowerCase() !== conta.email.toLowerCase();

  async function salvarDados(e: FormEvent) {
    e.preventDefault();
    setMsgDados(null);
    try {
      await api('/conta', { metodo: 'PATCH', corpo: { nome: f.nome, ...(mudaEmail && { email: f.email, senhaAtual: f.senhaAtual }) } });
      await recarregar();
      setDados(null);
      setMsgDados({ ok: true, texto: 'Dados salvos em todos os seus espaços.' });
    } catch (e) {
      setMsgDados({ ok: false, texto: (e as Error).message });
    }
  }

  async function trocarSenha(e: FormEvent) {
    e.preventDefault();
    if (senhas.nova !== senhas.confirmacao) return setMsgSenha({ ok: false, texto: 'A confirmação não confere com a nova senha' });
    try {
      const r = await api<DadosConta & { tokenConta: string }>('/conta/senha', { metodo: 'PATCH', corpo: { senhaAtual: senhas.atual, novaSenha: senhas.nova } });
      await entrarConta(r.tokenConta, r);
      setSenhas({ atual: '', nova: '', confirmacao: '' });
      setMsgSenha({ ok: true, texto: 'Senha alterada. As sessões em outros aparelhos foram encerradas.' });
    } catch (e) {
      setMsgSenha({ ok: false, texto: (e as Error).message });
    }
  }

  async function sairDoEspaco(slug: string, nome: string) {
    if (!confirm(`Sair do espaço "${nome}"? Você deixa de ver os chamados e avisos de lá. Para voltar, precisa de um convite.`)) return;
    try {
      await api(`/conta/espacos/${slug}`, { metodo: 'DELETE' });
      await recarregar();
      setMsgEspacos({ ok: true, texto: `Você saiu de "${nome}".` });
    } catch (e) {
      setMsgEspacos({ ok: false, texto: (e as Error).message });
    }
  }

  return (
    <TempoRealProvider>
      <div className="min-h-screen bg-slate-50">
        <CabecalhoPlataforma conta={conta} aoSair={() => { sair(); navegar('/'); }} />
        <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 lg:px-6">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Minha conta</h1>
            <p className="mt-1 text-sm text-slate-600">Vale para a plataforma inteira: o que você muda aqui muda em todos os seus espaços.</p>
          </div>

          <Secao icone={<UserRound size={18} />} titulo="Seus dados">
            {rede ? (
              <div className="space-y-2 text-sm text-slate-700">
                <p><span className="text-slate-500">Nome:</span> {conta.nome}</p>
                <p className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-slate-600">
                  <Network size={16} className="mt-0.5 shrink-0" />
                  Você entra com o usuário de rede (AD) de um espaço. Nome, e-mail e senha vêm de lá: para mudar, fale com a TI.
                </p>
              </div>
            ) : (
              <form onSubmit={salvarDados} className="space-y-4">
                <Campo rotulo="Nome">
                  <Entrada required minLength={2} maxLength={120} value={f.nome} onChange={(e) => setDados({ ...f, nome: e.target.value })} />
                </Campo>
                <Campo rotulo="E-mail" dica="É com ele que você entra e recebe os avisos.">
                  <Entrada type="email" required value={f.email} onChange={(e) => setDados({ ...f, email: e.target.value })} />
                </Campo>
                {mudaEmail && (
                  <Campo rotulo="Sua senha atual" dica="Para trocar o e-mail, confirme que é você.">
                    <Entrada type="password" required autoComplete="current-password" value={f.senhaAtual} onChange={(e) => setDados({ ...f, senhaAtual: e.target.value })} />
                  </Campo>
                )}
                <Aviso msg={msgDados} />
                <Botao type="submit" disabled={!dados}>Salvar</Botao>
              </form>
            )}
          </Secao>

          {!rede && (
            <Secao icone={<KeyRound size={18} />} titulo="Senha" descricao="Trocar a senha encerra as sessões abertas em outros aparelhos.">
              <form onSubmit={trocarSenha} className="space-y-4">
                <CampoSenha rotulo="Senha atual" autoComplete="current-password" required value={senhas.atual} onChange={(e) => setSenhas({ ...senhas, atual: e.target.value })} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <CampoSenha rotulo="Nova senha" autoComplete="new-password" required minLength={8} medidor value={senhas.nova} onChange={(e) => setSenhas({ ...senhas, nova: e.target.value })} />
                  <CampoSenha rotulo="Confirmar" autoComplete="new-password" required value={senhas.confirmacao} onChange={(e) => setSenhas({ ...senhas, confirmacao: e.target.value })} />
                </div>
                <Aviso msg={msgSenha} />
                <Botao type="submit">Trocar senha</Botao>
              </form>
            </Secao>
          )}

          <Secao icone={<ExternalLink size={18} />} titulo="Seus espaços" descricao="Perfil, setor e preferências de cada espaço ficam no seu perfil dentro dele.">
            {espacos.length === 0 ? (
              <p className="text-sm text-slate-600">Você ainda não participa de nenhum espaço.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {espacos.map((e) => (
                  <li key={e.slug} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <span className="h-8 w-8 shrink-0 rounded-lg" style={{ background: e.ativo ? e.corPrimaria : '#94a3b8' }} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-900">{e.nome}</span>
                      <span className="block text-xs text-slate-600">{e.ativo && e.perfil ? NOMES_PERFIL[e.perfil] : 'Acesso desativado'}</span>
                    </span>
                    {e.ativo && (
                      <>
                        <a href={`/e/${e.slug}`} className="text-sm font-medium text-blue-700 hover:underline">Abrir</a>
                        <a href={`/e/${e.slug}/perfil`} className="text-sm text-slate-700 hover:underline">Meu perfil lá</a>
                      </>
                    )}
                    {!rede && (
                      <button onClick={() => sairDoEspaco(e.slug, e.nome)} className="text-sm text-red-700 hover:underline">Sair</button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4"><Aviso msg={msgEspacos} /></div>
          </Secao>

          <button onClick={() => { sair(); navegar('/'); }} className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 hover:text-slate-900">
            <LogOut size={16} /> Sair da conta neste navegador
          </button>
        </main>
      </div>
    </TempoRealProvider>
  );
}
