import { ArrowLeft, History, Lock, Pencil } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { ListaAnexos } from '../componentes/anexos';
import { dataHora } from '../componentes/chamados';
import Markdown from '../componentes/Markdown';
import { Alerta, Botao, Cartao, Modal } from '../componentes/ui';
import { useSessao } from '../sessao';
import { Artigo as TArtigo, EQUIPE_TI } from '../tipos';

export default function Artigo() {
  const { id } = useParams();
  const { usuario } = useSessao();
  const ti = !!usuario && EQUIPE_TI.includes(usuario.perfil);
  const [a, setA] = useState<TArtigo | null>(null);
  const [erro, setErro] = useState('');
  const [versao, setVersao] = useState<{ versao: number; titulo: string; conteudo: string } | null>(null);

  useEffect(() => {
    api<TArtigo>(`/artigos/${id}`).then(setA).catch((e) => setErro(e.message));
  }, [id]);

  if (erro) return <Alerta>{erro}</Alerta>;
  if (!a) return <p className="text-sm text-slate-500">Carregando…</p>;

  return (
    <>
      <Link to="/armario" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-700">
        <ArrowLeft size={15} /> Armário digital
      </Link>

      <div className="grid gap-6 lg:grid-cols-4">
        <article className="lg:col-span-3">
          <Cartao className="p-6 lg:p-8">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{a.categoria?.nome ?? 'Geral'}</span>
              {a.visibilidade === 'EQUIPE_TI' && <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5"><Lock size={11} /> Só equipe de TI</span>}
              {a.status !== 'PUBLICADO' && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">{a.status === 'RASCUNHO' ? 'Rascunho' : 'Arquivado'}</span>}
            </div>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <h1 className="text-2xl font-semibold text-slate-900">{a.titulo}</h1>
              {ti && <Link to={`/armario/${a.id}/editar`}><Botao variante="secundario"><Pencil size={15} /> Editar</Botao></Link>}
            </div>
            {a.resumo && <p className="mt-2 text-slate-500">{a.resumo}</p>}
            <hr className="my-6 border-slate-200" />
            <Markdown texto={a.conteudo} />
            {a.anexos.length > 0 && (
              <>
                <hr className="my-6 border-slate-200" />
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Arquivos</p>
                <ListaAnexos anexos={a.anexos} />
              </>
            )}
          </Cartao>
        </article>

        <aside className="space-y-4 text-sm">
          <Cartao className="space-y-3 p-4">
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-500">Autor</p>
              <p className="text-slate-700">{a.autor?.nome ?? '—'}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-500">Última atualização</p>
              <p className="text-slate-700">{dataHora(a.atualizadoEm)}{a.atualizadoPor ? ` · ${a.atualizadoPor.nome}` : ''}</p>
            </div>
            {a.palavrasChave && (
              <div>
                <p className="mb-1 text-xs uppercase tracking-wide text-slate-500">Palavras-chave</p>
                <div className="flex flex-wrap gap-1">
                  {a.palavrasChave.split(', ').map((p) => <span key={p} className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{p}</span>)}
                </div>
              </div>
            )}
          </Cartao>

          {ti && a.versoes.length > 0 && (
            <Cartao className="p-4">
              <p className="mb-2 flex items-center gap-1.5 text-xs uppercase tracking-wide text-slate-500"><History size={13} /> Versões</p>
              <ul className="space-y-1">
                {a.versoes.map((v) => (
                  <li key={v.versao}>
                    <button
                      className="w-full rounded px-2 py-1 text-left hover:bg-slate-50"
                      onClick={() => api<typeof versao>(`/artigos/${a.id}/versoes/${v.versao}`).then(setVersao)}
                    >
                      <span className="font-medium text-slate-800">v{v.versao}</span>
                      {v.versao === a.versao && <span className="ml-1 text-xs text-emerald-600">atual</span>}
                      <span className="block text-xs text-slate-500">{dataHora(v.criadoEm)} · {v.autor?.nome ?? '—'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Cartao>
          )}
        </aside>
      </div>

      <Modal titulo={versao ? `Versão ${versao.versao}: ${versao.titulo}` : ''} aberto={!!versao} aoFechar={() => setVersao(null)}>
        {versao && <Markdown texto={versao.conteudo} />}
      </Modal>
    </>
  );
}
