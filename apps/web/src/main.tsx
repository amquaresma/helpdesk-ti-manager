import { lazy, StrictMode, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { definirEspacoDaAba, irPara, lerTokenConta, lerUltimoEspaco } from './api';
import Layout from './componentes/Layout';
import { ProvedorConta, useConta } from './contaSessao';
import './index.css';
import Painel from './paginas/Painel';
import { Privacidade, TermosDeUso } from './paginas/Legal';
import Entrar from './paginas/plataforma/Entrar';
import Inicio from './paginas/plataforma/Inicio';
import { ProvedorSessao, useSessao } from './sessao';

// Telas carregadas sob demanda: o primeiro acesso baixa só o necessário
const Armario = lazy(() => import('./paginas/Armario'));
const Ativo = lazy(() => import('./paginas/Ativo'));
const AtivoForm = lazy(() => import('./paginas/AtivoForm'));
const Estoque = lazy(() => import('./paginas/Estoque'));
const EstoqueItem = lazy(() => import('./paginas/EstoqueItem'));
const Etiquetas = lazy(() => import('./paginas/Etiquetas'));
const Importar = lazy(() => import('./paginas/Importar'));
const LerQr = lazy(() => import('./paginas/LerQr'));
const Licencas = lazy(() => import('./paginas/Licencas'));
const Patrimonio = lazy(() => import('./paginas/Patrimonio'));
const TermoPagina = lazy(() => import('./paginas/TermoPagina'));
const Artigo = lazy(() => import('./paginas/Artigo'));
const Auditoria = lazy(() => import('./paginas/Auditoria'));
const Chamado = lazy(() => import('./paginas/Chamado'));
const Chamados = lazy(() => import('./paginas/Chamados'));
const Clientes = lazy(() => import('./paginas/Clientes'));
const Configuracoes = lazy(() => import('./paginas/Configuracoes'));
const EditarArtigo = lazy(() => import('./paginas/EditarArtigo'));
const MeuPerfil = lazy(() => import('./paginas/MeuPerfil'));
// Plataforma (fora dos espaços)
const CriarConta = lazy(() => import('./paginas/plataforma/CriarConta'));
const BoasVindas = lazy(() => import('./paginas/plataforma/BoasVindas'));
const ContaGlobal = lazy(() => import('./paginas/plataforma/MinhaConta'));
const Convite = lazy(() => import('./paginas/plataforma/Convite'));
const EsqueciSenha = lazy(() => import('./paginas/plataforma/Senha').then((m) => ({ default: m.EsqueciSenha })));
const RedefinirSenha = lazy(() => import('./paginas/plataforma/Senha').then((m) => ({ default: m.RedefinirSenha })));
const CriarSenha = lazy(() => import('./paginas/plataforma/Senha').then((m) => ({ default: m.CriarSenha })));
const CriarEspaco = lazy(() => import('./paginas/Setup').then((m) => ({ default: m.CriarEspaco })));
const NovoChamado = lazy(() => import('./paginas/NovoChamado'));
const Chat = lazy(() => import('./paginas/Chat'));
const Comunicado = lazy(() => import('./paginas/Comunicados').then((m) => ({ default: m.Comunicado })));
const Comunicados = lazy(() => import('./paginas/Comunicados').then((m) => ({ default: m.Comunicados })));
const NovoComunicado = lazy(() => import('./paginas/Comunicados').then((m) => ({ default: m.NovoComunicado })));
const Incidente = lazy(() => import('./paginas/Incidentes').then((m) => ({ default: m.Incidente })));
const Incidentes = lazy(() => import('./paginas/Incidentes').then((m) => ({ default: m.Incidentes })));
const Organizacao = lazy(() => import('./paginas/Organizacao'));
const Usuarios = lazy(() => import('./paginas/Usuarios'));
const Contrato = lazy(() => import('./paginas/Fornecedores').then((m) => ({ default: m.Contrato })));
const Contratos = lazy(() => import('./paginas/Fornecedores').then((m) => ({ default: m.Contratos })));
const FornecedorDetalhe = lazy(() => import('./paginas/Fornecedores').then((m) => ({ default: m.FornecedorDetalhe })));
const Fornecedores = lazy(() => import('./paginas/Fornecedores').then((m) => ({ default: m.Fornecedores })));
const Horas = lazy(() => import('./paginas/Horas'));
const RelatorioHoras = lazy(() => import('./paginas/Horas').then((m) => ({ default: m.RelatorioHoras })));
const Planta = lazy(() => import('./paginas/Plantas').then((m) => ({ default: m.Planta })));
const Plantas = lazy(() => import('./paginas/Plantas').then((m) => ({ default: m.Plantas })));
const Preventiva = lazy(() => import('./paginas/Preventivas').then((m) => ({ default: m.Preventiva })));
const Preventivas = lazy(() => import('./paginas/Preventivas').then((m) => ({ default: m.Preventivas })));
const Relatorios = lazy(() => import('./paginas/Relatorios'));

const carregandoTela = <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Carregando…</div>;

/** Esta aba está dentro de um espaço? (/e/<espaço>/…) */
const slugDaAba = window.location.pathname.match(/^\/e\/([a-z0-9-]+)(?=\/|$)/i)?.[1] ?? null;
if (slugDaAba && slugDaAba !== slugDaAba.toLowerCase()) {
  window.location.replace(window.location.pathname.replace(`/e/${slugDaAba}`, `/e/${slugDaAba.toLowerCase()}`) + window.location.search);
}
definirEspacoDaAba(slugDaAba?.toLowerCase() ?? null);

/** Telas de dentro de um espaço: tudo o que já existia, agora em /e/<espaço>/… */
function AppEspaco() {
  const { config, usuario, carregando } = useSessao();
  if (carregando || !config || !usuario) return carregandoTela;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Painel />} />
        <Route path="chamados" element={<Chamados />} />
        <Route path="chamados/novo" element={<NovoChamado />} />
        <Route path="chamados/:id" element={<Chamado />} />
        <Route path="chat" element={<Chat />} />
        <Route path="chat/:id" element={<Chat />} />
        <Route path="comunicados" element={<Comunicados />} />
        <Route path="comunicados/novo" element={<NovoComunicado />} />
        <Route path="comunicados/:id" element={<Comunicado />} />
        <Route path="incidentes" element={<Incidentes />} />
        <Route path="incidentes/:id" element={<Incidente />} />
        <Route path="armario" element={<Armario />} />
        <Route path="armario/novo" element={<EditarArtigo />} />
        <Route path="armario/:id" element={<Artigo />} />
        <Route path="armario/:id/editar" element={<EditarArtigo key="editar" />} />
        <Route path="patrimonio" element={<Patrimonio />} />
        <Route path="patrimonio/novo" element={<AtivoForm />} />
        <Route path="patrimonio/importar" element={<Importar />} />
        <Route path="patrimonio/etiquetas" element={<Etiquetas />} />
        <Route path="patrimonio/:id" element={<Ativo />} />
        <Route path="patrimonio/:id/editar" element={<AtivoForm key="editar" />} />
        <Route path="p/:codigo" element={<LerQr />} />
        <Route path="p/:slug/:codigo" element={<LerQr />} />
        <Route path="termos/:id" element={<TermoPagina />} />
        <Route path="licencas" element={<Licencas />} />
        <Route path="estoque" element={<Estoque />} />
        <Route path="estoque/:id" element={<EstoqueItem />} />
        <Route path="termos-de-uso" element={<TermosDeUso />} />
        <Route path="privacidade" element={<Privacidade />} />
        <Route path="relatorios" element={<Relatorios />} />
        <Route path="preventivas" element={<Preventivas />} />
        <Route path="preventivas/:id" element={<Preventiva />} />
        <Route path="fornecedores" element={<Fornecedores />} />
        <Route path="fornecedores/:id" element={<FornecedorDetalhe />} />
        <Route path="contratos" element={<Contratos />} />
        <Route path="contratos/:id" element={<Contrato />} />
        <Route path="horas" element={<Horas />} />
        <Route path="horas/relatorio/:clienteId" element={<RelatorioHoras />} />
        <Route path="plantas" element={<Plantas />} />
        <Route path="plantas/:id" element={<Planta />} />
        <Route path="configuracoes" element={<Configuracoes />} />
        <Route path="perfil" element={<MeuPerfil />} />
        <Route path="conta" element={<Sair para="/conta" />} />
        <Route path="organizacao" element={<Organizacao />} />
        <Route path="usuarios" element={<Usuarios />} />
        <Route path="clientes" element={<Clientes />} />
        <Route path="auditoria" element={<Auditoria />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

/** Vai para outra parte da plataforma (carrega a página de novo). */
function Sair({ para }: { para: string }) {
  useEffect(() => irPara(para), [para]);
  return carregandoTela;
}

/** Endereço antigo /entrar/<ambiente> → tela de entrar daquele espaço. */
function EntrarNoEspaco() {
  const { slug = '' } = useParams();
  const { search } = useLocation();
  const volta = new URLSearchParams(search).get('volta');
  return <Navigate to={`/entrar?espaco=${encodeURIComponent(slug)}${volta ? `&volta=${encodeURIComponent(volta)}` : ''}`} replace />;
}

/** Etiqueta QR antiga (/p/<código> ou /p/<espaço>/<código>) → a mesma tela dentro do espaço. */
function EtiquetaAntiga() {
  const { slug, codigo = '' } = useParams();
  const { espacos, conta, carregando } = useConta();
  if (carregando) return carregandoTela;
  const alvo = slug ?? (espacos.find((e) => e.ativo && e.slug === lerUltimoEspaco()) ?? espacos.find((e) => e.ativo))?.slug;
  if (!conta && !slug) return <Navigate to={`/entrar?volta=${encodeURIComponent(`/p/${codigo}`)}`} replace />;
  if (!alvo) return <Navigate to="/" replace />;
  return <Sair para={`/e/${alvo}/p/${codigo}`} />;
}

/**
 * Qualquer outro endereço (ex.: /chamados/123 de um e-mail antigo):
 * leva para a mesma tela dentro do último espaço usado.
 */
function EnderecoAntigo() {
  const { pathname, search } = useLocation();
  const { conta, espacos, carregando } = useConta();
  if (carregando) return carregandoTela;
  if (!conta) return lerTokenConta() ? carregandoTela : <Navigate to={`/entrar?volta=${encodeURIComponent(pathname + search)}`} replace />;
  const ultimo = espacos.find((e) => e.ativo && e.slug === lerUltimoEspaco()) ?? espacos.find((e) => e.ativo);
  if (!ultimo) return <Navigate to="/" replace />;
  return <Sair para={`/e/${ultimo.slug}${pathname}${search}`} />;
}

/** Link interno para um espaço: carrega a página (as telas do espaço são outra árvore). */
function EspacoPorLink() {
  const { pathname, search } = useLocation();
  return <Sair para={pathname + search} />;
}

/** A plataforma: página inicial, entrar, criar conta, senha, minha conta, convites. */
function AppPlataforma() {
  return (
    <Routes>
      <Route index element={<Inicio />} />
      <Route path="entrar" element={<Entrar />} />
      <Route path="entrar/:slug" element={<EntrarNoEspaco />} />
      <Route path="criar-conta" element={<CriarConta />} />
      <Route path="criar-ambiente" element={<Navigate to="/criar-espaco" replace />} />
      <Route path="criar-espaco" element={<CriarEspaco />} />
      <Route path="boas-vindas" element={<BoasVindas />} />
      <Route path="esqueci-senha" element={<EsqueciSenha />} />
      <Route path="redefinir-senha" element={<RedefinirSenha />} />
      <Route path="criar-senha" element={<CriarSenha />} />
      <Route path="conta" element={<ContaGlobal />} />
      <Route path="convite/:codigo" element={<Convite />} />
      <Route path="termos-de-uso" element={<TermosDeUso />} />
      <Route path="privacidade" element={<Privacidade />} />
      <Route path="p/:codigo" element={<EtiquetaAntiga />} />
      <Route path="p/:slug/:codigo" element={<EtiquetaAntiga />} />
      <Route path="e" element={<Navigate to="/" replace />} />
      <Route path="e/*" element={<EspacoPorLink />} />
      <Route path="*" element={<EnderecoAntigo />} />
    </Routes>
  );
}

// Depois de um deploy, uma aba antiga pede pedaços do front que não existem mais: recarrega uma vez
window.addEventListener('vite:preloadError', (e) => {
  try {
    const ultima = Number(sessionStorage.getItem('recarregouAposDeploy') ?? 0);
    if (Date.now() - ultima < 30_000) return;
    sessionStorage.setItem('recarregouAposDeploy', String(Date.now()));
  } catch {
    /* sem sessionStorage: recarrega mesmo assim */
  }
  e.preventDefault();
  window.location.reload();
});

const slugEspaco = slugDaAba?.toLowerCase();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {slugEspaco ? (
      <BrowserRouter basename={`/e/${slugEspaco}`}>
        <ProvedorSessao slug={slugEspaco}>
          <Suspense fallback={carregandoTela}>
            <AppEspaco />
          </Suspense>
        </ProvedorSessao>
      </BrowserRouter>
    ) : (
      <BrowserRouter>
        <ProvedorConta>
          <div className="font-plataforma">
            <Suspense fallback={carregandoTela}>
              <AppPlataforma />
            </Suspense>
          </div>
        </ProvedorConta>
      </BrowserRouter>
    )}
  </StrictMode>,
);
