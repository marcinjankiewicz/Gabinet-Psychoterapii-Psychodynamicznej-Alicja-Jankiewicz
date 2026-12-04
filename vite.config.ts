import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          psychoterapiaIndywidualna: path.resolve(
            __dirname,
            'psychoterapia-indywidualna-gdansk/index.html'
          ),
          psychologDzieciecy: path.resolve(
            __dirname,
            'psycholog-dzieciecy-gdansk/index.html'
          ),
          pomocWKryzysie: path.resolve(
            __dirname,
            'pomoc-w-kryzysie-gdansk/index.html'
          ),
          standardy: path.resolve(__dirname, 'standardy/index.html'),
          blog: path.resolve(__dirname, 'blog/index.html'),
        },
      },
    },
    optimizeDeps: {
      // Wszystkie 6 punktów wejścia HTML ładują ten sam /src/main.tsx — skanuj wyłącznie index.html,
      // co przyspiesza start i pre-warming serwera deweloperskiego.
      entries: ['index.html'],
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
