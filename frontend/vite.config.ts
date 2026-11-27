import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
  const target = env.SWIFTROUTE_API_TARGET || 'http://127.0.0.1:8017';
  const port = Number(env.SWIFTROUTE_FRONTEND_PORT || 5173);
  const url = new URL(target);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('SWIFTROUTE_API_TARGET must be an HTTP(S) API origin without credentials.');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SWIFTROUTE_FRONTEND_PORT must be an integer between 1 and 65535.');
  }
  return {
    plugins: [react()],
    server: {
      host: '0.0.0.0',
      port,
      strictPort: true,
      proxy: { '/api': target, '/health': target },
    },
  };
});
