import { defineConfig } from 'vite';

// Configuración base de Vite para el kiosko CAUCE.
// Deploy en Cloudflare Pages con base path raíz.
export default defineConfig({
  base: '/',
  build: {
    outDir: 'dist',
    target: 'es2022',
    // Source maps desactivados en producción para aligerar el bundle.
    sourcemap: false,
  },
  server: {
    // Abre el navegador automáticamente al levantar el dev server.
    open: true,
  },
});
