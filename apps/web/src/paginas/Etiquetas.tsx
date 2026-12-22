import { Printer, Search } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { Botao, Cabecalho, Cartao, Entrada, Selecao } from '../componentes/ui';
import { useSessao } from '../sessao';
import { AtivoResumo, codigoAtivo, descricaoAtivo } from '../tipos';

/**
 * Página OPCIONAL: só para quem quiser colar etiquetas QR nos equipamentos.
 * O QR leva para /p/AT-00012
 * (dentro do espaço: /e/<espaço>/p/AT-00012; as etiquetas antigas, sem o /e/, também funcionam): a TI cai na ficha; o colaborador, em "abrir chamado".
 */
export default function Etiquetas() {
  const { config } = useSessao();
  // Modo multi: o código AT-00001 existe em cada ambiente, então a etiqueta leva o ambiente junto
  const [busca, setBusca] = useState('');
  const [tipo, setTipo] = useState('');
  const [tipos, setTipos] = useState<string[]>([]);
  const [lista, setLista] = useState<AtivoResumo[]>([]);
  const [marcados, setMarcados] = useState<Map<string, AtivoResumo>>(new Map());
  const [tamanho, setTamanho] = useState<'p' | 'm'>('m');
  const [qrs, setQrs] = useState<Record<string, string>>({});

  useEffect(() => {
    api<string[]>('/ativos/tipos').then(setTipos);
  }, []);

  useEffect(() => {
    const p = new URLSearchParams();
    if (busca) p.set('busca', busca);
    if (tipo) p.set('tipo', tipo);
    const t = setTimeout(() => api<{ itens: AtivoResumo[] }>(`/ativos?${p}`).then((r) => setLista(r.itens)), 200);
    return () => clearTimeout(t);
  }, [busca, tipo]);

  // Gera os QR dos marcados (no navegador, sem serviço externo)
  useEffect(() => {
    let vivo = true;
    Promise.all(
      [...marcados.values()].map(async (a) => [a.id, await QRCode.toDataURL(`${window.location.origin}/e/${config?.slug}/p/${codigoAtivo(a.codigo)}`, { margin: 1, width: 240, errorCorrectionLevel: 'M' })] as const),
    ).then((pares) => vivo && setQrs(Object.fromEntries(pares)));
    return () => {
      vivo = false;
    };
  }, [marcados]);

  const alternar = (a: AtivoResumo) =>
    setMarcados((m) => {
      const n = new Map(m);
      if (n.has(a.id)) n.delete(a.id);
      else n.set(a.id, a);
      return n;
    });
  const todosVisiveis = lista.length > 0 && lista.every((a) => marcados.has(a.id));
  const etiquetas = [...marcados.values()];

  return (
    <>
      <div className="print:hidden">
        <Cabecalho
          titulo="Etiquetas QR"
          descricao="Opcional. Escolha os equipamentos, imprima e cole. Quem escanear abre o equipamento ou um chamado para ele."
          acoes={<Botao disabled={etiquetas.length === 0} onClick={() => window.print()}><Printer size={16} /> Imprimir {etiquetas.length || ''} etiqueta(s)</Botao>}
        />
        <div className="grid items-start gap-6 lg:grid-cols-5">
          <Cartao className="lg:col-span-2">
            <div className="space-y-3 border-b border-slate-200 p-4">
              <div className="relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <Entrada placeholder="Buscar equipamento" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-9" />
              </div>
              <div className="flex gap-2">
                <Selecao value={tipo} onChange={(e) => setTipo(e.target.value)}>
                  <option value="">Todos os tipos</option>
                  {tipos.map((t) => <option key={t}>{t}</option>)}
                </Selecao>
                <Selecao value={tamanho} onChange={(e) => setTamanho(e.target.value as 'p' | 'm')} className="w-40">
                  <option value="m">Etiqueta média</option>
                  <option value="p">Etiqueta pequena</option>
                </Selecao>
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input
                  type="checkbox"
                  checked={todosVisiveis}
                  onChange={() =>
                    setMarcados((m) => {
                      const n = new Map(m);
                      lista.forEach((a) => (todosVisiveis ? n.delete(a.id) : n.set(a.id, a)));
                      return n;
                    })
                  }
                />
                Marcar todos da lista ({lista.length})
              </label>
            </div>
            <ul className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto">
              {lista.map((a) => (
                <li key={a.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                    <input type="checkbox" checked={marcados.has(a.id)} onChange={() => alternar(a)} />
                    <span className="text-sm">
                      <span className="font-mono text-xs text-slate-500">{codigoAtivo(a.codigo)}</span> {descricaoAtivo(a)}
                      {a.responsavel && <span className="block text-xs text-slate-500">{a.responsavel.nome}</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </Cartao>
          <div className="lg:col-span-3">
            <p className="mb-2 text-sm text-slate-500">Prévia da impressão</p>
            <Cartao className="p-4">
              {etiquetas.length === 0 ? <p className="py-10 text-center text-sm text-slate-500">Marque equipamentos à esquerda.</p> : <Folha etiquetas={etiquetas} qrs={qrs} tamanho={tamanho} org={config?.nomeOrganizacao} />}
            </Cartao>
          </div>
        </div>
      </div>
      {/* Só isto sai na impressão */}
      <div className="hidden print:block">
        <Folha etiquetas={etiquetas} qrs={qrs} tamanho={tamanho} org={config?.nomeOrganizacao} />
      </div>
    </>
  );
}

function Folha({ etiquetas, qrs, tamanho, org }: { etiquetas: AtivoResumo[]; qrs: Record<string, string>; tamanho: 'p' | 'm'; org?: string }) {
  const p = tamanho === 'p';
  return (
    <div className={`grid gap-2 ${p ? 'grid-cols-4' : 'grid-cols-3'}`}>
      {etiquetas.map((a) => (
        <div key={a.id} className={`flex break-inside-avoid items-center gap-2 rounded border border-slate-300 bg-white ${p ? 'p-1.5' : 'p-2.5'}`}>
          {qrs[a.id] ? <img src={qrs[a.id]} alt={`QR ${codigoAtivo(a.codigo)}`} className={p ? 'h-14 w-14' : 'h-20 w-20'} /> : <div className={p ? 'h-14 w-14' : 'h-20 w-20'} />}
          <div className="min-w-0 leading-tight">
            <p className={`truncate text-slate-500 ${p ? 'text-[8px]' : 'text-[10px]'}`}>{org}</p>
            <p className={`font-mono font-bold text-slate-900 ${p ? 'text-xs' : 'text-sm'}`}>{codigoAtivo(a.codigo)}</p>
            {a.patrimonio && <p className={`truncate text-slate-700 ${p ? 'text-[8px]' : 'text-[10px]'}`}>Patr. {a.patrimonio}</p>}
            <p className={`truncate text-slate-600 ${p ? 'text-[8px]' : 'text-[10px]'}`}>{descricaoAtivo(a)}</p>
            {!p && <p className="mt-0.5 text-[9px] text-slate-500">Problema? Escaneie e abra um chamado</p>}
          </div>
        </div>
      ))}
    </div>
  );
}
