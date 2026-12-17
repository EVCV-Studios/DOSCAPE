import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach } from 'vitest';

// Runs before every test file: the database gets the real migrations from migrations/.
await applyD1Migrations(env.LOCKNET_DB, env.TEST_MIGRATIONS);

// And before every test it is emptied, so each test starts from nothing.
const TABLES = ['challenge_scores', 'purchases', 'refund_tombstones', 'stripe_payments', 'saves', 'sessions', 'rate_limits', 'accounts'];
beforeEach(async () => {
  await env.LOCKNET_DB.batch(TABLES.map((t) => env.LOCKNET_DB.prepare(`DELETE FROM ${t}`)));
});
