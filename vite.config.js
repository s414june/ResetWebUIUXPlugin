import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwind from '@tailwindcss/vite';
import { resolve } from 'node:path';

export default defineConfig(({ mode }) => ({
  define: { __TRANSLATOR_PORT__: JSON.stringify(loadEnv(mode, process.cwd(), 'TRANSLATOR_PORT').TRANSLATOR_PORT || '4318') },
  plugins: [vue(), tailwind()],
  base: './',
  build: {
    rollupOptions: {
      input: {
        designer: resolve(import.meta.dirname, 'index.html'),
        popup: resolve(import.meta.dirname, 'popup.html'),
        runtime: resolve(import.meta.dirname, 'runtime.html'),
        background: resolve(import.meta.dirname, 'src/background.js'),
      },
      output: { entryFileNames: (chunk) => chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js' },
    },
  },
}));
