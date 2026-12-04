import { defineConfig } from 'vite';

// Multi-page build: the experience at / plus one entry per platform section.
const PAGES = ['simulate', 'quantum'];

export default defineConfig({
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
