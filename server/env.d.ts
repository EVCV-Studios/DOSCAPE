// Types for the bindings: tells `cloudflare:workers` (and the test environment) what `env` holds.
import type { Env as LocknetEnv } from './src/env';

declare global {
  namespace Cloudflare {
    interface Env extends LocknetEnv {
      /** Tests only: the migrations, read by vitest.config.ts. */
      TEST_MIGRATIONS: D1Migration[];
    }
  }
}
export {};
