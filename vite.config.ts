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
    configureServer(server) { server.middlewares.use(middleware); },
    configurePreviewServer(server) { server.middlewares.use(middleware); },
  };
}

export default defineConfig(({ mode }) => {
  // Make .env values visible to the API code. Real environment variables win.
  const env = loadEnv(mode, process.cwd(), '');
  for (const key of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'VK_SUBJECT_MODEL', 'VK_RATER_MODEL', 'VK_OFFLINE']) {
    if (env[key] && !process.env[key]) process.env[key] = env[key];
  }
  // Cross-origin isolation lets the speech model use several CPU threads.
  // 'credentialless' still allows the model files to load from their CDN.
  const isolation = {
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'credentialless',
  };
  return {
    plugins: [vkApi()],
    server: { headers: isolation },
    preview: { headers: isolation },
    worker: { format: 'es' },
  };
});
