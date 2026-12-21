import { Pencil, Plus, Search } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { Alerta, Botao, Cabecalho, Campo, Cartao, Entrada, Modal, SeloStatus, Selecao, Vazio } from '../componentes/ui';
import { useSessao } from '../sessao';
import { ClienteArvore, EQUIPE_TI, NOMES_PERFIL, Perfil, Usuario } from '../tipos';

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
        await api('/usuarios', { metodo: 'POST', corpo: { ...corpo, senha: form.senha } });
      } else if (editando) {
        await api(`/usuarios/${editando.id}`, { metodo: 'PATCH', corpo });
      }
      setEditando(null);
      carregar();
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
          {editando === 'novo' && (
            <Campo rotulo="Senha inicial" dica="Mínimo de 8 caracteres. A pessoa pode trocar depois.">
              <Entrada type="password" required minLength={8} value={form.senha} onChange={(e) => setForm({ ...form, senha: e.target.value })} />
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
