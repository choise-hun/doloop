import { defineConfig, transformWithEsbuild } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import fs from 'node:fs';
import type { Plugin } from 'vite';

function pdfAssets(): Plugin {
  const root = path.resolve(__dirname, 'node_modules/pdfjs-dist');
  const workerName = 'pdf.worker.min.mjs';
  const files = new Map<string, string>([
    [workerName, path.join(root, 'legacy/build', workerName)],
    ['LICENSE', path.join(root, 'LICENSE')],
  ]);
  for (const directory of ['cmaps', 'standard_fonts', 'iccs', 'wasm']) {
    for (const name of fs.readdirSync(path.join(root, directory))) {
      // Canvas rendering uses the JS image decoders. No PDF scripting runtime.
      if (directory === 'wasm' && !name.startsWith('LICENSE') && !name.endsWith('_nowasm_fallback.js')) continue;
      files.set(directory + '/' + name, path.join(root, directory, name));
    }
  }
  // The legacy bundle includes polyfills, but its published syntax target is Safari 18.
  let worker: Promise<string> | undefined;
  const workerCode = () => worker ??= transformWithEsbuild(
    fs.readFileSync(files.get(workerName)!, 'utf8'), workerName,
    { target: 'safari15', format: 'esm', legalComments: 'inline' },
  ).then(({ code }) => code);
  return {
    name: 'pdf-assets',
    configureServer(server) {
      server.middlewares.use('/pdf', (request, response, next) => {
        const name = (request.url || '').split('?')[0].slice(1);
        const source = files.get(name);
        if (!source) return next();
        response.setHeader('Content-Type', /\.m?js$/.test(name) ? 'text/javascript' : 'application/octet-stream');
        if (name === workerName) void workerCode().then((code) => response.end(code), next);
        else fs.createReadStream(source).on('error', next).pipe(response);
      });
    },
    async generateBundle() {
      for (const [name, source] of files) {
        this.emitFile({ type: 'asset', fileName: 'pdf/' + name, source: name === workerName ? await workerCode() : fs.readFileSync(source) });
      }
    },
  };
}

export default defineConfig({
  root: path.resolve(__dirname, 'frontend'),
  publicDir: false,
  plugins: [react(), pdfAssets()],
  build: {
    outDir: path.resolve(__dirname, 'dist'),
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
    },
  },
});

