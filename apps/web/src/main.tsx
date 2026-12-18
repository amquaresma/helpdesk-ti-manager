import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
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
import Organizacao from './paginas/Organizacao';
import Painel from './paginas/Painel';
import Setup from './paginas/Setup';
import Usuarios from './paginas/Usuarios';
import { ProvedorSessao, useSessao } from './sessao';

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
  if (!config.setupConcluido) return <Setup />;
  if (!usuario) return <Login />;

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Painel />} />
        <Route path="chamados" element={<Chamados />} />
        <Route path="chamados/novo" element={<NovoChamado />} />
        <Route path="chamados/:id" element={<Chamado />} />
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
        <Route path="termos/:id" element={<TermoPagina />} />
        <Route path="licencas" element={<Licencas />} />
        <Route path="estoque" element={<Estoque />} />
        <Route path="estoque/:id" element={<EstoqueItem />} />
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
