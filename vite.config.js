import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Multi-page build: every viewer page is its own entry so `vite build` emits all of them to dist/.
const page = (f) => resolve(import.meta.dirname, f);

export default defineConfig({
  build: {
    chunkSizeWarningLimit: 800, // three.js is ~580 kB on its own
    rollupOptions: {
      input: {
        index: page('index.html'),
        housing: page('housing.html'),
        assy: page('assy.html'),
        mold: page('mold.html'),
      },
    },
  },
});
