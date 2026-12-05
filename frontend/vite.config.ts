import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import deployment from '../vercel.json' with { type: 'json' };

const referenceProxy = Object.fromEntries(deployment.rewrites.map(({ source, destination }) => {
  const { origin, pathname } = new URL(destination);
  return [`^${source}$`, { target: origin, changeOrigin: true, rewrite: () => pathname }];
}));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  envDir: fileURLToPath(new URL('../', import.meta.url)),
  // Shared static assets live at the repo root: citation evidence images (/evidence/**).
  publicDir: fileURLToPath(new URL('../public', import.meta.url)),
  build: { outDir: '../dist', emptyOutDir: true },
  server: { port: 5173, proxy: referenceProxy },
  preview: { proxy: referenceProxy },
});
