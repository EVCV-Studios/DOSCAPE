// LOCKNET: the app. Routes /v1/* requests to their handlers, adds CORS, turns failures into
// { ok: false, error } JSON, and tidies the database once a day.
//
//   GET    /v1/health
//   POST   /v1/accounts                 sign up                 GET /v1/accounts/me   DELETE /v1/accounts/me
//   POST   /v1/sessions                 log in                  DELETE /v1/sessions   log out
//   GET    /v1/save   PUT /v1/save      cloud save
//   POST   /v1/purchases/verify         check a receipt         GET /v1/entitlements
//   POST   /v1/purchases/claim          collect a hint pack the account bought and never received
//   POST   /v1/stripe/checkout   POST /v1/stripe/webhook
//   POST   /v1/apple/notifications      POST /v1/google/rtdn
//   GET    /v1/challenge/current        POST /v1/challenge/score   GET /v1/challenge/leaderboard

import { realDeps, type Ctx, type Deps, type Env } from './env';
import { corsHeaders, fail, HttpError, ok, SECURITY_HEADERS } from './http';
import { createAccount, deleteAccount, login, logout, whoAmI } from './accounts';
import { getSave, putSave } from './save';
import { refreshGuest } from './proofs';
import { claimTokens, getEntitlements, verifyPurchase } from './purchases';
import { createCheckout, stripeWebhook } from './stripe';
import { appleNotification } from './apple';
import { googleRtdn, settleBacklog } from './google';
import { getCurrent, getLeaderboard, oldestKeptWeek, postScore } from './challenge';

type Handler = (ctx: Ctx) => Promise<Response>;

const ROUTES: Record<string, Partial<Record<string, Handler>>> = {
  '/v1/health': { GET: async () => ok({ service: 'locknet' }) },
  '/v1/accounts': { POST: createAccount },
  '/v1/accounts/me': { GET: whoAmI, DELETE: deleteAccount },
  '/v1/sessions': { POST: login, DELETE: logout },
  '/v1/save': { GET: getSave, PUT: putSave },
  '/v1/entitlements': { GET: getEntitlements },
  '/v1/purchases/refresh': { POST: refreshGuest },
  '/v1/purchases/verify': { POST: verifyPurchase },
  '/v1/purchases/claim': { POST: claimTokens },
  '/v1/stripe/checkout': { POST: createCheckout },
  '/v1/stripe/webhook': { POST: stripeWebhook },
  '/v1/apple/notifications': { POST: appleNotification },
  '/v1/google/rtdn': { POST: googleRtdn },
  '/v1/challenge/current': { GET: getCurrent },
  '/v1/challenge/score': { POST: postScore },
  '/v1/challenge/leaderboard': { GET: getLeaderboard },
};

function errorResponse(e: unknown): Response {
  if (e instanceof HttpError) {
    const { retryAfter, ...extra } = e.extra;
    return fail(e.status, e.code, extra, typeof retryAfter === 'number' ? { 'Retry-After': String(retryAfter) } : {});
  }
  // Log what kind of failure it was, never the request (it may hold passwords, tokens or receipts).
  console.error('unhandled error', e instanceof Error ? e.name : typeof e);
  return fail(500, 'internal');
}

/** Delete what has expired: sessions, rate-limit counters and old weekly scores. */
export async function cleanup(env: Env, now: number): Promise<void> {
  const db = env.LOCKNET_DB;
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    db.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(now - 2 * 3_600_000),
    db.prepare('DELETE FROM challenge_scores WHERE week < ?').bind(oldestKeptWeek(now)),
  ]);
}

export function createApp(overrides: Partial<Deps> = {}) {
  const deps: Deps = { ...realDeps, ...overrides };
  return {
    async fetch(req: Request, env: Env): Promise<Response> {
      const cors = corsHeaders(req, env);
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...SECURITY_HEADERS, ...cors } });
      const url = new URL(req.url);
      const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
      const ctx: Ctx = { env, deps, req, url, ip: req.headers.get('CF-Connecting-IP') ?? 'unknown' };

      let res: Response;
      try {
        const methods = Object.hasOwn(ROUTES, path) ? ROUTES[path] : undefined;
        const handler = methods && Object.hasOwn(methods, req.method) ? methods[req.method] : undefined;
        if (!methods) res = fail(404, 'not_found');
        else if (!handler) res = fail(405, 'method_not_allowed', {}, { Allow: Object.keys(methods).join(', ') });
        else res = await handler(ctx);
      } catch (e) {
        res = errorResponse(e);
      }
      const headers = new Headers(res.headers);
      for (const [k, v] of Object.entries(cors)) headers.set(k, v);
      return new Response(res.body, { status: res.status, headers });
    },
    async scheduled(_event: ScheduledController, env: Env): Promise<void> {
      await cleanup(env, deps.now());
      await settleBacklog(env, deps); // Google purchases that could not be acknowledged yet (it refunds them after 3 days)
    },
  };
}
