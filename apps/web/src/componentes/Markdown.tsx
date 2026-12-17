import ReactMarkdown from 'react-markdown';
import { ImagemProtegida } from './anexos';

/**
 * Renderiza Markdown com segurança (HTML cru é ignorado).
 * Imagens anexadas ao artigo podem ser usadas assim: ![legenda](anexo:ID-DO-ANEXO)
 */
export default function Markdown({ texto }: { texto: string }) {
  return (
    <div className="prose-sistema">
      <ReactMarkdown
        urlTransform={(url) => url}
        components={{
          img: ({ src, alt }) => {
            const s = String(src ?? '');
            if (s.startsWith('anexo:')) {
              return <ImagemProtegida id={s.slice(6)} alt={alt ?? ''} className="my-3 max-h-96 rounded-lg border border-slate-200" />;
            }
            return /^https?:\/\//.test(s) ? <img src={s} alt={alt ?? ''} className="my-3 max-h-96 rounded-lg" /> : null;
          },
          a: ({ href, children }) => {
            const seguro = /^(https?:|mailto:|\/)/.test(href ?? '');
            return seguro ? (
              <a href={href} target={href?.startsWith('/') ? undefined : '_blank'} rel="noreferrer" className="text-primaria underline">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            );
          },
        }}
      >
        {texto}
      </ReactMarkdown>
    </div>
  );
}
