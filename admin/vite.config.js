import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';

const dir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  // เว็บแอดมินถูกเสิร์ฟใต้ path /admin/ จึงต้องตั้ง base ให้ asset อ้างอิงถูก
  base: '/admin/',
  plugins: [react()],
  resolve: {
    alias: { '@shared': path.resolve(dir, '../shared') },
  },
  server: {
    port: 5175,
    fs: { allow: [dir, path.resolve(dir, '../shared')] },
    proxy: { '/api': { target: 'http://localhost:4000', changeOrigin: true } },
  },
  build: { outDir: 'dist' },
});
