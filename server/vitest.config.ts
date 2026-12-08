import { defineConfig } from 'vitest/config';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { enginePlugins } from './build-plugins.ts';

// The tests run inside the real Workers runtime (workerd), against a real (local) D1.
export default defineConfig(async () => {
  const migrations = await readD1Migrations('./migrations');
  return {
    plugins: [
      ...enginePlugins(),
      cloudflareTest({
        // Tests run the source directly (the deployed file, dist/worker.js, is built by Vite).
        main: './src/index.ts',
        wrangler: { configPath: './wrangler.toml' },
        miniflare: {
          bindings: { TEST_MIGRATIONS: migrations },
        },
      }),
    ],
    test: {
      setupFiles: ['./tests/apply-migrations.ts'],
    },
  };
});
