import { CheckCircle2, Download, FileSpreadsheet, XCircle } from 'lucide-react';
import Papa from 'papaparse';
import { readSheet } from 'read-excel-file/browser';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { Alerta, Botao, Cabecalho, Cartao, Selecao } from '../componentes/ui';
import { useSessao } from '../sessao';
import { ClienteArvore, dataBr, reais, STATUS_ATIVO, StatusAtivo } from '../tipos';

interface Resultado {
  total: number;
  validas: number;
  comErro: number;
  importados: number;
  colunasReconhecidas: Record<string, string>;
  colunasIgnoradas: string[];
  erros: { linha: number; mensagens: string[] }[];
  previa: Record<string, string | null>[];
}

const MODELO = [
  ['Patrimônio', 'Tipo', 'Marca', 'Modelo', 'Nº Série', 'Hostname', 'Situação', 'Responsável', 'Unidade', 'Setor', 'Sala', 'Garantia', 'Data aquisição', 'Valor', 'Fornecedor', 'Nota fiscal', 'Observações'],
  ['PAT-0001', 'Notebook', 'Dell', 'Latitude 5440', 'ABC123', 'PGM-RH-01', 'em uso', 'joao@empresa.com.br', 'Sede', 'RH', 'Sala 3', '31/12/2027', '15/01/2025', '4.599,90', 'Dell Brasil', '12345', ''],
  ['', 'Monitor', 'LG', '24MK430', 'XYZ789', '', 'disponível', '', '', '', '', '', '', '', '', '', 'Guardado no armário da TI'],
];

/** Planilha → lista de objetos { cabeçalho: valor } */
async function lerArquivo(arquivo: File): Promise<Record<string, unknown>[]> {
  const nome = arquivo.name.toLowerCase();
  let linhas: unknown[][];
  if (nome.endsWith('.xlsx')) {
    linhas = (await readSheet(arquivo)) as unknown[][];
  } else if (nome.endsWith('.csv') || nome.endsWith('.txt')) {
    const texto = await arquivo.text();
    linhas = Papa.parse<string[]>(texto, { skipEmptyLines: false, delimiter: '' }).data; // detecta ; ou ,
  } else {
    throw new Error('Use um arquivo .xlsx (Excel) ou .csv');
  }
  const [cabecalho, ...resto] = linhas;
  if (!cabecalho?.length) throw new Error('A planilha está vazia');
  const nomes = cabecalho.map((c) => String(c ?? '').trim());
  return resto.map((l) =>
    Object.fromEntries(
      nomes.map((n, i) => {
        const v = l[i];
        // datas do Excel chegam como Date: manda como 2027-12-31
        return [n, v instanceof Date ? v.toISOString().slice(0, 10) : v ?? ''];
      }),
    ),
  );
}

export default function Importar() {
  const { config } = useSessao();
  const msp = config?.modo === 'MSP';
  const [clientes, setClientes] = useState<ClienteArvore[]>([]);
  const [clienteId, setClienteId] = useState('');
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [linhas, setLinhas] = useState<Record<string, unknown>[]>([]);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (msp) api<ClienteArvore[]>('/organizacao/arvore').then(setClientes);
  }, [msp]);

  async function escolher(f: File | undefined) {
    if (!f) return;
    setErro('');
    setResultado(null);
    setArquivo(f);
    setOcupado(true);
    try {
      const dados = await lerArquivo(f);
      setLinhas(dados);
      setResultado(await api<Resultado>('/ativos/importar', { metodo: 'POST', corpo: { linhas: dados, simular: true, clienteId: clienteId || undefined } }));
    } catch (e) {
      setErro((e as Error).message);
    }
    setOcupado(false);
  }

  async function importar() {
    setOcupado(true);
    setErro('');
    try {
      setResultado(await api<Resultado>('/ativos/importar', { metodo: 'POST', corpo: { linhas, simular: false, clienteId: clienteId || undefined } }));
    } catch (e) {
      setErro((e as Error).message);
    }
    setOcupado(false);
  }

  function baixarModelo() {
    const csv = '\uFEFF' + Papa.unparse(MODELO, { delimiter: ';' }); // BOM + ; para o Excel abrir certo
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'modelo-patrimonio.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <Cabecalho titulo="Importar planilha de patrimônio" descricao="Traga o que hoje está no Excel. Nada é gravado antes da sua confirmação." />

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Cartao className="p-6">
            {msp && (
              <div className="mb-4 max-w-sm">
                <span className="mb-1 block text-sm font-medium text-slate-700">Cliente dos equipamentos</span>
                <Selecao value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
                  <option value="">Selecione…</option>
                  {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </Selecao>
              </div>
            )}
            <label className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 p-10 text-center hover:border-primaria hover:bg-primaria/5 ${msp && !clienteId ? 'pointer-events-none opacity-50' : ''}`}>
              <FileSpreadsheet size={36} className="text-slate-500" />
              <span className="mt-3 font-medium text-slate-800">{arquivo ? arquivo.name : 'Escolha a planilha (.xlsx ou .csv)'}</span>
              <span className="mt-1 text-sm text-slate-500">A primeira linha precisa ter os nomes das colunas</span>
              <input type="file" accept=".xlsx,.csv,.txt" className="hidden" onChange={(e) => { escolher(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            {ocupado && <p className="mt-4 text-sm text-slate-500">Lendo e conferindo…</p>}
            {erro && <div className="mt-4"><Alerta>{erro}</Alerta></div>}
          </Cartao>

          {resultado && (
            <Cartao>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
                {resultado.importados > 0 ? (
                  <p className="flex items-center gap-2 font-medium text-emerald-700"><CheckCircle2 size={18} /> {resultado.importados} equipamento(s) importado(s).</p>
                ) : (
                  <p className="text-sm text-slate-700">
                    <strong className="text-emerald-700">{resultado.validas} pronta(s)</strong> para importar
                    {resultado.comErro > 0 && <> · <strong className="text-red-600">{resultado.comErro} com erro</strong></>}
                  </p>
                )}
                {resultado.importados > 0 ? (
                  <Link to="/patrimonio"><Botao>Ver patrimônio</Botao></Link>
                ) : (
                  <Botao disabled={ocupado || resultado.comErro > 0 || resultado.validas === 0} onClick={importar}>
                    Importar {resultado.validas} equipamento(s)
                  </Botao>
                )}
              </div>

              {resultado.comErro > 0 && (
                <div className="border-b border-slate-200 p-5">
                  <p className="mb-2 text-sm text-slate-600">Corrija estas linhas na planilha e escolha o arquivo de novo:</p>
                  <ul className="space-y-1.5">
                    {resultado.erros.map((e) => (
                      <li key={e.linha} className="flex gap-2 text-sm">
                        <XCircle size={16} className="mt-0.5 shrink-0 text-red-500" />
                        <span><strong>Linha {e.linha}:</strong> {e.mensagens.join('; ')}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {resultado.previa.length > 0 && resultado.importados === 0 && (
                <div className="overflow-x-auto">
                  <p className="px-5 pt-4 text-xs uppercase tracking-wide text-slate-500">Prévia (até 20 linhas)</p>
                  <table className="mt-2 w-full text-sm">
                    <thead className="bg-slate-50 text-left text-xs text-slate-500">
                      <tr>{['Linha', 'Tipo', 'Marca/modelo', 'Patrimônio', 'Situação', 'Garantia', 'Valor'].map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}</tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {resultado.previa.map((p) => (
                        <tr key={String(p.linha)}>
                          <td className="px-4 py-2 text-slate-500">{p.linha}</td>
                          <td className="px-4 py-2">{p.tipo}</td>
                          <td className="px-4 py-2">{[p.marca, p.modelo].filter(Boolean).join(' ')}</td>
                          <td className="whitespace-nowrap px-4 py-2">{p.patrimonio}</td>
                          <td className="whitespace-nowrap px-4 py-2">{STATUS_ATIVO[p.status as StatusAtivo]?.nome ?? p.status}</td>
                          <td className="whitespace-nowrap px-4 py-2">{p.garantiaAte ? dataBr(p.garantiaAte) : ''}</td>
                          <td className="whitespace-nowrap px-4 py-2">{p.valorAquisicao ? reais(p.valorAquisicao) : ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Cartao>
          )}
        </div>

        <aside className="space-y-4">
          <Cartao className="p-5 text-sm">
            <p className="font-medium text-slate-900">Como montar a planilha</p>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-600">
              <li>Só a coluna <strong>Tipo</strong> é obrigatória.</li>
              <li><strong>Responsável</strong>: e-mail, usuário de rede ou nome completo de quem já está cadastrado.</li>
              <li><strong>Setor</strong> e <strong>Sala</strong> precisam existir em Organização.</li>
              <li><strong>Situação</strong>: em uso, disponível, manutenção, emprestado ou descartado.</li>
              <li>Datas como 31/12/2027 e valores como 4.599,90.</li>
              <li>Colunas com outros nomes são ignoradas (e avisadas).</li>
            </ul>
            <Botao variante="secundario" className="mt-4 w-full" onClick={baixarModelo}><Download size={15} /> Baixar planilha modelo</Botao>
          </Cartao>
          {resultado && (
            <Cartao className="p-5 text-xs text-slate-600">
              <p className="mb-1 font-medium text-slate-800">Colunas reconhecidas</p>
              <p>{Object.keys(resultado.colunasReconhecidas).join(', ')}</p>
              {resultado.colunasIgnoradas.length > 0 && (
                <>
                  <p className="mb-1 mt-3 font-medium text-amber-700">Ignoradas</p>
                  <p>{resultado.colunasIgnoradas.join(', ')}</p>
                </>
              )}
            </Cartao>
          )}
        </aside>
      </div>
    </>
  );
}
