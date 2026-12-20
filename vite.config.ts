import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import path from 'path';

/**
 * A production build must not point the browser at this machine. VITE_* values are baked into the bundle, and a developer .env
 * (VITE_API_URL=http://localhost:4000/api) silently wins over "no value" - which would ship a site whose API calls go to the visitor's own
 * computer. Leave VITE_API_URL empty (same-origin /api) or set it to the https production URL. Set ALLOW_LOCAL_URLS=1 for a local test build.
 */
function productionUrlGuard(): Plugin {
  return {
    name: 'production-url-guard',
    apply: 'build',
    config(_config, { mode }) {
      if (mode !== 'production' || process.env.ALLOW_LOCAL_URLS === '1') return;
      const env = loadEnv(mode, process.cwd(), 'VITE_');
      const local = /(^|[/@.])(localhost|127\.0\.0\.1|0\.0\.0\.0|\[?::1\]?)(:\d+)?([/?#]|$)/i;
      const bad = ['VITE_API_URL', 'VITE_VOICE_RELAY_URL'].filter((k) => local.test(env[k] ?? ''));
      if (bad.length) {
        throw new Error(
          `Production build blocked: ${bad.map((k) => `${k}=${env[k]}`).join(', ')} points at this machine. ` +
            'Create .env.production with VITE_API_URL=https://<your-host>/api (see .env.production.example), or set ALLOW_LOCAL_URLS=1 for a local test build.',
        );
      }
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    productionUrlGuard(),
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
      routesDirectory: './src/routes',
      generatedRouteTree: './src/routeTree.gen.ts',
    }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  // The interview checklist needs camera, microphone and screen capture on this origin.
  server: {
    port: 5174,
    strictPort: true,
    headers: { 'Permissions-Policy': 'camera=(self), microphone=(self), display-capture=(self)' },
  },
  preview: {
    headers: { 'Permissions-Policy': 'camera=(self), microphone=(self), display-capture=(self)' },
  },
});
