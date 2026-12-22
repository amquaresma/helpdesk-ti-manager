import { Copy, KeyRound, Link2, Pencil, Plus, Search, Trash2, UserCheck } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { Alerta, Botao, Cabecalho, Campo, Cartao, Entrada, Modal, SeloStatus, Selecao, Vazio } from '../componentes/ui';
import { useSessao } from '../sessao';
import { ClienteArvore, EQUIPE_TI, NOMES_PERFIL, Perfil, Usuario } from '../tipos';
import { dataBr } from '../formatos';

interface Formulario {
  nome: string;
  email: string;
  senha: string;
  perfil: Perfil;
  clienteId: string;
  setorId: string;
  salaId: string;
  cargo: string;
  usuarioRede: string;
}

const VAZIO: Formulario = { nome: '', email: '', senha: '', perfil: 'COLABORADOR', clienteId: '', setorId: '', salaId: '', cargo: '', usuarioRede: '' };

export default function Usuarios() {
  const { config, usuario: eu } = useSessao();
  const msp = config?.modo === 'MSP';
  const podeEditar = eu?.perfil === 'ADMIN' || eu?.perfil === 'GESTOR_TI';

  const [lista, setLista] = useState<Usuario[]>([]);
  const [arvore, setArvore] = useState<ClienteArvore[]>([]);
  const [busca, setBusca] = useState('');
  const [filtroPerfil, setFiltroPerfil] = useState('');
  const [editando, setEditando] = useState<Usuario | 'novo' | null>(null);
  const [form, setForm] = useState<Formulario>(VAZIO);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [emailInfo, setEmailInfo] = useState<{ email: string; contaExistente: boolean; jaNoEspaco: boolean } | null>(null);

  // Novo usuário: o e-mail já tem conta na plataforma? (aí não se define senha)
  useEffect(() => {
    if (editando !== 'novo' || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) return setEmailInfo(null);
    const email = form.email.trim();
    const t = setTimeout(() => {
      api<{ contaExistente: boolean; jaNoEspaco: boolean }>(`/usuarios/verificar-email?email=${encodeURIComponent(email)}`)
        .then((r) => setEmailInfo({ email, ...r }))
        .catch(() => setEmailInfo(null));
    }, 400);
    return () => clearTimeout(t);
  }, [editando, form.email]);
  const contaExistente = emailInfo?.email === form.email.trim() && emailInfo.contaExistente;

  const carregar = useCallback(() => {
    const p = new URLSearchParams();
    if (busca) p.set('busca', busca);
    if (filtroPerfil) p.set('perfil', filtroPerfil);
    return api<Usuario[]>(`/usuarios?${p}`).then(setLista);
  }, [busca, filtroPerfil]);

  useEffect(() => {
    const t = setTimeout(carregar, 250);
    return () => clearTimeout(t);
  }, [carregar]);

  useEffect(() => {
    api<ClienteArvore[]>('/organizacao/arvore').then(setArvore);
  }, []);

  // Opções dependentes: cliente → setores → salas
  const equipeTi = EQUIPE_TI.includes(form.perfil);
  const setoresDisponiveis = useMemo(() => {
    const clientes = msp && !equipeTi ? arvore.filter((c) => c.id === form.clienteId) : arvore;
    return clientes.flatMap((c) =>
      c.unidades.flatMap((u) => u.setores.map((s) => ({ ...s, rotulo: `${msp ? c.nome + ' · ' : ''}${u.nome} · ${s.nome}` }))),
    );
  }, [arvore, form.clienteId, equipeTi, msp]);
  const salasDisponiveis = setoresDisponiveis.find((s) => s.id === form.setorId)?.salas ?? [];

  function abrir(u: Usuario | 'novo') {
    setErro('');
    setEditando(u);
    setForm(
      u === 'novo'
        ? { ...VAZIO, clienteId: arvore[0]?.id ?? '' }
        : {
            nome: u.nome,
            email: u.email,
            senha: '',
            perfil: u.perfil,
            clienteId: u.clienteId ?? '',
            setorId: u.setorId ?? '',
            salaId: u.salaId ?? '',
            cargo: u.cargo ?? '',
            usuarioRede: u.usuarioRede ?? '',
          },
    );
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    const corpo = {
      nome: form.nome,
      email: form.email,
      perfil: form.perfil,
      cargo: form.cargo || undefined,
      clienteId: msp && !equipeTi ? form.clienteId || undefined : undefined,
      setorId: form.setorId || (editando === 'novo' ? undefined : null),
      salaId: form.salaId || (editando === 'novo' ? undefined : null),
      // Só o admin mexe no vínculo com o AD, e só quando o valor mudou
      ...(eu?.perfil === 'ADMIN' &&
        editando !== 'novo' &&
        editando &&
        form.usuarioRede.trim() !== (editando.usuarioRede ?? '') && { usuarioRede: form.usuarioRede.trim() || null }),
    };
    try {
      if (editando === 'novo') {
        const r = await api<{ contaExistente: boolean; nome: string }>('/usuarios', { metodo: 'POST', corpo: { ...corpo, ...(!contaExistente && { senha: form.senha }) } });
        setAviso(
          r.contaExistente
            ? `Pronto: ${r.nome} já tinha conta, então o espaço apareceu na página inicial e o acesso é com a senha que já usa.`
            : `Pronto: ${r.nome} já pode entrar. Passe o e-mail e a senha provisória para a pessoa; a própria senha é criada no primeiro acesso.`,
        );
      } else if (editando) {
        await api(`/usuarios/${editando.id}`, { metodo: 'PATCH', corpo });
      }
      setEditando(null);
      carregar();
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  /** Só para quem usa a conta apenas neste espaço; senão a própria pessoa usa "Esqueci minha senha". */
  async function definirSenha(u: Usuario) {
    const nova = prompt(`Senha provisória para ${u.nome} (mínimo 8 caracteres). A pessoa cria a própria senha no próximo acesso.`);
    if (!nova) return;
    try {
      await api(`/usuarios/${u.id}/redefinir-senha`, { metodo: 'POST', corpo: { novaSenha: nova } });
      setEditando(null);
      setAviso(`Senha provisória definida para ${u.nome}.`);
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  async function alternarAtivo(u: Usuario) {
    try {
      await api(`/usuarios/${u.id}`, { metodo: 'PATCH', corpo: { ativo: !u.ativo } });
      setEditando(null);
      carregar();
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  const perfisPermitidos = (Object.keys(NOMES_PERFIL) as Perfil[]).filter((p) => p !== 'ADMIN' || eu?.perfil === 'ADMIN');

  return (
    <>
      <Cabecalho
        titulo="Usuários"
        descricao="Equipe de TI, gestores e colaboradores"
        acoes={podeEditar && <Botao onClick={() => abrir('novo')}><Plus size={16} /> Novo usuário</Botao>}
      />

      {aviso && (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900" role="status">
          <span>{aviso}</span>
          <button onClick={() => setAviso('')} className="text-emerald-800 hover:underline">Fechar</button>
        </div>
      )}
      {podeEditar && <LinksDeConvite msp={msp} clientes={arvore} />}

      <Cartao>
        <div className="flex flex-wrap gap-3 border-b border-slate-200 p-4">
          <div className="relative min-w-56 flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <Entrada placeholder="Buscar por nome ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-9" />
          </div>
          <div className="w-full sm:w-48">
            <Selecao value={filtroPerfil} onChange={(e) => setFiltroPerfil(e.target.value)} aria-label="Perfil">
              <option value="">Todos os perfis</option>
              {Object.entries(NOMES_PERFIL).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
            </Selecao>
          </div>
        </div>

        {lista.length === 0 ? (
          <Vazio>Nenhum usuário encontrado.</Vazio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Nome</th>
                  <th className="px-4 py-3 font-medium">Perfil</th>
                  {msp && <th className="px-4 py-3 font-medium">Cliente</th>}
                  <th className="px-4 py-3 font-medium">Local</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  {podeEditar && <th className="px-4 py-3" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lista.map((u) => (
                  <tr key={u.id} className={u.ativo ? '' : 'opacity-50'}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {u.nome}{!u.ativo && ' (inativo)'}
                        {u.origemAuth === 'LDAP' && (
                          <span className="ml-2 rounded bg-sky-100 px-1.5 py-0.5 align-middle text-[10px] font-medium uppercase text-sky-800" title={`Usuário de rede: ${u.usuarioRede}`}>
                            Rede
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-4 py-3">{NOMES_PERFIL[u.perfil]}</td>
                    {msp && <td className="px-4 py-3">{u.cliente?.nome ?? <span className="text-slate-500">Equipe de TI</span>}</td>}
                    <td className="px-4 py-3 text-slate-600">
                      {[u.setor?.unidade?.nome, u.setor?.nome, u.sala?.nome].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="px-4 py-3"><SeloStatus status={u.status} /></td>
                    {podeEditar && (
                      <td className="px-4 py-3 text-right">
                        <button onClick={() => abrir(u)} className="text-slate-500 hover:text-primaria" aria-label={`Editar ${u.nome}`}>
                          <Pencil size={16} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Cartao>

      <Modal titulo={editando === 'novo' ? 'Novo usuário' : 'Editar usuário'} aberto={!!editando} aoFechar={() => setEditando(null)}>
        <form className="space-y-4" onSubmit={salvar}>
          <Campo rotulo="Nome">
            <Entrada required minLength={2} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
          </Campo>
          <Campo rotulo="E-mail">
            <Entrada type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Campo>
          {editando === 'novo' && emailInfo?.email === form.email.trim() && emailInfo.jaNoEspaco && (
            <Alerta>Já existe um usuário com este e-mail neste espaço.</Alerta>
          )}
          {editando === 'novo' && contaExistente && !emailInfo?.jaNoEspaco && (
            <p className="flex items-start gap-2 rounded-lg bg-blue-50 px-3 py-2.5 text-sm text-blue-900">
              <UserCheck size={16} className="mt-0.5 shrink-0" />
              <span>
                Este e-mail já tem conta na plataforma. A pessoa vai ver este espaço na página inicial dela e continua entrando com a senha que já usa
                (o nome dela também é mantido).
              </span>
            </p>
          )}
          {editando === 'novo' && !contaExistente && (
            <Campo rotulo="Senha provisória" dica="Mínimo de 8 caracteres. A pessoa cria a própria senha no primeiro acesso.">
              <Entrada type="password" required minLength={8} autoComplete="new-password" value={form.senha} onChange={(e) => setForm({ ...form, senha: e.target.value })} />
            </Campo>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Perfil">
              <Selecao value={form.perfil} onChange={(e) => setForm({ ...form, perfil: e.target.value as Perfil, setorId: '', salaId: '' })}>
                {perfisPermitidos.map((p) => <option key={p} value={p}>{NOMES_PERFIL[p]}</option>)}
              </Selecao>
            </Campo>
            <Campo rotulo="Cargo (opcional)">
              <Entrada value={form.cargo} onChange={(e) => setForm({ ...form, cargo: e.target.value })} />
            </Campo>
          </div>
          {msp && !equipeTi && (
            <Campo rotulo="Cliente">
              <Selecao required value={form.clienteId} onChange={(e) => setForm({ ...form, clienteId: e.target.value, setorId: '', salaId: '' })}>
                <option value="">Selecione…</option>
                {arvore.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </Selecao>
            </Campo>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Setor">
              <Selecao value={form.setorId} onChange={(e) => setForm({ ...form, setorId: e.target.value, salaId: '' })}>
                <option value="">Nenhum</option>
                {setoresDisponiveis.map((s) => <option key={s.id} value={s.id}>{s.rotulo}</option>)}
              </Selecao>
            </Campo>
            <Campo rotulo="Sala">
              <Selecao value={form.salaId} onChange={(e) => setForm({ ...form, salaId: e.target.value })} disabled={!form.setorId}>
                <option value="">Nenhuma</option>
                {salasDisponiveis.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
              </Selecao>
            </Campo>
          </div>
          {eu?.perfil === 'ADMIN' && editando && editando !== 'novo' && (
            <Campo
              rotulo="Usuário de rede (AD)"
              dica={
                form.usuarioRede
                  ? 'A pessoa passa a entrar com o usuário e a senha do computador. A senha local deixa de valer.'
                  : 'Preencha para a pessoa entrar com o login do computador (ex.: joao.silva). Vazio = senha do sistema.'
              }
            >
              <Entrada value={form.usuarioRede} placeholder="joao.silva" onChange={(e) => setForm({ ...form, usuarioRede: e.target.value })} />
            </Campo>
          )}
          {editando && editando !== 'novo' && editando.id !== eu?.id && (
            <button type="button" onClick={() => definirSenha(editando)} className="inline-flex items-center gap-1.5 text-sm text-primaria hover:underline">
              <KeyRound size={15} /> Definir senha provisória
            </button>
          )}
          <Alerta>{erro}</Alerta>
          <div className="flex justify-between gap-2">
            {editando && editando !== 'novo' && editando.id !== eu?.id ? (
              <Botao type="button" variante={editando.ativo ? 'perigo' : 'secundario'} onClick={() => alternarAtivo(editando)}>
                {editando.ativo ? 'Desativar' : 'Reativar'}
              </Botao>
            ) : <span />}
            <div className="flex gap-2">
              <Botao type="button" variante="secundario" onClick={() => setEditando(null)}>Cancelar</Botao>
              <Botao type="submit">Salvar</Botao>
            </div>
          </div>
        </form>
      </Modal>
    </>
  );
}

interface Convite {
  id: string;
  codigo: string;
  perfil: Perfil;
  clienteId: string | null;
  dominio: string | null;
  expiraEm: string | null;
  usos: number;
  criadoEm: string;
}

const PERFIS_CONVITE: Perfil[] = ['COLABORADOR', 'GESTOR', 'TECNICO', 'GESTOR_TI'];

/** Links de convite: quem abre cria (ou usa) a conta e já entra no espaço. */
function LinksDeConvite({ msp, clientes }: { msp: boolean; clientes: ClienteArvore[] }) {
  const [lista, setLista] = useState<Convite[]>([]);
  const [novo, setNovo] = useState(false);
  const [f, setF] = useState({ perfil: 'COLABORADOR' as Perfil, clienteId: '', dominio: '', dias: '30' });
  const [erro, setErro] = useState('');
  const [copiado, setCopiado] = useState('');
  const carregar = useCallback(() => api<Convite[]>('/convites').then(setLista).catch(() => {}), []);
  useEffect(() => {
    carregar();
  }, [carregar]);

  const link = (c: Convite) => `${window.location.origin}/convite/${c.codigo}`;
  const precisaCliente = msp && !EQUIPE_TI.includes(f.perfil);

  async function criar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    try {
      await api('/convites', {
        metodo: 'POST',
        corpo: { perfil: f.perfil, ...(precisaCliente && { clienteId: f.clienteId }), dominio: f.dominio.trim() || null, dias: f.dias ? Number(f.dias) : null },
      });
      setNovo(false);
      carregar();
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  async function copiar(c: Convite) {
    await navigator.clipboard?.writeText(link(c)).catch(() => {});
    setCopiado(c.id);
    setTimeout(() => setCopiado(''), 2000);
  }

  async function desativar(c: Convite) {
    if (!confirm('Desativar este link? Quem ainda não entrou por ele não vai conseguir mais.')) return;
    await api(`/convites/${c.id}`, { metodo: 'DELETE' }).catch(() => {});
    carregar();
  }

  return (
    <Cartao className="mb-4">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-5 py-4">
        <Link2 size={18} className="text-primaria" />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-slate-900">Links de convite</p>
          <p className="text-sm text-slate-600">Mande no grupo da equipe: quem abrir cria a conta (ou usa a que já tem) e entra aqui.</p>
        </div>
        {!novo && <Botao variante="secundario" onClick={() => setNovo(true)}><Plus size={16} /> Novo link</Botao>}
      </div>
      {novo && (
        <form onSubmit={criar} className="grid gap-3 border-b border-slate-100 bg-slate-50 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <Campo rotulo="Entra como">
            <Selecao value={f.perfil} onChange={(e) => setF({ ...f, perfil: e.target.value as Perfil })}>
              {PERFIS_CONVITE.map((p) => <option key={p} value={p}>{NOMES_PERFIL[p]}</option>)}
            </Selecao>
          </Campo>
          {precisaCliente && (
            <Campo rotulo="Cliente">
              <Selecao required value={f.clienteId} onChange={(e) => setF({ ...f, clienteId: e.target.value })}>
                <option value="">Escolha…</option>
                {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </Selecao>
            </Campo>
          )}
          <Campo rotulo="Só e-mails do domínio (opcional)">
            <Entrada placeholder="empresa.com.br" value={f.dominio} onChange={(e) => setF({ ...f, dominio: e.target.value })} />
          </Campo>
          <Campo rotulo="Validade">
            <Selecao value={f.dias} onChange={(e) => setF({ ...f, dias: e.target.value })}>
              <option value="7">7 dias</option>
              <option value="30">30 dias</option>
              <option value="90">90 dias</option>
              <option value="">Sem validade</option>
            </Selecao>
          </Campo>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
            <Botao type="submit">Criar link</Botao>
            <Botao type="button" variante="secundario" onClick={() => setNovo(false)}>Cancelar</Botao>
            <div className="flex-1"><Alerta>{erro}</Alerta></div>
          </div>
        </form>
      )}
      {lista.length === 0 ? (
        !novo && <p className="px-5 py-4 text-sm text-slate-600">Nenhum link ativo.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {lista.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block font-mono text-xs text-slate-700">{link(c)}</span>
                <span className="block text-xs text-slate-600">
                  {NOMES_PERFIL[c.perfil]}
                  {c.clienteId && ` · ${clientes.find((x) => x.id === c.clienteId)?.nome ?? 'cliente'}`}
                  {c.dominio && ` · só @${c.dominio}`}
                  {` · ${c.expiraEm ? `vale até ${dataBr(c.expiraEm)}` : 'sem validade'}`}
                  {` · ${c.usos} entrada(s)`}
                </span>
              </span>
              <Botao variante="secundario" onClick={() => copiar(c)}><Copy size={15} /> {copiado === c.id ? 'Copiado!' : 'Copiar'}</Botao>
              <button onClick={() => desativar(c)} className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-700" aria-label="Desativar link" title="Desativar">
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Cartao>
  );
}
