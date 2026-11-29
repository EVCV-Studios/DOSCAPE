import { defineConfig } from 'vite';
import { enginePlugins } from './build-plugins.ts';

// Builds the Worker into dist/worker.js: one ES module with the game engine and the chapters inside.
// (wrangler's own bundler cannot read the game's chapter files, so Vite does the bundling.)
export default defineConfig({
  plugins: enginePlugins(),
  ssr: { target: 'webworker', noExternal: true },
  build: {
    ssr: 'src/index.ts',
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    minify: false,
    rollupOptions: { output: { format: 'es', entryFileNames: 'worker.js' } },
  },
});
