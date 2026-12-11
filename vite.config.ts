import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// O app fica em documentos.racostaconnect.com/app e chama a API no mesmo endereço (/api).
// No computador, `npm run dev` repassa /api para o servidor local (ou o de SERVIDOR=...).
export default defineConfig({
  base: '/app/',
  plugins: [react()],
  server: {
    host: true,
    proxy: { '/api': { target: process.env.SERVIDOR || 'http://localhost:3100', changeOrigin: true } },
  },
  test: { include: ['src/**/*.test.ts'] },
});
