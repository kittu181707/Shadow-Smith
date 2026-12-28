import { defineConfig } from 'vite';
// Relative base: the same build runs from a domain root, a sub-folder or a zip upload.
export default defineConfig({
  base: './',
  publicDir: 'assets',
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
});
