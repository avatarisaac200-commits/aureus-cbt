
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig(() => {
  return {
    plugins: [react()],
    base: '/',
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './'),
      },
    },
    build: {
      outDir: 'dist',
      sourcemap: true,
      assetsDir: 'assets',
      rollupOptions: {
        output: {
          // Stylesheets get a content hash so browsers and the service worker never serve stale CSS.
          // Other assets keep stable names because manifest.json and sw.js refer to /assets/logo.png.
          assetFileNames: (assetInfo) => (
            assetInfo.name?.endsWith('.css') ? 'assets/[name]-[hash][extname]' : 'assets/[name][extname]'
          )
        }
      }
    },
    server: {
      port: 3000
    }
  };
});
