import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import path from 'node:path';

export default defineConfig({
  // Hora de esta compilación: se muestra en Ajustes para comprobar qué versión del sitio está cargada
  define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  plugins: [react(), tailwind()],
  resolve: { alias: { '@engine': path.resolve(__dirname, 'supabase/functions/_shared/engine') } },
  test: { include: ['tests/**/*.test.ts'] },
});
