import { Plus } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { Alerta, Botao, Cabecalho, Cartao, Entrada } from '../componentes/ui';
import { Categoria, Criticidade, CRITICIDADES, Sla } from '../tipos';

const ORDEM: Criticidade[] = ['CRITICA', 'ALTA', 'MEDIA', 'BAIXA'];

/** Minutos ↔ horas na tela (o banco guarda minutos). */
const emHoras = (min: number) => String(Math.round((min / 60) * 100) / 100).replace('.', ',');
const emMinutos = (horas: string) => Math.round(parseFloat(horas.replace(',', '.')) * 60);

export default function Configuracoes() {
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [nova, setNova] = useState('');
  const [erroCat, setErroCat] = useState('');
  const [sla, setSla] = useState<Record<Criticidade, { resposta: string; solucao: string }> | null>(null);
  const [msgSla, setMsgSla] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  const carregarCategorias = useCallback(() => api<Categoria[]>('/categorias?todas=true').then(setCategorias), []);

  useEffect(() => {
    carregarCategorias();
    api<Sla>('/sla').then((s) =>
      setSla(
        Object.fromEntries(ORDEM.map((c) => [c, { resposta: emHoras(s[c].respostaMin), solucao: emHoras(s[c].solucaoMin) }])) as never,
      ),
    );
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
      setMsgSla({ tipo: 'ok', texto: 'Prazos salvos. Valem para chamados abertos daqui pra frente.' });
    } catch (e) {
      setMsgSla({ tipo: 'erro', texto: (e as Error).message });
    }
  }

  return (
    <>
      <Cabecalho titulo="Configurações" descricao="Categorias de atendimento e prazos de SLA" />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Cartao>
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="font-semibold text-slate-900">Prazos de SLA</h2>
            <p className="text-xs text-slate-500">Tempo máximo, em horas, contado a partir da abertura do chamado</p>
          </div>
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
                          <Entrada
                            inputMode="decimal"
                            required
                            value={sla[c][campo]}
                            onChange={(e) => setSla({ ...sla, [c]: { ...sla[c], [campo]: e.target.value } })}
                            className="w-24"
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {msgSla && (
                <p className={`mt-3 text-sm ${msgSla.tipo === 'ok' ? 'text-emerald-700' : 'text-red-600'}`}>{msgSla.texto}</p>
              )}
              <Botao type="submit" className="mt-4">Salvar prazos</Botao>
            </form>
          )}
        </Cartao>

        <Cartao>
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="font-semibold text-slate-900">Categorias</h2>
            <p className="text-xs text-slate-500">Usadas nos chamados e no armário digital</p>
          </div>
          <form onSubmit={criarCategoria} className="flex gap-2 border-b border-slate-100 p-4">
            <Entrada placeholder="Nova categoria" required minLength={2} value={nova} onChange={(e) => setNova(e.target.value)} />
            <Botao type="submit"><Plus size={16} /></Botao>
          </form>
          {erroCat && <div className="px-4 pt-3"><Alerta>{erroCat}</Alerta></div>}
          <ul className="divide-y divide-slate-100">
            {categorias.map((c) => (
              <li key={c.id} className={`flex items-center justify-between px-5 py-2.5 ${c.ativo ? '' : 'opacity-50'}`}>
                <div>
                  <p className="text-sm text-slate-800">{c.nome}</p>
                  {c.descricao && <p className="text-xs text-slate-500">{c.descricao}</p>}
                </div>
                <button
                  onClick={() => api(`/categorias/${c.id}`, { metodo: 'PATCH', corpo: { ativo: !c.ativo } }).then(carregarCategorias)}
                  className="text-xs text-slate-500 hover:text-primaria"
                >
                  {c.ativo ? 'Desativar' : 'Reativar'}
                </button>
              </li>
            ))}
          </ul>
        </Cartao>
      </div>
    </>
  );
}
