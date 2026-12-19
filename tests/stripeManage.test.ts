// A web member manages their membership at Stripe's customer portal instead of "buying again", which would start a second
// subscription. The client half of POST /v1/stripe/portal (the server half is in server/tests/stripe-portal.test.ts).

import { describe, it, expect, vi } from 'vitest';
import { memoryLedger } from '../src/billing';
import { ALREADY_MEMBER, NOT_A_WEB_MEMBER, ORDERS_DOWN, StripeBilling, type KeyValue } from '../src/billing/stripe';
import { Verifier, type Session } from '../src/billing/verify';
import { newProfile } from '../src/profile';
import { productPage, membershipPage } from '../src/ui/storePages';
import { productById, MEMBERSHIPS } from '../src/store';
import type { App } from '../src/ui/pages';
import { explain, LocknetError } from '../src/locknet/api';

const BASE = 'https://locknet.test';
const T0 = Date.UTC(2026, 11, 1, 12, 0, 0);

const memKv = (): KeyValue => {
  const data = new Map<string, string>();
  return { get: async (k) => data.get(k) ?? null, set: (k, v) => { data.set(k, v); }, remove: (k) => { data.delete(k); } };
};

function world(answer: (url: string, body: Record<string, unknown>) => { status: number; body?: Record<string, unknown> }, session: Session | null = null) {
  const calls: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>;
    calls.push({ url, body, headers: init.headers as Record<string, string> });
    const a = answer(url, body);
    return { status: a.status, json: async () => a.body ?? {} } as Response;
  }) as unknown as typeof fetch;
  const ledger = memoryLedger();
  const redirect = vi.fn();
  const billing = new StripeBilling({
    verifier: new Verifier({ baseUrl: BASE, fetch: f, session: () => session }),
    ledger, kv: memKv(), returnUrl: () => 'https://play.test/play/', redirect, clock: () => T0,
  });
  return { billing, calls, ledger, redirect };
}

describe('StripeBilling.manage', () => {
  it('asks the server for the portal with the login, and sends the player there', async () => {
    const { billing, calls, redirect } = world(() => ({ status: 200, body: { ok: true, url: 'https://billing.stripe.com/p/session/x' } }), { accountId: 'a', token: 'tok' });
    expect(await billing.manage()).toEqual({ ok: true });
    expect(calls[0].url).toBe(`${BASE}/v1/stripe/portal`);
    expect(calls[0].body).toEqual({ returnUrl: 'https://play.test/play/' });
    expect(calls[0].headers.authorization).toBe('Bearer tok');
    expect(redirect).toHaveBeenCalledWith('https://billing.stripe.com/p/session/x');
  });

  it('for a membership bought signed out, sends the Checkout Session id of its newest membership receipt', async () => {
    const { billing, calls, ledger } = world(() => ({ status: 200, body: { ok: true, url: 'https://billing.stripe.com/p/session/x' } }));
    await ledger.save([
      { id: 'locknet_monthly', at: 1, txn: 'cs_test_old1234567' },
      { id: 'hints_10', at: 9, txn: 'cs_test_hints12345' },              // not a membership
      { id: 'locknet_yearly', at: 5, txn: 'cs_test_newer123456' },
      { id: 'locknet_monthly', at: 8, txn: 'GPA.1234-5678' },            // a Google receipt: not a Stripe session
    ]);
    await billing.manage();
    expect(calls[0].body.sessionId).toBe('cs_test_newer123456');
  });

  it('explains when the membership was not bought on the web, and when the server is down', async () => {
    const none = world(() => ({ status: 404, body: { ok: false, error: 'no_subscription' } }));
    expect(await none.billing.manage()).toEqual({ ok: false, message: NOT_A_WEB_MEMBER });
    expect(none.redirect).not.toHaveBeenCalled();
    const down = world(() => ({ status: 503 }));
    expect(await down.billing.manage()).toEqual({ ok: false, message: ORDERS_DOWN });
  });

  it('refuses to send the player to an unsafe address, and does nothing with no server', async () => {
    const bad = world(() => ({ status: 200, body: { ok: true, url: 'javascript:alert(1)' } }));
    expect(await bad.billing.manage()).toMatchObject({ ok: false });
    expect(bad.redirect).not.toHaveBeenCalled();
    const off = new StripeBilling({ verifier: new Verifier({ baseUrl: '' }), ledger: memoryLedger(), kv: memKv(), returnUrl: () => '', redirect: () => {} });
    expect(await off.manage()).toEqual({ ok: false, message: ORDERS_DOWN });
  });

  it('tells a member who tries to buy a second membership to manage theirs instead', async () => {
    const { billing } = world(() => ({ status: 409, body: { ok: false, error: 'already_member' } }));
    expect(await billing.purchase('locknet_yearly')).toEqual({ ok: false, reason: 'error', message: ALREADY_MEMBER });
  });
});

describe('the shop on the web', () => {
  /** Just enough of an App for a product page: the profile, the billing, and a menu that records what is opened. */
  const shop = (member: boolean) => {
    const profile = newProfile(T0);
    if (member) profile.member = { plan: 'monthly', until: Date.now() + 10 * 86_400_000 };
    const { billing } = world(() => ({ status: 200, body: { ok: true, url: 'https://billing.stripe.com/p/session/x' } }));
    const opened: unknown[] = [];
    const app = { profile, billing, menu: { open: (p: unknown) => opened.push(p), back: () => {} } } as unknown as App;
    return { app, opened };
  };

  it('a member sees MANAGE MEMBERSHIP, never "Add more time", and it opens the portal', async () => {
    const { app, opened } = shop(true);
    const items = productPage(app, MEMBERSHIPS[1]).items();
    expect(items.map((i) => i.label)).toEqual(['Manage membership', 'Back']);
    items[0].act!();
    await vi.waitFor(() => expect(opened).toHaveLength(1));
    expect(membershipPage(app).body!(60).join('\n')).toContain('MANAGE MEMBERSHIP');
  });

  it('someone who is not a member orders as before', () => {
    const { app } = shop(false);
    expect(productPage(app, MEMBERSHIPS[0]).items().map((i) => i.label)).toEqual(['Order', 'Back']);
    // and other products are unaffected by a membership
    const shopMember = shop(true).app;
    expect(productPage(shopMember, productById('hints_10')!).items().map((i) => i.label)).toEqual(['Order', 'Back']);
  });
});

describe('deleting a LOCKNET account that still pays for a membership', () => {
  it('tells the player to cancel it with Manage membership first', () => {
    const line = explain(new LocknetError(409, 'active_subscription'));
    expect(line).toContain('CANCEL IT FIRST');
    expect(line).toContain('MANAGE MEMBERSHIP');
  });
});
