// The Stripe return contract between the two halves: the address the SERVER gives Stripe
// (server/src/returnUrls.ts, used by POST /v1/stripe/checkout) and the parser in the GAME
// (StripeBilling.handleReturn). They were once written apart and did not meet: the server sent
// ?locknet_session=... and the game waited for ?checkout=success&session_id=..., so a player who paid
// came back to a game that did not notice. These tests feed the server's real addresses to the game's real parser.

import { describe, it, expect } from 'vitest';
import { checkoutReturnUrls, SESSION_TEMPLATE } from '../server/src/returnUrls';
import { memoryLedger } from '../src/billing';
import { StripeBilling, type KeyValue } from '../src/billing/stripe';
import { Verifier } from '../src/billing/verify';

const SESSION = 'cs_test_a1B2c3D4e5F6g7H8';

const memKv = (): KeyValue & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, get: async (k) => data.get(k) ?? null, set: (k, v) => { data.set(k, v); }, remove: (k) => { data.delete(k); } };
};

/** What Stripe does with the success address: it fills in the session id and redirects. The game sees the query. */
const afterStripe = (successUrl: string, sessionId = SESSION): string => new URL(successUrl.replace(SESSION_TEMPLATE, sessionId)).search;

function game(answer: (body: Record<string, unknown>) => Record<string, unknown> | number = () => ({ owned: [], member: null, tokens: 10 })) {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    calls.push({ url, body });
    const a = answer(body);
    if (typeof a === 'number') return { status: a, json: async () => ({ ok: false, error: 'no' }) } as Response;
    return { status: 200, json: async () => ({ ok: true, grants: a, transactionId: String(body.transaction) }) } as Response;
  }) as unknown as typeof fetch;
  const kv = memKv();
  const ledger = memoryLedger();
  const billing = new StripeBilling({
    verifier: new Verifier({ baseUrl: 'https://locknet.test', fetch: f }),
    ledger, kv, returnUrl: () => 'https://play.test/shop', redirect: () => {}, clock: () => 1,
  });
  return { billing, calls, kv, ledger };
}

describe('the server\'s Stripe return addresses, read by the game', () => {
  it('the success address brings the player back to a delivered order for the right product and session', async () => {
    const { success } = checkoutReturnUrls(new URL('https://play.test/shop'), 'hints_10');
    expect(success).toContain(SESSION_TEMPLATE); // Stripe needs the braces as they are
    const { billing, calls } = game();
    const r = await billing.handleReturn(afterStripe(success));
    expect(r).toMatchObject({ status: 'delivered', productId: 'hints_10' });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://locknet.test/v1/purchases/verify');
    expect(calls[0].body).toMatchObject({ platform: 'stripe', productId: 'hints_10', transaction: SESSION });
    if (r?.status === 'delivered') expect(r.grants.tokens).toBe(10);
  });

  it('works for every product, and for a page that already has a query and a fragment', async () => {
    for (const productId of ['disk02', 'locknet_yearly', 'boxset']) {
      const { success } = checkoutReturnUrls(new URL('https://play.test/play?lang=en#top'), productId);
      const { billing, calls } = game(() => ({ owned: [], member: null, tokens: 0 }));
      expect(await billing.handleReturn(afterStripe(success)), productId).toMatchObject({ status: 'delivered', productId });
      expect(calls[0].body.transaction).toBe(SESSION);
    }
  });

  it('the product comes from the address itself, so a return in a fresh tab (nothing pending in storage) still delivers', async () => {
    const { success } = checkoutReturnUrls(new URL('https://play.test/shop'), 'disk03');
    const { billing, kv } = game();
    expect(kv.data.size).toBe(0);
    expect(await billing.handleReturn(afterStripe(success))).toMatchObject({ status: 'delivered', productId: 'disk03' });
  });

  it('the cancel address is read as a cancelled order, and clears what was pending', async () => {
    const { cancel } = checkoutReturnUrls(new URL('https://play.test/shop?lang=en'), 'hints_10');
    const { billing, kv, calls } = game();
    kv.data.set('doscape.stripe.pending.v1', JSON.stringify({ productId: 'hints_10' }));
    expect(await billing.handleReturn(new URL(cancel).search)).toEqual({ status: 'cancelled' });
    expect(kv.data.has('doscape.stripe.pending.v1')).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('a session id Stripe put there is verified as itself: a tampered product is refused by the server, not trusted by the game', async () => {
    const { success } = checkoutReturnUrls(new URL('https://play.test/shop'), 'disk02');
    const tampered = afterStripe(success).replace('product=disk02', 'product=boxset');
    const { billing, calls } = game(() => 400);
    expect(await billing.handleReturn(tampered)).toMatchObject({ status: 'error', retry: false });
    expect(calls[0].body.productId).toBe('boxset'); // the server compares it with the session's own product and says no
  });

  it('an address from before the fix (?locknet_session=) is not a return: this is the failure the contract prevents', async () => {
    const { billing, calls } = game();
    expect(await billing.handleReturn(`?locknet_session=${SESSION}`)).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('replaces keys the page already has instead of sending them twice', () => {
    const { success, cancel } = checkoutReturnUrls(new URL('https://play.test/shop?checkout=success&session_id=cs_test_old&product=x&keep=1'), 'disk02');
    expect(success).toBe(`https://play.test/shop?keep=1&checkout=success&product=disk02&session_id=${SESSION_TEMPLATE}`);
    expect(cancel).toBe('https://play.test/shop?keep=1&checkout=cancel');
  });
});
