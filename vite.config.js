import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src',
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
