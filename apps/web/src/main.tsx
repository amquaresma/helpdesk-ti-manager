import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import Layout from './componentes/Layout';
import './index.css';
import Login from './paginas/Login';
import Painel from './paginas/Painel';
import Setup from './paginas/Setup';
import EscolherAmbiente from './paginas/EscolherAmbiente';
import { Privacidade, TermosDeUso } from './paginas/Legal';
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
const MinhaConta = lazy(() => import('./paginas/MinhaConta'));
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

/** Acabou de entrar pelo /entrar/<ambiente>: volta para onde a pessoa ia (etiqueta QR, link de chamado…). */
function DepoisDoLogin() {
  const [busca] = useSearchParams();
  const volta = busca.get('volta');
  return <Navigate to={volta?.startsWith('/') && !volta.startsWith('//') ? volta : '/'} replace />;
}

function App() {
  const { config, usuario, carregando } = useSessao();

  if (carregando) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Carregando…</div>;
  }
  if (!config) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4 text-center text-sm text-slate-600">
        Não foi possível falar com a API. Confira se ela está rodando na porta 3000.
      </div>
    );
  }
  if (!usuario) {
    // Instalação própria: uma organização só, login em qualquer endereço
    if (config.modoInstalacao !== 'multi') return config.setupConcluido ? <Login /> : <Setup />;
    // Nuvem: cada organização no seu ambiente
    return (
      <Routes>
        <Route path="criar-ambiente" element={config.cadastroAberto ? <Setup /> : <Navigate to="/" replace />} />
        <Route path="entrar/:slug" element={<Login />} />
        <Route path="termos-de-uso" element={<TermosDeUso />} />
        <Route path="privacidade" element={<Privacidade />} />
        <Route path="*" element={<EscolherAmbiente />} />
      </Routes>
    );
  }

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
        <Route path="entrar/*" element={<DepoisDoLogin />} />
        <Route path="criar-ambiente" element={<Navigate to="/" replace />} />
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
        <Route path="conta" element={<MinhaConta />} />
        <Route path="organizacao" element={<Organizacao />} />
        <Route path="usuarios" element={<Usuarios />} />
        <Route path="clientes" element={<Clientes />} />
        <Route path="auditoria" element={<Auditoria />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ProvedorSessao>
        <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Carregando…</div>}>
          <App />
        </Suspense>
      </ProvedorSessao>
    </BrowserRouter>
  </StrictMode>,
);
