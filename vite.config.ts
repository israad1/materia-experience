import { defineConfig, type Connect, type Plugin } from 'vite';
import { handleProxy } from './src/platform/proxyPolicy';

// Multi-page build: the experience at / plus one entry per platform section.
const PAGES = ['simulate', 'quantum', 'explore', 'research', 'workbench', 'academy', 'validation'];

// Serve /api/proxy locally (dev and preview) with the same handler as the Vercel function.
const middleware: Connect.NextHandleFunction = (req, res, next) => {
  if (!req.url?.startsWith('/api/proxy')) return next();
  handleProxy(new Request(`http://localhost${req.url}`, { method: req.method }))
    .then(async (r) => {
      res.statusCode = r.status;
      r.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(Buffer.from(await r.arrayBuffer()));
    })
    .catch(next);
};
const apiProxy: Plugin = {
  name: 'materia-api-proxy',
  configureServer: (s) => void s.middlewares.use(middleware),
  configurePreviewServer: (s) => void s.middlewares.use(middleware),
};

export default defineConfig({
  plugins: [apiProxy],
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      input: Object.fromEntries([['index', 'index.html'], ...PAGES.map((p) => [p, `${p}/index.html`])]),
      output: {
        // three.js ships in its own long-cached chunk, loaded after first paint.
        manualChunks(id: string) {
          if (id.includes('node_modules/three')) return 'three';
        },
      },
    },
  },
  worker: { format: 'es' },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
} as never);
