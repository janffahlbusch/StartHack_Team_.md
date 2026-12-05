import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import deployment from '../vercel.json' with { type: 'json' };

// Dev server only: serve the local rulebook (npm run rules:evidence) for the
// no-Supabase fallback. Nothing is added to the build output.
const devRulebook = {
  name: 'dev-rulebook',
  apply: 'serve',
  configureServer(server: { middlewares: { use: (path: string, fn: (req: never, res: { setHeader: (k: string, v: string) => void; statusCode: number; end: (d?: Buffer) => void }) => void) => void } }) {
    server.middlewares.use('/build/rulebook.json', (_req, res) => {
      res.setHeader('content-type', 'application/json');
      readFile(fileURLToPath(new URL('../build/rulebook.json', import.meta.url)))
        .then((data) => res.end(data), () => { res.statusCode = 404; res.end(); });
    });
  },
} as const;

const referenceProxy = Object.fromEntries(deployment.rewrites.map(({ source, destination }) => {
  const { origin, pathname } = new URL(destination);
  return [`^${source}$`, { target: origin, changeOrigin: true, rewrite: () => pathname }];
}));

// Cross-origin isolation lets the booklet reader run ONNX on several CPU threads (about twice as
// fast as one). Same headers as production, taken from vercel.json.
const isolationHeaders = Object.fromEntries(deployment.headers[0].headers.map(({ key, value }) => [key, value]));

export default defineConfig({
  plugins: [react(), tailwindcss(), devRulebook],
  envDir: fileURLToPath(new URL('../', import.meta.url)),
  // Shared static assets live at the repo root: citation evidence images (/evidence/**).
  publicDir: fileURLToPath(new URL('../public', import.meta.url)),
  build: { outDir: '../dist', emptyOutDir: true },
  server: { port: 5173, proxy: referenceProxy, headers: isolationHeaders },
  preview: { proxy: referenceProxy, headers: isolationHeaders },
});
