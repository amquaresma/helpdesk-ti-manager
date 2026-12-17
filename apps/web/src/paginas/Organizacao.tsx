import { ChevronRight, DoorOpen, Layers, MapPin, Plus } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { Alerta, Botao, Cabecalho, Campo, Cartao, Entrada, Modal, Vazio } from '../componentes/ui';
import { useSessao } from '../sessao';
import { ClienteArvore } from '../tipos';

type Novo =
  | { tipo: 'unidade'; clienteId: string }
  | { tipo: 'setor'; unidadeId: string }
  | { tipo: 'sala'; setorId: string };

const TITULOS = { unidade: 'Nova unidade', setor: 'Novo setor', sala: 'Nova sala' };

export default function Organizacao() {
  const { config, usuario } = useSessao();
  const [arvore, setArvore] = useState<ClienteArvore[]>([]);
  const [novo, setNovo] = useState<Novo | null>(null);
  const [form, setForm] = useState({ nome: '', extra: '' });
  const [erro, setErro] = useState('');
  const podeEditar = usuario?.perfil === 'ADMIN' || usuario?.perfil === 'GESTOR_TI';
  const msp = config?.modo === 'MSP';

  const carregar = useCallback(() => api<ClienteArvore[]>('/organizacao/arvore').then(setArvore), []);
  useEffect(() => {
    carregar();
  }, [carregar]);

  function abrir(n: Novo) {
    setNovo(n);
    setForm({ nome: '', extra: '' });
    setErro('');
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!novo) return;
    try {
      if (novo.tipo === 'unidade') {
        await api('/organizacao/unidades', {
          metodo: 'POST',
          corpo: { clienteId: novo.clienteId, nome: form.nome, endereco: form.extra || undefined },
        });
      } else if (novo.tipo === 'setor') {
        await api('/organizacao/setores', { metodo: 'POST', corpo: { unidadeId: novo.unidadeId, nome: form.nome } });
      } else {
        await api('/organizacao/salas', {
          metodo: 'POST',
          corpo: { setorId: novo.setorId, nome: form.nome, andar: form.extra || undefined },
        });
      }
      setNovo(null);
      carregar();
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  const BotaoAdd = ({ n, rotulo }: { n: Novo; rotulo: string }) =>
    podeEditar ? (
      <button onClick={() => abrir(n)} className="inline-flex items-center gap-1 text-xs font-medium text-primaria hover:underline">
        <Plus size={14} /> {rotulo}
      </button>
    ) : null;

  return (
    <>
      <Cabecalho
        titulo="Organização"
        descricao={msp ? 'Estrutura física de cada cliente atendido' : 'Unidades, setores e salas da organização'}
      />

      {arvore.length === 0 && (
        <Cartao>
          <Vazio>{msp ? 'Cadastre um cliente primeiro, em Clientes.' : 'Nada por aqui ainda.'}</Vazio>
        </Cartao>
      )}

      <div className="space-y-6">
        {arvore.map((cliente) => (
          <Cartao key={cliente.id}>
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="font-semibold text-slate-900">{msp ? cliente.nome : 'Unidades'}</h2>
              <BotaoAdd n={{ tipo: 'unidade', clienteId: cliente.id }} rotulo="Unidade" />
            </div>
            {cliente.unidades.length === 0 && <Vazio>Nenhuma unidade cadastrada.</Vazio>}
            <div className="divide-y divide-slate-100">
              {cliente.unidades.map((u) => (
                <div key={u.id} className="px-5 py-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <MapPin size={16} className="text-slate-400" />
                      <span className="font-medium text-slate-900">{u.nome}</span>
                      {u.endereco && <span className="text-xs text-slate-500">{u.endereco}</span>}
                    </div>
                    <BotaoAdd n={{ tipo: 'setor', unidadeId: u.id }} rotulo="Setor" />
                  </div>
                  <div className="mt-3 space-y-2 pl-6">
                    {u.setores.map((s) => (
                      <div key={s.id} className="rounded-lg bg-slate-50 px-3 py-2">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-2 text-sm font-medium text-slate-700">
                            <Layers size={14} className="text-slate-400" /> {s.nome}
                          </span>
                          <BotaoAdd n={{ tipo: 'sala', setorId: s.id }} rotulo="Sala" />
                        </div>
                        {s.salas.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-2 pl-5">
                            {s.salas.map((sala) => (
                              <span key={sala.id} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600">
                                <DoorOpen size={12} /> {sala.nome}
                                {sala.andar && <span className="text-slate-400"><ChevronRight size={10} className="inline" />{sala.andar} andar</span>}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Cartao>
        ))}
      </div>

      <Modal titulo={novo ? TITULOS[novo.tipo] : ''} aberto={!!novo} aoFechar={() => setNovo(null)}>
        <form className="space-y-4" onSubmit={salvar}>
          <Campo rotulo="Nome">
            <Entrada required value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} autoFocus />
          </Campo>
          {novo?.tipo === 'unidade' && (
            <Campo rotulo="Endereço (opcional)">
              <Entrada value={form.extra} onChange={(e) => setForm({ ...form, extra: e.target.value })} />
            </Campo>
          )}
          {novo?.tipo === 'sala' && (
            <Campo rotulo="Andar (opcional)">
              <Entrada value={form.extra} onChange={(e) => setForm({ ...form, extra: e.target.value })} />
            </Campo>
          )}
          <Alerta>{erro}</Alerta>
          <div className="flex justify-end gap-2">
            <Botao type="button" variante="secundario" onClick={() => setNovo(null)}>Cancelar</Botao>
            <Botao type="submit">Salvar</Botao>
          </div>
        </form>
      </Modal>
    </>
  );
}
