import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// The opening, tried out on a server of its own (npm run intro): the game's page and the game's
// server are no part of it, and it can be run beside them. It draws the game's eye, so it reads the
// game's own source for that, from the folder above.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  cacheDir: fileURLToPath(new URL('../node_modules/.vite-intro', import.meta.url)),
  server: { port: 5174, strictPort: true, fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] } },
});
