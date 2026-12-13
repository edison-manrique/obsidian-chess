import fs from 'fs';
import path from 'path';
import solidPlugin from '@solidjs/vite-plugin';
import {defineConfig, type Plugin} from 'vite';

function modularCssPlugin(): Plugin {
  const virtualPrefix = '\0modular-css:';
  return {
    name: 'modular-css-extension',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!source.endsWith('.modular.css')) return null;
      const resolved = importer
        ? path.resolve(path.dirname(importer), source)
        : path.resolve(__dirname, source);
      if (fs.existsSync(resolved)) {
        return `${virtualPrefix}${resolved}.module.css`;
      }
      return null;
    },
    load(id) {
      if (!id.startsWith(virtualPrefix)) return null;
      const realPath = id.slice(virtualPrefix.length, -'.module.css'.length);
      this.addWatchFile(realPath);
      return fs.readFileSync(realPath, 'utf8');
    },
  };
}

export default defineConfig(() => {
  return {
    base: process.env.VITE_BASE_PATH || '/',
    plugins: [
      modularCssPlugin(),
      solidPlugin(),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
