import { FileText, Paperclip, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { baixarBlob, LIMITE_ARQUIVO } from '../api';
import { Anexo } from '../tipos';

const ACEITOS = '.jpg,.jpeg,.png,.gif,.webp,.pdf,.txt,.log,.csv,.doc,.docx,.xls,.xlsx,.zip';

export function tamanho(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Imagem de anexo carregada com o token de login. */
export function ImagemProtegida({ id, alt, className }: { id: string; alt: string; className?: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let atual: string | undefined;
    baixarBlob(`/anexos/${id}`)
      .then((b) => setUrl((atual = URL.createObjectURL(b))))
      .catch(() => setUrl(undefined));
    return () => {
      if (atual) URL.revokeObjectURL(atual);
    };
  }, [id]);
  if (!url) return <div className={`animate-pulse bg-slate-100 ${className}`} />;
  return <img src={url} alt={alt} className={className} />;
}

async function abrir(a: Anexo) {
  const b = await baixarBlob(`/anexos/${a.id}`);
  const url = URL.createObjectURL(b);
  if (a.mimeType.startsWith('image/') || a.mimeType === 'application/pdf') {
    window.open(url, '_blank', 'noopener');
  } else {
    const link = document.createElement('a');
    link.href = url;
    link.download = a.nomeOriginal;
    link.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function ListaAnexos({ anexos }: { anexos: Anexo[] }) {
  if (anexos.length === 0) return null;
  const imagens = anexos.filter((a) => a.mimeType.startsWith('image/'));
  const outros = anexos.filter((a) => !a.mimeType.startsWith('image/'));
  return (
    <div className="space-y-2">
      {imagens.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {imagens.map((a) => (
            <button key={a.id} onClick={() => abrir(a)} title={a.nomeOriginal} className="overflow-hidden rounded-lg border border-slate-200 hover:ring-2 hover:ring-primaria/30">
              <ImagemProtegida id={a.id} alt={a.nomeOriginal} className="h-20 w-28 object-cover" />
            </button>
          ))}
        </div>
      )}
      {outros.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {outros.map((a) => (
            <button key={a.id} onClick={() => abrir(a)} className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-50">
              <FileText size={14} className="text-slate-400" /> {a.nomeOriginal}
              <span className="text-slate-400">{tamanho(a.tamanho)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Botão de anexar + lista dos arquivos escolhidos (ainda não enviados). */
export function SeletorArquivos({
  arquivos,
  aoMudar,
  rotulo = 'Anexar fotos ou arquivos',
}: {
  arquivos: File[];
  aoMudar: (a: File[]) => void;
  rotulo?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [aviso, setAviso] = useState('');
  return (
    <div>
      <input
        ref={ref}
        type="file"
        multiple
        accept={ACEITOS}
        className="hidden"
        onChange={(e) => {
          const novos = Array.from(e.target.files ?? []);
          const grandes = novos.filter((f) => f.size > LIMITE_ARQUIVO);
          setAviso(grandes.length ? `Ignorado (maior que 10 MB): ${grandes.map((f) => f.name).join(', ')}` : '');
          aoMudar([...arquivos, ...novos.filter((f) => f.size <= LIMITE_ARQUIVO)].slice(0, 10));
          e.target.value = '';
        }}
      />
      <button type="button" onClick={() => ref.current?.click()} className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-primaria">
        <Paperclip size={15} /> {rotulo}
      </button>
      {aviso && <p className="mt-1 text-xs text-amber-600">{aviso}</p>}
      {arquivos.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {arquivos.map((f, i) => (
            <span key={i} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-700">
              {f.name} <span className="text-slate-400">{tamanho(f.size)}</span>
              <button type="button" onClick={() => aoMudar(arquivos.filter((_, j) => j !== i))} aria-label={`Remover ${f.name}`} className="text-slate-400 hover:text-red-500">
                <X size={13} />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
