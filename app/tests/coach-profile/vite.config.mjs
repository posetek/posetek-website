// Separate static build. None of these aliases apply to the app, even on localhost.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
const here = path => fileURLToPath(new URL(path, import.meta.url));
export default defineConfig({
  root: here('./'),
  publicDir: false,
  plugins: [react()],
  resolve: { alias: [
    { find: /^(?:\.{1,2}\/)+(?:lib\/)?firebase$/, replacement: here('./local.mjs') },
    { find: /^firebase\/storage$/, replacement: here('./local.mjs') },
  ] },
  build: { outDir: here('../../node_modules/.cache/coach-profile'), emptyOutDir: true },
  preview: { host: '127.0.0.1', port: 4516, strictPort: true },
});
