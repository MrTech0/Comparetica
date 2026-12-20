import { defineConfig, normalizePath, type Plugin } from 'vite';
import { assemblePage } from './scripts/html.ts';

function htmlComponents(): Plugin {
  return {
    name: 'comparetica-html',
    transformIndexHtml: {
      // Procesar logotipos, enlaces y scripts después de montar la página.
      order: 'pre',
      handler(html) {
        return assemblePage(html);
      },
    },
    hotUpdate({ file }) {
      // Vite solo recarga automáticamente el HTML de la URL abierta.
      const { environment } = this;
      const root = normalizePath(environment.config.root);
      if (environment.name === 'client' && normalizePath(file).startsWith(root + '/html/') && file.endsWith('.html')) {
        environment.hot.send({ type: 'full-reload', path: '*' });
        return [];
      }
      return undefined;
    },
  };
}

export default defineConfig({
  root: 'src',
  plugins: [htmlComponents()],
  // jsPDF se carga como script clásico antes de la entrada de la aplicación.
  publicDir: 'assets/lib',
  clearScreen: false,
  server: {
    host: '127.0.0.1',
    port: 1420,
    strictPort: true,
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
});
