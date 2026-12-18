import { FormEvent, ReactNode, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { Alerta, Botao, Cabecalho, Campo, Cartao, Entrada, Selecao } from '../componentes/ui';
import { useSessao } from '../sessao';
import { Ativo, ClienteArvore, codigoAtivo, STATUS_ATIVO, StatusAtivo, Usuario } from '../tipos';

const VAZIO = {
  tipo: '',
  marca: '',
  modelo: '',
  patrimonio: '',
  numeroSerie: '',
  hostname: '',
  especificacoes: '',
  observacoes: '',
  status: 'EM_USO' as StatusAtivo,
  clienteId: '',
  responsavelId: '',
  setorId: '',
  salaId: '',
  fornecedor: '',
  notaFiscal: '',
  dataAquisicao: '',
  valorAquisicao: '',
  garantiaAte: '',
};

const textoArea =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-primaria focus:ring-2 focus:ring-primaria/20';

export default function AtivoForm() {
  const { id } = useParams();
  const novo = !id;
  const navegar = useNavigate();
  const { config } = useSessao();
  const msp = config?.modo === 'MSP';

  const [form, setForm] = useState(VAZIO);
  const [original, setOriginal] = useState<Ativo | null>(null);
  const [tipos, setTipos] = useState<string[]>([]);
  const [arvore, setArvore] = useState<ClienteArvore[]>([]);
  const [pessoas, setPessoas] = useState<Usuario[]>([]);
  const [gerarTermo, setGerarTermo] = useState(true);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    api<string[]>('/ativos/tipos').then(setTipos);
    api<ClienteArvore[]>('/organizacao/arvore').then((a) => {
      setArvore(a);
      if (novo && a[0]) setForm((f) => ({ ...f, clienteId: a[0].id }));
    });
    api<Usuario[]>('/usuarios?ativo=true').then(setPessoas);
    if (id) {
      api<Ativo>(`/ativos/${id}`).then((a) => {
        setOriginal(a);
        setForm({
          tipo: a.tipo,
          marca: a.marca ?? '',
          modelo: a.modelo ?? '',
          patrimonio: a.patrimonio ?? '',
          numeroSerie: a.numeroSerie ?? '',
          hostname: a.hostname ?? '',
          especificacoes: a.especificacoes ?? '',
          observacoes: a.observacoes ?? '',
          status: a.status,
          clienteId: a.clienteId,
          responsavelId: a.responsavelId ?? '',
          setorId: a.setorId ?? '',
          salaId: a.salaId ?? '',
          fornecedor: a.fornecedor ?? '',
          notaFiscal: a.notaFiscal ?? '',
          dataAquisicao: a.dataAquisicao ?? '',
          valorAquisicao: a.valorAquisicao ? a.valorAquisicao.replace('.', ',') : '',
          garantiaAte: a.garantiaAte ?? '',
        });
      });
    }
  }, [id, novo]);

  const cliente = arvore.find((c) => c.id === form.clienteId);
  const setores = useMemo(
    () => (cliente?.unidades ?? []).flatMap((u) => u.setores.map((s) => ({ ...s, rotulo: `${u.nome} · ${s.nome}` }))),
    [cliente],
  );
  const salas = setores.find((s) => s.id === form.setorId)?.salas ?? [];
  // Pessoas que podem receber o equipamento: do mesmo cliente ou da equipe de TI
  const elegiveis = pessoas.filter((p) => !p.clienteId || p.clienteId === form.clienteId);
  const trocouResponsavel = !!form.responsavelId && form.responsavelId !== (original?.responsavelId ?? '');

  const mudar = (campo: keyof typeof VAZIO, valor: string) => setForm((f) => ({ ...f, [campo]: valor }));

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setSalvando(true);
    // vazio vira null (limpa o campo); valor decimal com vírgula vira ponto
    const nulo = (v: string) => v.trim() || null;
    const corpo = {
      tipo: form.tipo.trim(),
      marca: nulo(form.marca),
      modelo: nulo(form.modelo),
      patrimonio: nulo(form.patrimonio),
      numeroSerie: nulo(form.numeroSerie),
      hostname: nulo(form.hostname),
      especificacoes: nulo(form.especificacoes),
      observacoes: nulo(form.observacoes),
      status: form.status,
      clienteId: msp ? form.clienteId || undefined : undefined,
      responsavelId: form.responsavelId || null,
      setorId: form.setorId || null,
      salaId: form.salaId || null,
      fornecedor: nulo(form.fornecedor),
      notaFiscal: nulo(form.notaFiscal),
      dataAquisicao: form.dataAquisicao || null,
      // "4.599,90" e "4599,90" → "4599.90"; "4599.90" fica como está
      valorAquisicao: form.valorAquisicao
        ? form.valorAquisicao.includes(',')
          ? form.valorAquisicao.replace(/\./g, '').replace(',', '.')
          : form.valorAquisicao
        : null,
      garantiaAte: form.garantiaAte || null,
      gerarTermo: trocouResponsavel && gerarTermo,
    };
    try {
      const r = novo ? await api<Ativo>('/ativos', { metodo: 'POST', corpo }) : await api<Ativo>(`/ativos/${id}`, { metodo: 'PATCH', corpo });
      navegar(`/patrimonio/${r.id}`);
    } catch (e) {
      setErro((e as Error).message);
      setSalvando(false);
    }
  }

  return (
    <>
      <Cabecalho
        titulo={novo ? 'Novo equipamento' : `Editar ${original ? codigoAtivo(original.codigo) : ''}`}
        descricao={novo ? 'O código AT-xxxxx é gerado sozinho e vai na etiqueta QR (se usar).' : 'Mudanças de responsável, local e situação ficam registradas na vida útil do equipamento.'}
      />
      <form onSubmit={salvar} className="grid items-start gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Secao titulo="Identificação">
            <div className="grid gap-4 sm:grid-cols-3">
              <Campo rotulo="Tipo">
                <Entrada required list="tipos-ativo" value={form.tipo} onChange={(e) => mudar('tipo', e.target.value)} placeholder="Notebook" autoFocus={novo} />
                <datalist id="tipos-ativo">{tipos.map((t) => <option key={t} value={t} />)}</datalist>
              </Campo>
              <Campo rotulo="Marca"><Entrada value={form.marca} onChange={(e) => mudar('marca', e.target.value)} placeholder="Dell" /></Campo>
              <Campo rotulo="Modelo"><Entrada value={form.modelo} onChange={(e) => mudar('modelo', e.target.value)} placeholder="Latitude 5440" /></Campo>
              <Campo rotulo="Nº de patrimônio" dica="O número da plaqueta, se houver"><Entrada value={form.patrimonio} onChange={(e) => mudar('patrimonio', e.target.value)} /></Campo>
              <Campo rotulo="Nº de série"><Entrada value={form.numeroSerie} onChange={(e) => mudar('numeroSerie', e.target.value)} /></Campo>
              <Campo rotulo="Hostname"><Entrada value={form.hostname} onChange={(e) => mudar('hostname', e.target.value)} placeholder="PGM-RH-01" /></Campo>
            </div>
            <Campo rotulo="Especificações (opcional)">
              <textarea rows={2} className={textoArea} value={form.especificacoes} onChange={(e) => mudar('especificacoes', e.target.value)} placeholder="i5-1345U · 16 GB · SSD 512 GB · Windows 11 Pro" />
            </Campo>
          </Secao>

          <Secao titulo="Compra e garantia">
            <div className="grid gap-4 sm:grid-cols-3">
              <Campo rotulo="Data de aquisição"><Entrada type="date" value={form.dataAquisicao} onChange={(e) => mudar('dataAquisicao', e.target.value)} /></Campo>
              <Campo rotulo="Valor (R$)"><Entrada inputMode="decimal" value={form.valorAquisicao} onChange={(e) => mudar('valorAquisicao', e.target.value)} placeholder="4599,90" /></Campo>
              <Campo rotulo="Garantia até"><Entrada type="date" value={form.garantiaAte} onChange={(e) => mudar('garantiaAte', e.target.value)} /></Campo>
              <Campo rotulo="Fornecedor"><Entrada value={form.fornecedor} onChange={(e) => mudar('fornecedor', e.target.value)} /></Campo>
              <Campo rotulo="Nota fiscal"><Entrada value={form.notaFiscal} onChange={(e) => mudar('notaFiscal', e.target.value)} /></Campo>
            </div>
            <Campo rotulo="Observações (opcional)">
              <textarea rows={2} className={textoArea} value={form.observacoes} onChange={(e) => mudar('observacoes', e.target.value)} />
            </Campo>
          </Secao>
        </div>

        <aside className="space-y-4">
          <Secao titulo="Com quem e onde está">
            {msp && (
              <Campo rotulo="Cliente">
                <Selecao required value={form.clienteId} onChange={(e) => setForm({ ...form, clienteId: e.target.value, setorId: '', salaId: '', responsavelId: '' })}>
                  {arvore.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </Selecao>
              </Campo>
            )}
            <Campo rotulo="Situação">
              <Selecao value={form.status} onChange={(e) => mudar('status', e.target.value)}>
                {Object.entries(STATUS_ATIVO).map(([v, s]) => <option key={v} value={v}>{s.nome}</option>)}
              </Selecao>
            </Campo>
            <Campo rotulo="Responsável">
              <Selecao value={form.responsavelId} onChange={(e) => mudar('responsavelId', e.target.value)}>
                <option value="">Ninguém</option>
                {elegiveis.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </Selecao>
            </Campo>
            {trocouResponsavel && (
              <label className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                <input type="checkbox" className="mt-0.5" checked={gerarTermo} onChange={(e) => setGerarTermo(e.target.checked)} />
                <span>Gerar termo de responsabilidade<span className="block text-xs text-slate-500">A pessoa recebe um aviso para ler e aceitar no sistema.</span></span>
              </label>
            )}
            <Campo rotulo="Setor">
              <Selecao value={form.setorId} onChange={(e) => setForm({ ...form, setorId: e.target.value, salaId: '' })}>
                <option value="">—</option>
                {setores.map((s) => <option key={s.id} value={s.id}>{s.rotulo}</option>)}
              </Selecao>
            </Campo>
            <Campo rotulo="Sala">
              <Selecao value={form.salaId} onChange={(e) => mudar('salaId', e.target.value)} disabled={!form.setorId}>
                <option value="">—</option>
                {salas.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
              </Selecao>
            </Campo>
          </Secao>
          <Alerta>{erro}</Alerta>
          <div className="flex gap-2">
            <Botao type="button" variante="secundario" onClick={() => navegar(-1)}>Cancelar</Botao>
            <Botao type="submit" className="flex-1" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</Botao>
          </div>
        </aside>
      </form>
    </>
  );
}

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <Cartao>
      <h2 className="border-b border-slate-200 px-5 py-3 font-semibold text-slate-900">{titulo}</h2>
      <div className="space-y-4 p-5">{children}</div>
    </Cartao>
  );
}
