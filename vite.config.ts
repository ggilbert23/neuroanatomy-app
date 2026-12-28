import { readdirSync, statSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const modelBytes = readdirSync('public/models').reduce(
  (sum, name) => sum + statSync(`public/models/${name}`).size,
  0,
);

export default defineConfig({
  // Relative paths, so the built app works from any folder or web address.
  base: './',
  plugins: [react()],
  // Lets the loading bar show real progress.
  define: { __MODEL_BYTES__: modelBytes },
  build: { chunkSizeWarningLimit: 1500 },
});
