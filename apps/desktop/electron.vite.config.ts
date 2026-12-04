import { fileURLToPath } from 'node:url';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  main: { plugins: [externalizeDepsPlugin({ exclude: ['@yenkasa/industry-registry'] })] },
  preload: { plugins: [externalizeDepsPlugin()] },
  renderer: {
    server: { host: '127.0.0.1' },
    resolve: { alias: { '@': fileURLToPath(new URL('./src/renderer', import.meta.url)) } },
    plugins: [react()],
  },
});
