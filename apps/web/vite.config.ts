import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true,
    port: 5173,
    // Em dev, o front chama /api e o Vite repassa para a API (funciona no Codespaces sem CORS)
    proxy: { '/api': 'http://localhost:3000' },
  },
});
