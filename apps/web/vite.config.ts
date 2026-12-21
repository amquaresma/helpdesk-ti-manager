import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true,
    port: 5173,
    // Em dev, o front chama /api e o Vite repassa para a API (funciona no Codespaces sem CORS)
    // ws: o chat e os avisos em tempo real passam por /api/socket.io
    proxy: { '/api': { target: 'http://localhost:3000', ws: true } },
  },
});
