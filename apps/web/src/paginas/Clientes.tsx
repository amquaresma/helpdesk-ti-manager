import { Plus } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { Alerta, Botao, Cabecalho, Campo, Cartao, Entrada, Modal, Vazio } from '../componentes/ui';
import { Cliente } from '../tipos';

/** Só aparece no modo MSP. */
export default function Clientes() {
  const [lista, setLista] = useState<Cliente[]>([]);
  const [aberto, setAberto] = useState(false);
  const [form, setForm] = useState({ nome: '', documento: '' });
  const [erro, setErro] = useState('');

  const carregar = useCallback(() => api<Cliente[]>('/clientes').then(setLista), []);
  useEffect(() => {
    carregar();
  }, [carregar]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/clientes', { metodo: 'POST', corpo: { nome: form.nome, documento: form.documento || undefined } });
      setAberto(false);
      carregar();
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  async function alternar(c: Cliente) {
    await api(`/clientes/${c.id}`, { metodo: 'PATCH', corpo: { ativo: !c.ativo } });
    carregar();
  }

  return (
    <>
      <Cabecalho
        titulo="Clientes"
        descricao="Empresas atendidas pela sua equipe"
        acoes={
          <Botao onClick={() => { setForm({ nome: '', documento: '' }); setErro(''); setAberto(true); }}>
            <Plus size={16} /> Novo cliente
          </Botao>
        }
      />
      <Cartao>
        {lista.length === 0 ? (
          <Vazio>Nenhum cliente cadastrado.</Vazio>
        ) : (
          <ul className="divide-y divide-slate-100">
            {lista.map((c) => (
              <li key={c.id} className={`flex items-center justify-between px-5 py-4 ${c.ativo ? '' : 'opacity-50'}`}>
                <div>
                  <p className="font-medium text-slate-900">{c.nome}</p>
                  <p className="text-xs text-slate-500">
                    {c.documento ? `${c.documento} · ` : ''}{c.totalUsuarios} usuário(s)
                  </p>
                </div>
                <Botao variante={c.ativo ? 'perigo' : 'secundario'} onClick={() => alternar(c)}>
                  {c.ativo ? 'Desativar' : 'Reativar'}
                </Botao>
              </li>
            ))}
          </ul>
        )}
      </Cartao>

      <Modal titulo="Novo cliente" aberto={aberto} aoFechar={() => setAberto(false)}>
        <form className="space-y-4" onSubmit={salvar}>
          <Campo rotulo="Nome">
            <Entrada required minLength={2} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} autoFocus />
          </Campo>
          <Campo rotulo="CNPJ (opcional)">
            <Entrada value={form.documento} onChange={(e) => setForm({ ...form, documento: e.target.value })} />
          </Campo>
          <Alerta>{erro}</Alerta>
          <div className="flex justify-end gap-2">
            <Botao type="button" variante="secundario" onClick={() => setAberto(false)}>Cancelar</Botao>
            <Botao type="submit">Salvar</Botao>
          </div>
        </form>
      </Modal>
    </>
  );
}
