import { defineConfig } from 'vite';

const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
};
export default defineConfig({
  root: 'apps/web',
  plugins: [{
    name: 'local-dev-server',
    configResolved(config) {
      const host = config.server.host;
      if (config.command === 'serve' && host !== '127.0.0.1' && host !== 'localhost') {
        throw new Error('The development server is restricted to loopback.');
      }
    },
  }],
  server: { host: '127.0.0.1', port: 5173, strictPort: true, cors: false, ws: false, hmr: false, headers: isolation },
  preview: { host: '127.0.0.1', port: 5173, strictPort: true, headers: isolation },
  build: { outDir: '../../dist', emptyOutDir: true, sourcemap:false, rollupOptions:{input:{app:'apps/web/index.html',m0:'apps/web/m0.html',validation:'apps/web/m1-validation.html',engineValidation:'apps/web/m2-validation.html',measurements:'apps/web/m2-results.html',appValidation:'apps/web/m2-app-validation.html'}} },
});
