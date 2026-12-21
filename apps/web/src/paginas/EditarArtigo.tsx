import { ImagePlus } from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, enviarArquivos } from '../api';
import Markdown from '../componentes/Markdown';
import { Alerta, Botao, Cabecalho, Campo, Cartao, Entrada, Selecao } from '../componentes/ui';
import { Anexo, Artigo, Categoria, StatusArtigo, Visibilidade } from '../tipos';

const MODELO = `## Sintoma
O que o usuário vê (mensagem de erro, comportamento).

## Causa provável
Por que isso acontece.

## Solução
1. Primeiro passo
2. Segundo passo

> **Atenção:** cuidados antes de executar.
`;

const classeTexto =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-primaria focus:ring-2 focus:ring-primaria/20';

export default function EditarArtigo() {
  const { id } = useParams();
  const novo = !id;
  const navegar = useNavigate();
  const arquivoRef = useRef<HTMLInputElement>(null);

  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [form, setForm] = useState({
    titulo: '',
    resumo: '',
    categoriaId: '',
    palavrasChave: '',
    visibilidade: 'EQUIPE_TI' as Visibilidade,
    status: 'PUBLICADO' as StatusArtigo,
    conteudo: MODELO,
  });
  const [aba, setAba] = useState<'editar' | 'ver'>('editar');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [enviandoImagem, setEnviandoImagem] = useState(false);

  useEffect(() => {
    api<Categoria[]>('/categorias').then(setCategorias);
    if (id) {
      api<Artigo>(`/artigos/${id}`).then((a) =>
        setForm({
          titulo: a.titulo,
          resumo: a.resumo ?? '',
          categoriaId: a.categoria?.id ?? '',
          palavrasChave: a.palavrasChave,
          visibilidade: a.visibilidade,
          status: a.status,
          conteudo: a.conteudo,
        }),
      );
    }
  }, [id]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setSalvando(true);
    try {
      const corpo = { ...form, categoriaId: form.categoriaId || null };
      const r = novo
        ? await api<Artigo>('/artigos', { metodo: 'POST', corpo })
        : await api<Artigo>(`/artigos/${id}`, { metodo: 'PATCH', corpo });
      navegar(`/armario/${r.id}`);
    } catch (e) {
      setErro((e as Error).message);
      setSalvando(false);
    }
  }

  /** Sobe a imagem e já coloca no texto: ![nome](anexo:ID) */
  async function inserirImagens(arquivos: File[]) {
    if (!id || arquivos.length === 0) return;
    setEnviandoImagem(true);
    try {
      const salvos = await enviarArquivos<Anexo[]>(`/artigos/${id}/anexos`, arquivos);
      const trechos = salvos.map((a) =>
        a.mimeType.startsWith('image/') ? `![${a.nomeOriginal}](anexo:${a.id})` : `📎 Arquivo anexado: ${a.nomeOriginal}`,
      );
      setForm((f) => ({ ...f, conteudo: `${f.conteudo.trimEnd()}\n\n${trechos.join('\n\n')}\n` }));
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviandoImagem(false);
    }
  }

  const atualizar = (campo: keyof typeof form, valor: string) => setForm((f) => ({ ...f, [campo]: valor }));

  return (
    <>
      <Cabecalho titulo={novo ? 'Novo procedimento' : 'Editar procedimento'} descricao="Cada vez que o texto muda, uma nova versão fica guardada no histórico." />
      <form onSubmit={salvar} className="grid gap-6 lg:grid-cols-3">
        <Cartao className="space-y-4 p-6 lg:col-span-2">
          <Campo rotulo="Título">
            <Entrada required minLength={3} maxLength={200} placeholder="Ex.: Impressora HP com luz laranja piscando" value={form.titulo} onChange={(e) => atualizar('titulo', e.target.value)} autoFocus />
          </Campo>
          <Campo rotulo="Resumo (opcional)" dica="Uma frase que aparece na lista e nas sugestões do chamado">
            <Entrada maxLength={500} value={form.resumo} onChange={(e) => atualizar('resumo', e.target.value)} />
          </Campo>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm">
                {(['editar', 'ver'] as const).map((t) => (
                  <button key={t} type="button" onClick={() => setAba(t)} className={`rounded-md px-3 py-1 ${aba === t ? 'bg-white shadow-sm' : 'text-slate-500'}`}>
                    {t === 'editar' ? 'Escrever' : 'Pré-visualizar'}
                  </button>
                ))}
              </div>
              {novo ? (
                <span className="text-xs text-slate-500">Salve primeiro para anexar imagens</span>
              ) : (
                <>
                  <input ref={arquivoRef} type="file" multiple accept=".jpg,.jpeg,.png,.gif,.webp,.pdf,.txt,.docx,.xlsx,.zip" className="hidden" onChange={(e) => { inserirImagens(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
                  <button type="button" disabled={enviandoImagem} onClick={() => arquivoRef.current?.click()} className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-primaria disabled:opacity-50">
                    <ImagePlus size={16} /> {enviandoImagem ? 'Enviando…' : 'Inserir imagem ou arquivo'}
                  </button>
                </>
              )}
            </div>
            {aba === 'editar' ? (
              <textarea required rows={20} className={classeTexto} value={form.conteudo} onChange={(e) => atualizar('conteudo', e.target.value)} />
            ) : (
              <div className="min-h-[28rem] rounded-lg border border-slate-200 p-4">
                <Markdown texto={form.conteudo} />
              </div>
            )}
            <p className="mt-1 text-xs text-slate-500">
              Formatação: <code>## Título</code>, <code>**negrito**</code>, <code>1. lista</code>, <code>&gt; aviso</code>, <code>`comando`</code>
            </p>
          </div>
        </Cartao>

        <aside className="space-y-4">
          <Cartao className="space-y-4 p-5">
            <Campo rotulo="Categoria">
              <Selecao value={form.categoriaId} onChange={(e) => atualizar('categoriaId', e.target.value)}>
                <option value="">Geral</option>
                {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </Selecao>
            </Campo>
            <Campo rotulo="Quem pode ver">
              <Selecao value={form.visibilidade} onChange={(e) => atualizar('visibilidade', e.target.value)}>
                <option value="EQUIPE_TI">Só a equipe de TI</option>
                <option value="TODOS">Todos (aparece para quem abre chamado)</option>
              </Selecao>
            </Campo>
            <Campo rotulo="Situação">
              <Selecao value={form.status} onChange={(e) => atualizar('status', e.target.value)}>
                <option value="PUBLICADO">Publicado</option>
                <option value="RASCUNHO">Rascunho</option>
                <option value="ARQUIVADO">Arquivado</option>
              </Selecao>
            </Campo>
            <Campo rotulo="Palavras-chave" dica="Separadas por vírgula. Ajudam a busca e as sugestões.">
              <Entrada placeholder="impressora, toner, atolamento" value={form.palavrasChave} onChange={(e) => atualizar('palavrasChave', e.target.value)} />
            </Campo>
          </Cartao>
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
