import { BookOpen, Eye, Lock, Plus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { relativo } from '../componentes/chamados';
import { Botao, Cabecalho, Cartao, Entrada, Vazio } from '../componentes/ui';
import { useSessao } from '../sessao';
import { ArtigoResumo, Categoria, EQUIPE_TI } from '../tipos';

export default function Armario() {
  const { usuario } = useSessao();
  const ti = !!usuario && EQUIPE_TI.includes(usuario.perfil);
  const [busca, setBusca] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [status, setStatus] = useState('');
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [artigos, setArtigos] = useState<ArtigoResumo[] | null>(null);

  useEffect(() => {
    api<Categoria[]>('/categorias').then(setCategorias);
  }, []);

  useEffect(() => {
    const p = new URLSearchParams();
    if (busca) p.set('busca', busca);
    if (categoriaId) p.set('categoriaId', categoriaId);
    if (status) p.set('status', status);
    const t = setTimeout(() => api<ArtigoResumo[]>(`/artigos?${p}`).then(setArtigos), 250);
    return () => clearTimeout(t);
  }, [busca, categoriaId, status]);

  return (
    <>
      <Cabecalho
        titulo="Armário digital"
        descricao={ti ? 'Procedimentos, tutoriais e soluções da equipe de TI' : 'Tutoriais para resolver problemas comuns'}
        acoes={ti && <Link to="/armario/novo"><Botao><Plus size={16} /> Novo procedimento</Botao></Link>}
      />

      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative min-w-64 flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Entrada placeholder="Buscar: impressora, VPN, senha…" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-9" />
        </div>
        {ti && (
          <div className="flex gap-1 rounded-lg border border-slate-200 bg-white p-1 text-sm">
            {[['', 'Ativos'], ['RASCUNHO', 'Rascunhos'], ['ARQUIVADO', 'Arquivados']].map(([v, r]) => (
              <button key={v} onClick={() => setStatus(v)} className={`rounded-md px-3 py-1 ${status === v ? 'bg-primaria text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
                {r}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mb-6 flex flex-wrap gap-2">
        {[{ id: '', nome: 'Todas' }, ...categorias].map((c) => (
          <button
            key={c.id}
            onClick={() => setCategoriaId(c.id)}
            className={`rounded-full border px-3 py-1 text-xs ${
              categoriaId === c.id ? 'border-primaria bg-primaria text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
            }`}
          >
            {c.nome}
          </button>
        ))}
      </div>

      {!artigos ? (
        <Vazio>Carregando…</Vazio>
      ) : artigos.length === 0 ? (
        <Cartao>
          <Vazio>
            {busca ? `Nada encontrado para "${busca}".` : 'Nenhum procedimento cadastrado ainda.'}
            {ti && !busca && <><br />Comece documentando o problema que mais se repete por aqui.</>}
          </Vazio>
        </Cartao>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {artigos.map((a) => (
            <Link key={a.id} to={`/armario/${a.id}`}>
              <Cartao className="flex h-full flex-col p-5 transition hover:border-primaria/40 hover:shadow-md">
                <div className="mb-2 flex items-center gap-2 text-xs">
                  <BookOpen size={14} className="text-primaria" />
                  <span className="text-slate-500">{a.categoria?.nome ?? 'Geral'}</span>
                  {a.visibilidade === 'EQUIPE_TI' && (
                    <span className="ml-auto inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-slate-600"><Lock size={11} /> Só TI</span>
                  )}
                  {a.status === 'RASCUNHO' && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">Rascunho</span>}
                </div>
                <h3 className="font-medium text-slate-900">{a.titulo}</h3>
                {a.resumo && <p className="mt-1 line-clamp-2 text-sm text-slate-500">{a.resumo}</p>}
                <p className="mt-auto flex items-center gap-3 pt-4 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1"><Eye size={12} /> {a.visualizacoes}</span>
                  <span>v{a.versao}</span>
                  <span>atualizado {relativo(a.atualizadoEm)}{a.atualizadoPor ? ` por ${a.atualizadoPor.nome.split(' ')[0]}` : ''}</span>
                </p>
              </Cartao>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
