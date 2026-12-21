import { CheckCircle2, Plus, XCircle } from 'lucide-react';
import { FormEvent, ReactNode, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { Alerta, Botao, Cabecalho, Campo, Cartao, Entrada, Selecao } from '../componentes/ui';
import { useSessao } from '../sessao';
import { Categoria, ConfigEmail, ConfigLdap, Criticidade, CRITICIDADES, EtapaTeste, NOMES_PERFIL, Perfil, Ref, Sla } from '../tipos';

const ABAS = [
  { id: 'atendimento', rotulo: 'Atendimento' },
  { id: 'rede', rotulo: 'Login de rede (AD)', soAdmin: true },
  { id: 'email', rotulo: 'E-mail', soAdmin: true },
];

/** Modo multi: o link que a equipe usa para entrar neste ambiente. */
function EnderecoAmbiente() {
  const { config } = useSessao();
  const [copiado, setCopiado] = useState(false);
  if (config?.modoInstalacao !== 'multi' || !config.slug) return null;
  const link = `${window.location.origin}/entrar/${config.slug}`;
  return (
    <Cartao className="mb-6 flex flex-wrap items-center justify-between gap-3 p-4">
      <div>
        <p className="text-sm font-medium text-slate-900">Endereço de acesso da sua equipe</p>
        <p className="font-mono text-sm text-slate-600">{link}</p>
      </div>
      <Botao
        variante="secundario"
        onClick={() => {
          void navigator.clipboard?.writeText(link).then(() => {
            setCopiado(true);
            setTimeout(() => setCopiado(false), 2000);
          });
        }}
      >
        {copiado ? 'Copiado!' : 'Copiar link'}
      </Botao>
    </Cartao>
  );
}

export default function Configuracoes() {
  const { usuario } = useSessao();
  const admin = usuario?.perfil === 'ADMIN';
  const [params, setParams] = useSearchParams();
  const aba = params.get('aba') ?? 'atendimento';
  const abas = ABAS.filter((a) => !a.soAdmin || admin);

  return (
    <>
      <Cabecalho titulo="Configurações" descricao="Atendimento, login de rede e envio de e-mails" />
      <EnderecoAmbiente />
      <div className="mb-6 flex flex-wrap gap-1 border-b border-slate-200">
        {abas.map((a) => (
          <button
            key={a.id}
            onClick={() => setParams({ aba: a.id })}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${aba === a.id ? 'border-primaria font-medium text-primaria' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
          >
            {a.rotulo}
          </button>
        ))}
      </div>
      {aba === 'rede' && admin ? <AbaRede /> : aba === 'email' && admin ? <AbaEmail /> : <AbaAtendimento />}
    </>
  );
}

// =====================================================================
// Atendimento: SLA, fechamento automático e categorias
// =====================================================================

const ORDEM: Criticidade[] = ['CRITICA', 'ALTA', 'MEDIA', 'BAIXA'];
const emHoras = (min: number) => String(Math.round((min / 60) * 100) / 100).replace('.', ',');
const emMinutos = (horas: string) => Math.round(parseFloat(horas.replace(',', '.')) * 60);

function AbaAtendimento() {
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [nova, setNova] = useState('');
  const [erroCat, setErroCat] = useState('');
  const [sla, setSla] = useState<Record<Criticidade, { resposta: string; solucao: string }> | null>(null);
  const [msgSla, setMsgSla] = useState<Msg>(null);
  const [dias, setDias] = useState('');
  const [msgDias, setMsgDias] = useState<Msg>(null);

  const carregarCategorias = useCallback(() => api<Categoria[]>('/categorias?todas=true').then(setCategorias), []);

  useEffect(() => {
    carregarCategorias();
    api<Sla>('/sla').then((s) =>
      setSla(Object.fromEntries(ORDEM.map((c) => [c, { resposta: emHoras(s[c].respostaMin), solucao: emHoras(s[c].solucaoMin) }])) as never),
    );
    api<{ fecharResolvidosAposDias: number }>('/integracoes/chamados').then((c) => setDias(String(c.fecharResolvidosAposDias)));
  }, [carregarCategorias]);

  async function criarCategoria(e: FormEvent) {
    e.preventDefault();
    setErroCat('');
    try {
      await api('/categorias', { metodo: 'POST', corpo: { nome: nova } });
      setNova('');
      carregarCategorias();
    } catch (e) {
      setErroCat((e as Error).message);
    }
  }

  async function salvarSla(e: FormEvent) {
    e.preventDefault();
    if (!sla) return;
    setMsgSla(null);
    try {
      await api('/sla', {
        metodo: 'PUT',
        corpo: { itens: ORDEM.map((c) => ({ criticidade: c, respostaMin: emMinutos(sla[c].resposta), solucaoMin: emMinutos(sla[c].solucao) })) },
      });
      setMsgSla({ ok: true, texto: 'Prazos salvos. Valem para chamados abertos daqui pra frente.' });
    } catch (e) {
      setMsgSla({ ok: false, texto: (e as Error).message });
    }
  }

  async function salvarDias(e: FormEvent) {
    e.preventDefault();
    setMsgDias(null);
    try {
      await api('/integracoes/chamados', { metodo: 'PUT', corpo: { fecharResolvidosAposDias: Number(dias) } });
      setMsgDias({ ok: true, texto: Number(dias) ? `Resolvidos sem resposta fecham em ${dias} dia(s).` : 'Fechamento automático desligado.' });
    } catch (e) {
      setMsgDias({ ok: false, texto: (e as Error).message });
    }
  }

  async function executarAgora() {
    setMsgDias(null);
    try {
      const r = await api<{ fechados: number; preventivas: number; contratos: { avisos: number; renovados: number } }>('/rotinas/executar', { metodo: 'POST' });
      const partes = [
        r.fechados && `${r.fechados} chamado(s) fechado(s)`,
        r.preventivas && `${r.preventivas} preventiva(s) aberta(s)`,
        r.contratos.avisos && `${r.contratos.avisos} aviso(s) de contrato`,
        r.contratos.renovados && `${r.contratos.renovados} contrato(s) renovado(s)`,
      ].filter(Boolean);
      setMsgDias({ ok: true, texto: partes.length ? `Feito: ${partes.join(', ')}.` : 'Rotinas executadas: nada pendente agora.' });
    } catch (e) {
      setMsgDias({ ok: false, texto: (e as Error).message });
    }
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <div className="space-y-6">
        <Cartao>
          <TituloCartao titulo="Prazos de SLA" texto="Tempo máximo, em horas, contado a partir da abertura do chamado" />
          {sla && (
            <form onSubmit={salvarSla} className="p-5">
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="pb-2 pr-4 font-medium">Criticidade</th><th className="pb-2 pr-3 font-medium">1ª resposta (h)</th><th className="pb-2 font-medium">Solução (h)</th></tr>
                </thead>
                <tbody>
                  {ORDEM.map((c) => (
                    <tr key={c}>
                      <td className="py-1.5"><span className={`rounded px-2 py-0.5 text-xs font-medium ${CRITICIDADES[c].classe}`}>{CRITICIDADES[c].nome}</span></td>
                      {(['resposta', 'solucao'] as const).map((campo) => (
                        <td key={campo} className="py-1.5 pr-3">
                          <Entrada inputMode="decimal" required aria-label={`${CRITICIDADES[c].nome}: ${campo === 'resposta' ? '1ª resposta' : 'solução'} em horas`} value={sla[c][campo]} onChange={(e) => setSla({ ...sla, [c]: { ...sla[c], [campo]: e.target.value } })} className="w-24" />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <Mensagem m={msgSla} />
              <Botao type="submit" className="mt-4">Salvar prazos</Botao>
            </form>
          )}
        </Cartao>

        <Cartao>
          <TituloCartao titulo="Fechamento automático" texto="Chamado resolvido que o solicitante não confirma é fechado sozinho" />
          <form onSubmit={salvarDias} className="space-y-3 p-5">
            <Campo rotulo="Fechar depois de (dias)" dica="0 = desligado">
              <Entrada type="number" min={0} max={60} required value={dias} onChange={(e) => setDias(e.target.value)} className="w-28" />
            </Campo>
            <Mensagem m={msgDias} />
            <div className="flex flex-wrap gap-2">
              <Botao type="submit">Salvar</Botao>
              <Botao type="button" variante="secundario" onClick={executarAgora}>Executar agora</Botao>
            </div>
            <p className="text-xs text-slate-500">A verificação roda sozinha a cada hora.</p>
          </form>
        </Cartao>
      </div>

      <Cartao>
        <TituloCartao titulo="Categorias" texto="Usadas nos chamados e no armário digital" />
        <form onSubmit={criarCategoria} className="flex gap-2 border-b border-slate-100 p-4">
          <Entrada placeholder="Nova categoria" required minLength={2} value={nova} onChange={(e) => setNova(e.target.value)} />
          <Botao type="submit" aria-label="Adicionar categoria"><Plus size={16} /></Botao>
        </form>
        {erroCat && <div className="px-4 pt-3"><Alerta>{erroCat}</Alerta></div>}
        <ul className="divide-y divide-slate-100">
          {categorias.map((c) => (
            <li key={c.id} className={`flex items-center justify-between px-5 py-2.5 ${c.ativo ? '' : 'opacity-50'}`}>
              <div>
                <p className="text-sm text-slate-800">{c.nome}</p>
                {c.descricao && <p className="text-xs text-slate-500">{c.descricao}</p>}
              </div>
              <button onClick={() => api(`/categorias/${c.id}`, { metodo: 'PATCH', corpo: { ativo: !c.ativo } }).then(carregarCategorias)} className="text-xs text-slate-500 hover:text-primaria">
                {c.ativo ? 'Desativar' : 'Reativar'}
              </button>
            </li>
          ))}
        </ul>
      </Cartao>
    </div>
  );
}

// =====================================================================
// Login de rede (AD / LDAP)
// =====================================================================

const GRUPOS: Perfil[] = ['ADMIN', 'GESTOR_TI', 'TECNICO', 'GESTOR'];

function AbaRede() {
  const { config } = useSessao();
  const [cfg, setCfg] = useState<ConfigLdap | null>(null);
  const [senha, setSenha] = useState('');
  const [teste, setTeste] = useState({ login: '', senha: '' });
  const [resultado, setResultado] = useState<{ ok: boolean; etapas: EtapaTeste[] } | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [ocupado, setOcupado] = useState(false);
  const [clientes, setClientes] = useState<Ref[]>([]);

  useEffect(() => {
    api<ConfigLdap>('/integracoes/ldap').then(setCfg);
    if (config?.modo === 'MSP') api<Ref[]>('/clientes').then(setClientes);
  }, [config?.modo]);

  if (!cfg) return null;
  const mudar = <K extends keyof ConfigLdap>(k: K, v: ConfigLdap[K]) => setCfg({ ...cfg, [k]: v });
  const corpo = () => {
    const { senhaDefinida: _s, ...resto } = cfg;
    return { ...resto, senha: senha || undefined };
  };

  async function testar() {
    setOcupado(true);
    setResultado(null);
    setMsg(null);
    try {
      setResultado(
        await api('/integracoes/ldap/testar', { metodo: 'POST', corpo: { ...corpo(), loginTeste: teste.login || undefined, senhaTeste: teste.senha || undefined } }),
      );
    } catch (e) {
      setMsg({ ok: false, texto: (e as Error).message });
    }
    setOcupado(false);
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      setCfg(await api<ConfigLdap>('/integracoes/ldap', { metodo: 'PUT', corpo: corpo() }));
      setSenha('');
      setMsg({ ok: true, texto: cfg?.ativo ? 'Login de rede ativado. Quem existe no AD já pode entrar com o usuário do computador.' : 'Configuração salva (desativada).' });
    } catch (e) {
      setMsg({ ok: false, texto: (e as Error).message });
    }
  }

  return (
    <form onSubmit={salvar} className="grid items-start gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <Cartao>
          <TituloCartao titulo="Servidor" texto="Active Directory ou outro servidor LDAP da organização" />
          <div className="space-y-4 p-5">
            <Interruptor ativo={cfg.ativo} aoMudar={(v) => mudar('ativo', v)} rotulo="Permitir login com usuário de rede" />
            <Campo rotulo="Endereço" dica="ldap://servidor:389 ou ldaps://servidor:636 (recomendado: ldaps)">
              <Entrada placeholder="ldaps://dc01.empresa.local:636" value={cfg.url} onChange={(e) => mudar('url', e.target.value)} />
            </Campo>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Conta de serviço (DN)" dica="Conta que só precisa ler usuários">
                <Entrada placeholder="CN=svc-helpdesk,OU=Servicos,DC=empresa,DC=local" value={cfg.bindDn} onChange={(e) => mudar('bindDn', e.target.value)} />
              </Campo>
              <Campo rotulo="Senha da conta de serviço" dica={cfg.senhaDefinida ? 'Já existe uma senha salva. Deixe em branco para manter.' : 'Fica guardada criptografada'}>
                <Entrada type="password" autoComplete="new-password" placeholder={cfg.senhaDefinida ? '••••••••' : ''} value={senha} onChange={(e) => setSenha(e.target.value)} />
              </Campo>
            </div>
            <Campo rotulo="DN base (onde procurar os usuários)">
              <Entrada placeholder="OU=Usuarios,DC=empresa,DC=local" value={cfg.baseDn} onChange={(e) => mudar('baseDn', e.target.value)} />
            </Campo>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Tipo de servidor">
                <Selecao value={cfg.atributoLogin} onChange={(e) => mudar('atributoLogin', e.target.value as ConfigLdap['atributoLogin'])}>
                  <option value="sAMAccountName">Active Directory (Windows)</option>
                  <option value="uid">OpenLDAP / outros</option>
                </Selecao>
              </Campo>
              <div className="pt-6">
                <label className="flex items-start gap-2 text-sm text-slate-700">
                  <input type="checkbox" className="mt-0.5" checked={cfg.ignorarCertificado} onChange={(e) => mudar('ignorarCertificado', e.target.checked)} />
                  <span>Aceitar certificado autoassinado<span className="block text-xs text-slate-500">Vale para ldaps://. Comum em AD interno; use só em rede confiável.</span></span>
                </label>
              </div>
            </div>
          </div>
        </Cartao>

        <Cartao>
          <TituloCartao titulo="Contas e perfis" texto="O que acontece quando alguém do AD entra pela primeira vez" />
          <div className="space-y-4 p-5">
            <Interruptor ativo={cfg.criarUsuarios} aoMudar={(v) => mudar('criarUsuarios', v)} rotulo="Criar a conta automaticamente no primeiro login" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Perfil padrão" dica="Para quem não está em nenhum grupo abaixo">
                <Selecao value={cfg.perfilPadrao} onChange={(e) => mudar('perfilPadrao', e.target.value as Perfil)}>
                  {(['COLABORADOR', 'GESTOR', 'TECNICO'] as Perfil[]).map((p) => <option key={p} value={p}>{NOMES_PERFIL[p]}</option>)}
                </Selecao>
              </Campo>
              {config?.modo === 'MSP' && (
                <Campo rotulo="Cliente das contas do AD">
                  <Selecao value={cfg.clienteId ?? ''} onChange={(e) => mudar('clienteId', e.target.value || null)}>
                    <option value="">Selecione…</option>
                    {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </Selecao>
                </Campo>
              )}
            </div>
            <div>
              <p className="mb-1 text-sm font-medium text-slate-700">Perfil pelos grupos do AD (opcional)</p>
              <p className="mb-3 text-xs text-slate-500">
                Nome do grupo (ex.: <code>TI-Tecnicos</code>) ou o DN completo. Quando algum grupo está preenchido, o AD passa a decidir o perfil a cada login.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {GRUPOS.map((p) => (
                  <Campo key={p} rotulo={NOMES_PERFIL[p]}>
                    <Entrada value={cfg.grupos[p] ?? ''} onChange={(e) => mudar('grupos', { ...cfg.grupos, [p]: e.target.value })} />
                  </Campo>
                ))}
              </div>
            </div>
          </div>
        </Cartao>
        <Mensagem m={msg} />
        <Botao type="submit">Salvar configuração</Botao>
      </div>

      <aside className="space-y-4">
        <Cartao>
          <TituloCartao titulo="Testar" texto="Testa com o que está na tela, mesmo sem salvar" />
          <div className="space-y-3 p-5">
            <Campo rotulo="Usuário para teste (opcional)">
              <Entrada placeholder="joao.silva" value={teste.login} onChange={(e) => setTeste({ ...teste, login: e.target.value })} />
            </Campo>
            <Campo rotulo="Senha desse usuário (opcional)">
              <Entrada type="password" autoComplete="off" value={teste.senha} onChange={(e) => setTeste({ ...teste, senha: e.target.value })} />
            </Campo>
            <Botao type="button" variante="secundario" className="w-full" disabled={ocupado} onClick={testar}>
              {ocupado ? 'Testando…' : 'Testar conexão'}
            </Botao>
            {resultado && (
              <ul className="space-y-2 pt-2">
                {resultado.etapas.map((e) => (
                  <li key={e.etapa} className="flex gap-2 text-sm">
                    {e.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" /> : <XCircle size={16} className="mt-0.5 shrink-0 text-red-500" />}
                    <span><span className="font-medium text-slate-800">{e.etapa}</span><span className="block text-xs text-slate-500">{e.detalhe}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Cartao>
        <Cartao className="p-5 text-xs text-slate-600">
          <p className="mb-1 font-medium text-slate-800">Como funciona o login</p>
          <ul className="list-disc space-y-1 pl-4">
            <li>Contas criadas no sistema (como o admin da instalação) continuam entrando com a senha local, mesmo se o AD cair.</li>
            <li>Para passar uma conta que já existe para o AD, edite o usuário e preencha "Usuário de rede".</li>
            <li>Desativar alguém no sistema bloqueia o acesso, mesmo com a senha do AD certa.</li>
          </ul>
        </Cartao>
      </aside>
    </form>
  );
}

// =====================================================================
// E-mail (SMTP)
// =====================================================================

function AbaEmail() {
  const { usuario } = useSessao();
  const [cfg, setCfg] = useState<ConfigEmail | null>(null);
  const [senha, setSenha] = useState('');
  const [para, setPara] = useState(usuario?.email ?? '');
  const [msg, setMsg] = useState<Msg>(null);
  const [msgTeste, setMsgTeste] = useState<Msg>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    api<ConfigEmail>('/integracoes/email').then((c) => setCfg({ ...c, urlSistema: c.urlSistema || window.location.origin }));
  }, []);

  if (!cfg) return null;
  const mudar = <K extends keyof ConfigEmail>(k: K, v: ConfigEmail[K]) => setCfg({ ...cfg, [k]: v });
  const corpo = () => {
    const { senhaDefinida: _s, ...resto } = cfg;
    return { ...resto, senha: senha || undefined };
  };

  async function testar() {
    setOcupado(true);
    setMsgTeste(null);
    try {
      const r = await api<{ ok: boolean; detalhe: string }>('/integracoes/email/testar', { metodo: 'POST', corpo: { ...corpo(), para } });
      setMsgTeste({ ok: r.ok, texto: r.detalhe });
    } catch (e) {
      setMsgTeste({ ok: false, texto: (e as Error).message });
    }
    setOcupado(false);
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      setCfg(await api<ConfigEmail>('/integracoes/email', { metodo: 'PUT', corpo: corpo() }));
      setSenha('');
      setMsg({ ok: true, texto: cfg?.ativo ? 'Envio de e-mails ativado. Cada notificação do sino também vai por e-mail.' : 'Configuração salva (desativada).' });
    } catch (e) {
      setMsg({ ok: false, texto: (e as Error).message });
    }
  }

  return (
    <form onSubmit={salvar} className="grid items-start gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <Cartao>
          <TituloCartao titulo="Servidor de e-mail (SMTP)" texto="Avisos de chamados por e-mail. Cada pessoa pode desligar em Minha conta." />
          <div className="space-y-4 p-5">
            <Interruptor ativo={cfg.ativo} aoMudar={(v) => mudar('ativo', v)} rotulo="Enviar notificações por e-mail" />
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <Campo rotulo="Servidor">
                  <Entrada placeholder="smtp.empresa.com.br" value={cfg.host} onChange={(e) => mudar('host', e.target.value)} />
                </Campo>
              </div>
              <Campo rotulo="Porta">
                <Entrada type="number" value={cfg.porta} onChange={(e) => mudar('porta', Number(e.target.value))} />
              </Campo>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Usuário">
                <Entrada autoComplete="off" placeholder="helpdesk@empresa.com.br" value={cfg.usuario} onChange={(e) => mudar('usuario', e.target.value)} />
              </Campo>
              <Campo rotulo="Senha" dica={cfg.senhaDefinida ? 'Já existe uma senha salva. Deixe em branco para manter.' : 'Fica guardada criptografada'}>
                <Entrada type="password" autoComplete="new-password" placeholder={cfg.senhaDefinida ? '••••••••' : ''} value={senha} onChange={(e) => setSenha(e.target.value)} />
              </Campo>
            </div>
            <Campo rotulo="Remetente" dica="Como aparece para quem recebe">
              <Entrada placeholder="Helpdesk TI <helpdesk@empresa.com.br>" value={cfg.remetente} onChange={(e) => mudar('remetente', e.target.value)} />
            </Campo>
            <Campo rotulo="Endereço do sistema" dica="Usado no botão 'Abrir no sistema' dos e-mails">
              <Entrada placeholder="https://helpdesk.empresa.local" value={cfg.urlSistema} onChange={(e) => mudar('urlSistema', e.target.value)} />
            </Campo>
            <div className="flex flex-wrap gap-6">
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" className="mt-0.5" checked={cfg.seguro} onChange={(e) => mudar('seguro', e.target.checked)} />
                <span>SSL direto<span className="block text-xs text-slate-500">Marque para a porta 465. Na 587 deixe desmarcado.</span></span>
              </label>
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" className="mt-0.5" checked={cfg.ignorarCertificado} onChange={(e) => mudar('ignorarCertificado', e.target.checked)} />
                <span>Aceitar certificado autoassinado</span>
              </label>
            </div>
          </div>
        </Cartao>
        <Mensagem m={msg} />
        <Botao type="submit">Salvar configuração</Botao>
      </div>

      <aside>
        <Cartao>
          <TituloCartao titulo="Testar" texto="Envia um e-mail com o que está na tela" />
          <div className="space-y-3 p-5">
            <Campo rotulo="Enviar para">
              <Entrada type="email" value={para} onChange={(e) => setPara(e.target.value)} />
            </Campo>
            <Botao type="button" variante="secundario" className="w-full" disabled={ocupado || !para} onClick={testar}>
              {ocupado ? 'Enviando…' : 'Enviar e-mail de teste'}
            </Botao>
            <Mensagem m={msgTeste} />
          </div>
        </Cartao>
      </aside>
    </form>
  );
}

// =====================================================================
// Pedaços reutilizados
// =====================================================================

type Msg = { ok: boolean; texto: string } | null;

function Mensagem({ m }: { m: Msg }) {
  if (!m) return null;
  return (
    <p className={`flex items-start gap-1.5 text-sm ${m.ok ? 'text-emerald-700' : 'text-red-600'}`}>
      {m.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <XCircle size={16} className="mt-0.5 shrink-0" />}
      {m.texto}
    </p>
  );
}

function TituloCartao({ titulo, texto }: { titulo: string; texto?: ReactNode }) {
  return (
    <div className="border-b border-slate-200 px-5 py-4">
      <h2 className="font-semibold text-slate-900">{titulo}</h2>
      {texto && <p className="text-xs text-slate-500">{texto}</p>}
    </div>
  );
}

function Interruptor({ ativo, aoMudar, rotulo }: { ativo: boolean; aoMudar: (v: boolean) => void; rotulo: string }) {
  return (
    <button type="button" role="switch" aria-checked={ativo} onClick={() => aoMudar(!ativo)} className="flex items-center gap-3 text-sm font-medium text-slate-800">
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${ativo ? 'bg-primaria' : 'bg-slate-300'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${ativo ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
      {rotulo}
    </button>
  );
}
