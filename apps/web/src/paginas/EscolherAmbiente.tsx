import { RodapeLegal } from './Legal';
import { FormEvent, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { lerAmbienteSalvo } from '../api';
import { Botao, Campo, Cartao, Entrada } from '../componentes/ui';
import { useSessao } from '../sessao';

/**
 * Porta de entrada do modo multi (sem login).
 * Já usou um ambiente neste navegador → vai direto para o login dele.
 * Veio de uma etiqueta QR (/p/<ambiente>/AT-00012) → login daquele ambiente e volta para a etiqueta.
 */
export default function EscolherAmbiente() {
  const { config } = useSessao();
  const local = useLocation();
  const [busca] = useSearchParams();
  const navegar = useNavigate();
  const [slug, setSlug] = useState('');

  const qr = local.pathname.match(/^\/p\/([a-z0-9-]+)\/[^/]+$/i);
  const salvo = busca.get('trocar') ? null : lerAmbienteSalvo();
  const destino = qr?.[1] ?? salvo;
  if (destino) {
    const volta = local.pathname !== '/' ? `?volta=${encodeURIComponent(local.pathname + local.search)}` : '';
    return <Navigate to={`/entrar/${destino.toLowerCase()}${volta}`} replace />;
  }

  function continuar(e: FormEvent) {
    e.preventDefault();
    const s = slug.trim().toLowerCase().replace(/^.*\/entrar\//, '').replace(/\/+$/, '');
    if (s) navegar(`/entrar/${s}`);
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Cartao className="w-full max-w-sm p-8">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primaria text-lg font-bold text-white">H</div>
          <h1 className="text-xl font-semibold text-slate-900">Helpdesk TI</h1>
          <p className="text-sm text-slate-500">Entre no ambiente da sua organização</p>
        </div>
        <form className="space-y-4" onSubmit={continuar}>
          <Campo rotulo="Endereço do ambiente" dica="A TI da sua organização informa (ex.: pgm-sp). Também pode colar o link inteiro.">
            <Entrada required value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="minha-empresa" autoFocus autoCapitalize="none" />
          </Campo>
          <Botao type="submit" className="w-full">Continuar</Botao>
        </form>
        {config?.cadastroAberto && (
          <p className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-600">
            É da TI e quer usar o sistema?{' '}
            <Link to="/criar-ambiente" className="font-medium text-primaria hover:underline">Criar meu ambiente</Link>
          </p>
        )}
        <RodapeLegal />
      </Cartao>
    </div>
  );
}
