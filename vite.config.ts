import { defineConfig } from 'vite';

export default defineConfig({
  // versão publicada: commit do deploy na Vercel ("local" fora dela), exibida no rodapé do menu
  define: { __VERSAO__: JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA || 'local').slice(0, 7)) },
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  resolve: { alias: { react: 'preact/compat', 'react-dom': 'preact/compat' } },
  build: {
    target: ['es2020', 'safari14', 'chrome87', 'firefox78', 'edge88'],
    cssTarget: ['safari14', 'chrome87'],
    chunkSizeWarningLimit: 800,
  },
});
