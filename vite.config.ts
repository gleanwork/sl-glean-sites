import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const gleanInstance = env.VITE_GLEAN_INSTANCE;

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      proxy: {
        ...(gleanInstance
          ? {
              '/glean-api': {
                target: `https://${gleanInstance}-be.glean.com`,
                changeOrigin: true,
                rewrite: (p: string) => p.replace(/^\/glean-api/, ''),
                secure: true,
              },
            }
          : {}),
        '/api': {
          target: 'http://localhost:3001',
          changeOrigin: true,
        },
      },
    },
  };
});
