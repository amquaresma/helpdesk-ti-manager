import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import Layout from './componentes/Layout';
import './index.css';
import Armario from './paginas/Armario';
import Ativo from './paginas/Ativo';
import AtivoForm from './paginas/AtivoForm';
import Estoque from './paginas/Estoque';
import EstoqueItem from './paginas/EstoqueItem';
import Etiquetas from './paginas/Etiquetas';
import Importar from './paginas/Importar';
import LerQr from './paginas/LerQr';
import Licencas from './paginas/Licencas';
import Patrimonio from './paginas/Patrimonio';
import TermoPagina from './paginas/TermoPagina';
import Artigo from './paginas/Artigo';
import Auditoria from './paginas/Auditoria';
import Chamado from './paginas/Chamado';
import Chamados from './paginas/Chamados';
import Clientes from './paginas/Clientes';
import Configuracoes from './paginas/Configuracoes';
import EditarArtigo from './paginas/EditarArtigo';
import Login from './paginas/Login';
import MinhaConta from './paginas/MinhaConta';
import NovoChamado from './paginas/NovoChamado';
import Chat from './paginas/Chat';
import { Comunicado, Comunicados, NovoComunicado } from './paginas/Comunicados';
import { Incidente, Incidentes } from './paginas/Incidentes';
import Organizacao from './paginas/Organizacao';
import Painel from './paginas/Painel';
import Setup from './paginas/Setup';
import Usuarios from './paginas/Usuarios';
import EscolherAmbiente from './paginas/EscolherAmbiente';
import { Contrato, Contratos, FornecedorDetalhe, Fornecedores } from './paginas/Fornecedores';
import Horas, { RelatorioHoras } from './paginas/Horas';
import { Planta, Plantas } from './paginas/Plantas';
import { Preventiva, Preventivas } from './paginas/Preventivas';
import Relatorios from './paginas/Relatorios';
import { ProvedorSessao, useSessao } from './sessao';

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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ProvedorSessao>
        <App />
      </ProvedorSessao>
    </BrowserRouter>
  </StrictMode>,
);
