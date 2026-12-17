/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';
import { handleApi } from './server/api';

/** Serves /api/* from the same process as the page, so there is one thing to run. */
function vkApi(): Plugin {
  const middleware: Connect.NextHandleFunction = (req, res, next) => {
    if (req.url?.startsWith('/api/')) void handleApi(req, res);
    else next();
  };
  return {
    name: 'vk-api',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig(({ mode }) => {
  // Make .env values visible to the API code. Real environment variables win.
  const env = loadEnv(mode, process.cwd(), '');
  for (const key of [
    'ANTHROPIC_API_KEY',
    'ANTHROPIC_AUTH_TOKEN',
    'VK_SUBJECT_MODEL',
    'VK_RATER_MODEL',
    'VK_OFFLINE',
    'VK_VOICE_DTYPE',
    'VK_VOICE_THREADS',
    'VK_VOICE_ENGINE',
    'VK_SCYLLA_PYTHON',
    'VK_SCYLLA_BUNDLE',
  ]) {
    if (env[key] && !process.env[key]) process.env[key] = env[key];
  }
  return {
    plugins: [vkApi()],
    // (.voice holds a Python environment of some thousands of files: nothing in it is the game's to watch)
    server: { watch: { ignored: ['**/.voice/**'] } },
    // Some tests fly every street route past every tower, which takes several seconds on a slow machine.
    test: { testTimeout: 60_000, exclude: ['**/node_modules/**', '**/dist/**', '**/.voice/**'] },
  };
});
