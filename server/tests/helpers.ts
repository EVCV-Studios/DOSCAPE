// Shared test tools: a "world" with a controllable clock and a fake outside network, that calls the
// real app (real routing, real D1, real crypto) the way a client would.

import { env as baseEnv } from 'cloudflare:workers';
import { createApp } from '../src/app';
import type { Deps, Env } from '../src/env';
import pki from './fixtures/apple-pki.json';

/** Monday 30 November 2026, 12:00 UTC: the middle of ISO week 2026-W49. */
export const T0 = Date.UTC(2026, 10, 30, 12, 0, 0);
export const MIN = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;

export const TEST_ENV = {
  ALLOWED_ORIGINS: 'https://play.test,capacitor://localhost,https://localhost',
  ACCEPT_TEST_PURCHASES: 'true',
  APPLE_BUNDLE_ID: 'com.test.doscape',
  APPLE_ROOT_CA_G3_BASE64: pki.good.root,
  GOOGLE_PACKAGE_NAME: 'com.test.doscape',
  RELEASED_PRODUCTS: 'disk02,disk03,pack01',
  STRIPE_PRICES: JSON.stringify({ hints_10: 'price_hints10', hints_50: 'price_hints50', disk02: 'price_disk02', locknet_monthly: 'price_monthly', locknet_yearly: 'price_yearly', boxset: 'price_boxset' }),
  STRIPE_SECRET_KEY: 'sk_test_fake_key_for_tests',
  STRIPE_WEBHOOK_SECRET: 'whsec_fake_secret_for_tests',
  GOOGLE_RTDN_SECRET: 'rtdn-test-secret-value-1234567890',
} satisfies Partial<Env>;

export interface Reply { status: number; json: any; headers: Headers; text: string } // eslint-disable-line @typescript-eslint/no-explicit-any

export interface CallOptions {
  token?: string;
  ip?: string;
  origin?: string;
  headers?: Record<string, string>;
  /** Send this text instead of JSON-encoding `body`. */
  raw?: string;
}

export type FakeFetch = (url: string, init?: RequestInit) => Response | Promise<Response>;

let nextIp = 1;
export const freshIp = () => `203.0.113.${(nextIp++ % 250) + 1}`;

/** Empty every table (a second part of a test that wants a clean slate). */
export async function clearDb(): Promise<void> {
  await baseEnv.LOCKNET_DB.batch(['challenge_scores', 'purchases', 'refund_tombstones', 'stripe_payments', 'saves', 'sessions', 'rate_limits', 'accounts'].map((t) => baseEnv.LOCKNET_DB.prepare('DELETE FROM ' + t)));
}

export class World {
  clock = { now: T0 };
  /** Every request the Worker made to the outside world. */
  outbound: { url: string; init?: RequestInit }[] = [];
  outside: FakeFetch = () => new Response('{}', { status: 404 });
  env: Env;
  app: ReturnType<typeof createApp>;

  constructor(overrides: Partial<Env> = {}) {
    // A plain copy: setting things on a derived object would leak into the shared test env.
    this.env = { ...baseEnv, ...TEST_ENV, ...overrides } as unknown as Env;
    const deps: Partial<Deps> = {
      now: () => this.clock.now,
      fetch: async (url, init) => {
        this.outbound.push({ url, init });
        return this.outside(url, init);
      },
    };
    this.app = createApp(deps);
  }

  get db() { return this.env.LOCKNET_DB; }

  advance(ms: number) { this.clock.now += ms; }

  async call(method: string, path: string, body?: unknown, o: CallOptions = {}): Promise<Reply> {
    const headers: Record<string, string> = { 'CF-Connecting-IP': o.ip ?? freshIp(), ...o.headers };
    if (o.token) headers.Authorization = `Bearer ${o.token}`;
    if (o.origin) headers.Origin = o.origin;
    const payload = o.raw ?? (body === undefined ? undefined : JSON.stringify(body));
    if (payload !== undefined) headers['Content-Type'] = 'application/json';
    const res = await this.app.fetch(new Request(`https://locknet.test${path}`, { method, headers, body: payload }), this.env);
    const text = await res.text();
    let json: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, headers: res.headers, text };
  }

  get = (path: string, o?: CallOptions) => this.call('GET', path, undefined, o);
  post = (path: string, body?: unknown, o?: CallOptions) => this.call('POST', path, body, o);
  put = (path: string, body?: unknown, o?: CallOptions) => this.call('PUT', path, body, o);
  del = (path: string, o?: CallOptions) => this.call('DELETE', path, undefined, o);

  /** Make an account and return its login. */
  async signup(handle: string, password = 'correct horse battery'): Promise<{ token: string; accountId: string; handle: string }> {
    const r = await this.post('/v1/accounts', { handle, password });
    if (r.status !== 201) throw new Error(`signup failed: ${r.status} ${r.text}`);
    return r.json;
  }
}

/** A JSON Response, for fake outside services. */
export const jsonReply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export { pki };
