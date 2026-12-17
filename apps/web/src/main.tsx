import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './componentes/Layout';
import './index.css';
import Auditoria from './paginas/Auditoria';
import Clientes from './paginas/Clientes';
import Login from './paginas/Login';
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
