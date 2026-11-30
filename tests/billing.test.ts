// Real billing: NativeBilling (mocked store plugin), StripeBilling, the LOCKNET verify
// client (mocked fetch), channel selection and the store's own prices.

import { describe, it, expect, vi } from 'vitest';
import { newProfile } from '../src/profile';
import { isMember, hintTokens } from '../src/entitlements';
import {
  PreviewBilling, buy, displayPrice, loadPrices, memoryLedger, recoverPurchases, restorePurchases, setLivePrices,
} from '../src/billing';
import { NativeBilling, appleExpiry } from '../src/billing/native';
import type { NativePurchase, StorePlugin } from '../src/billing/nativePlugin';
import { StripeBilling, ORDERS_DOWN, type KeyValue } from '../src/billing/stripe';
import { NoBilling } from '../src/billing/none';
import { Verifier, sanitizeGrants } from '../src/billing/verify';
import { resolveChannel, sellsHere } from '../src/billing/channel';
import { selectBilling } from '../src/billing/index';
import { productById } from '../src/store';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 10, 29, 12, 0, 0);
const BASE = 'https://locknet.test';

// ── mocks ────────────────────────────────────────────────────────────────
type Reply = { status: number; body?: unknown } | Error;
/** A fetch that answers from a function and remembers every call. */
function mockFetch(answer: (url: string, init: RequestInit) => Reply) {
  const calls: { url: string; init: RequestInit; json: any }[] = [];
  const fn = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init, json: typeof init.body === 'string' ? JSON.parse(init.body) : null });
    const r = answer(url, init);
    if (r instanceof Error) throw r;
    return { status: r.status, json: async () => { if (r.body === undefined) throw new Error('no body'); return r.body; } } as Response;
  }) as unknown as typeof fetch;
  return { fn, calls };
}

const verifier = (f: typeof fetch, session: (() => { accountId: string; token: string } | null) | undefined = undefined) =>
  new Verifier({ baseUrl: BASE, fetch: f, session });

const ok = (grants: object, transactionId = 'srv-1') => ({ status: 200, body: { ok: true, grants, transactionId } });

interface PluginMock extends StorePlugin { events: string[]; finished: Parameters<StorePlugin['finish']>[0][] }

function mockPlugin(o: {
  buy?: Awaited<ReturnType<StorePlugin['buy']>> | Error;
  unfinished?: NativePurchase[];
  owned?: NativePurchase[];
  prices?: { id: string; price: string }[] | Error;
  events?: string[];
} = {}): PluginMock {
  const events = o.events ?? [];
  const m: PluginMock = {
    events,
    finished: [],
    products: vi.fn(async () => { if (o.prices instanceof Error) throw o.prices; return { products: o.prices ?? [] }; }),
    buy: vi.fn(async () => { if (o.buy instanceof Error) throw o.buy; return o.buy ?? { status: 'cancelled' as const }; }),
    unfinished: vi.fn(async () => ({ purchases: o.unfinished ?? [] })),
    finish: vi.fn(async (a) => { events.push(`finish:${a.id}:${a.consume ? 'consume' : 'ack'}`); m.finished.push(a); }),
    owned: vi.fn(async () => ({ purchases: o.owned ?? [] })),
    addListener: vi.fn(async () => ({ remove: async () => {} })),
  };
  return m;
}

const native = (plugin: StorePlugin | null, v: Verifier, ledger = memoryLedger(), platform: 'apple' | 'google' = 'apple') =>
  new NativeBilling({ plugin, platform, verifier: v, ledger, clock: () => T0 });

const bought = (id: string, n = 1): { status: 'purchased' } & NativePurchase => ({ status: 'purchased', id, token: `tok-${id}-${n}`, transactionId: `txn-${id}-${n}` });

// ── NativeBilling ────────────────────────────────────────────────────────
describe('NativeBilling purchase', () => {
  it('verifies with the server, applies the server grants and acknowledges the purchase', async () => {
    const f = mockFetch(() => ok({ owned: ['disk02'], member: null, tokens: 0 }, 'srv-disk02'));
    const plugin = mockPlugin({ buy: bought('disk02') });
    const ledger = memoryLedger();
    const p = newProfile(T0);
    const res = await buy(native(plugin, verifier(f.fn), ledger), p, 'disk02', T0);

    expect(res.ok).toBe(true);
    expect(p.owned).toContain('disk02');
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0].url).toBe(`${BASE}/v1/purchases/verify`);
    expect(f.calls[0].json).toEqual({ platform: 'apple', productId: 'disk02', transaction: 'tok-disk02-1' }); // not a hint pack: no claim to make
    expect(plugin.finished).toEqual([{ id: 'disk02', token: 'tok-disk02-1', transactionId: 'txn-disk02-1', consume: false }]);
    expect((await ledger.load())[0]).toMatchObject({ id: 'disk02', txn: 'txn-disk02-1' });
  });

  it('sends the signed-in account id with the verification', async () => {
    const f = mockFetch(() => ok({ owned: ['disk02'], member: null, tokens: 0 }));
    const v = verifier(f.fn, () => ({ accountId: 'acc-1', token: 'sess' }));
    await buy(native(mockPlugin({ buy: bought('disk02') }), v, memoryLedger(), 'google'), newProfile(T0), 'disk02', T0);
    expect(f.calls[0].json).toEqual({ platform: 'google', productId: 'disk02', transaction: 'tok-disk02-1', accountId: 'acc-1' });
  });

  it('a server 4xx shows an error, grants nothing and does not finish the purchase', async () => {
    const f = mockFetch(() => ({ status: 403, body: { ok: false, error: 'receipt is for another app' } }));
    const plugin = mockPlugin({ buy: bought('disk02') });
    const p = newProfile(T0);
    const res = await buy(native(plugin, verifier(f.fn)), p, 'disk02', T0);

    expect(res).toEqual({ ok: false, reason: 'rejected', message: 'receipt is for another app' });
    expect(p.owned).not.toContain('disk02');
    expect(plugin.finish).not.toHaveBeenCalled();
  });

  it('grants nothing for a server 200 that is not valid grants (unreadable reply counts as unreachable)', () => {
    expect(sanitizeGrants({ owned: 'disk02' })).toBeNull();
    expect(sanitizeGrants({ owned: [], member: { plan: 'weekly', until: 1 } })).toBeNull();
    expect(sanitizeGrants({ owned: ['disk02', 'nonsense'], member: null, tokens: -5 })).toEqual({ owned: ['disk02'], member: null, tokens: 0 });
  });

  it('server unreachable: grants from the store transaction, marks the receipt unverified, warns', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const f = mockFetch(() => new Error('offline'));
    const plugin = mockPlugin({ buy: bought('disk02') });
    const ledger = memoryLedger();
    const p = newProfile(T0);
    const b = native(plugin, verifier(f.fn), ledger);
    const res = await buy(b, p, 'disk02', T0);

    expect(res.ok).toBe(true);
    expect(res.ok && res.receipt.unverified).toBe(true);
    expect(p.owned).toContain('disk02');
    expect(plugin.finish).toHaveBeenCalledTimes(1);
    expect((await ledger.load())[0].unverified).toBe(true);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('no VITE_LOCKNET_URL at all: also granted locally and unverified', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const f = mockFetch(() => { throw new Error('must not be called'); });
    const p = newProfile(T0);
    const res = await buy(native(mockPlugin({ buy: bought('disk02') }), new Verifier({ baseUrl: '', fetch: f.fn })), p, 'disk02', T0);
    expect(res.ok && res.receipt.unverified).toBe(true);
    expect(p.owned).toContain('disk02');
    expect(f.calls).toHaveLength(0);
    warn.mockRestore();
  });

  it('a hint pack is consumed only after the tokens are granted and saved', async () => {
    const events: string[] = [];
    const f = mockFetch(() => ok({ owned: [], member: null, tokens: 10 }, 'srv-h10'));
    const plugin = mockPlugin({ buy: bought('hints_10'), events });
    const p = newProfile(T0);
    const before = p.tokens.paid;
    await buy(native(plugin, verifier(f.fn)), p, 'hints_10', T0, () => events.push(`save:paid=${p.tokens.paid}`));

    expect(p.tokens.paid).toBe(before + 10);
    expect(events).toEqual([`save:paid=${before + 10}`, 'finish:hints_10:consume']);
  });

  it('the same transaction coming back (the app died before finishing) does not grant tokens twice', async () => {
    const f = mockFetch(() => ok({ owned: [], member: null, tokens: 10 }));
    const purchase: NativePurchase = { id: 'hints_10', token: 'tok', transactionId: 'txn-same' };
    const ledger = memoryLedger();
    const p = newProfile(T0);
    const first = native(mockPlugin({ buy: { status: 'purchased', ...purchase } }), verifier(f.fn), ledger);
    await buy(first, p, 'hints_10', T0);
    expect(p.tokens.paid).toBe(10);

    // Next launch: the store still lists it as unfinished.
    const second = native(mockPlugin({ unfinished: [purchase] }), verifier(f.fn), ledger);
    const got = await recoverPurchases(second, p, T0);
    expect(got).toEqual(['hints_10']);
    expect(p.tokens.paid).toBe(10);
  });

  it('subscription: the end date comes from the verified expiry, not +30 days', async () => {
    const until = T0 + 17 * DAY + 123_456;
    const f = mockFetch(() => ok({ owned: [], member: { plan: 'monthly', until }, tokens: 0 }));
    const p = newProfile(T0);
    await buy(native(mockPlugin({ buy: bought('locknet_monthly') }), verifier(f.fn)), p, 'locknet_monthly', T0);
    expect(p.member).toEqual({ plan: 'monthly', until });
    expect(isMember(p, T0)).toBe(true);
    expect(p.member!.until).not.toBe(T0 + 30 * DAY);
  });

  it('subscription type is requested from the store', async () => {
    const plugin = mockPlugin({ buy: { status: 'cancelled' } });
    await native(plugin, verifier(mockFetch(() => ok({ owned: [], member: null, tokens: 0 })).fn)).purchase('locknet_yearly');
    expect(plugin.buy).toHaveBeenCalledWith({ id: 'locknet_yearly', type: 'subs' });
    await native(plugin, verifier(mockFetch(() => ok({ owned: [], member: null, tokens: 0 })).fn)).purchase('disk02');
    expect(plugin.buy).toHaveBeenLastCalledWith({ id: 'disk02', type: 'inapp' });
  });

  it('user cancel and pending are reported, nothing is granted or finished', async () => {
    const p = newProfile(T0);
    const c = mockPlugin({ buy: { status: 'cancelled' } });
    expect(await buy(native(c, verifier(mockFetch(() => ({ status: 500 })).fn)), p, 'disk02', T0)).toEqual({ ok: false, reason: 'cancelled' });
    const pend = mockPlugin({ buy: { status: 'pending' } });
    expect(await buy(native(pend, verifier(mockFetch(() => ({ status: 500 })).fn)), p, 'disk02', T0)).toEqual({ ok: false, reason: 'pending' });
    expect(p.owned).not.toContain('disk02');
    expect(c.finish).not.toHaveBeenCalled();
    expect(pend.finish).not.toHaveBeenCalled();
  });

  it('a plugin error is reported as an error with its message', async () => {
    const res = await native(mockPlugin({ buy: new Error('Google Play: BILLING_UNAVAILABLE') }), verifier(mockFetch(() => ({ status: 500 })).fn)).purchase('disk02');
    expect(res).toEqual({ ok: false, reason: 'error', message: 'Google Play: BILLING_UNAVAILABLE' });
  });

  it('no plugin (a browser) and unknown or coming-soon products are refused', async () => {
    const v = verifier(mockFetch(() => ({ status: 500 })).fn);
    expect((await native(null, v).purchase('disk02'))).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(await native(mockPlugin(), v).purchase('nope')).toEqual({ ok: false, reason: 'unknown-product' });
    expect(await native(mockPlugin(), v).purchase('disk04')).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('Google "already owned": delivers the earlier unfinished purchase', async () => {
    const held: NativePurchase = { id: 'disk02', token: 'old-tok', transactionId: 'old-txn' };
    const f = mockFetch(() => ok({ owned: ['disk02'], member: null, tokens: 0 }));
    const p = newProfile(T0);
    const res = await buy(native(mockPlugin({ buy: { status: 'owned' }, unfinished: [held] }), verifier(f.fn), memoryLedger(), 'google'), p, 'disk02', T0);
    expect(res.ok).toBe(true);
    expect(p.owned).toContain('disk02');
    expect(f.calls[0].json.transaction).toBe('old-tok');
  });
});

describe('NativeBilling recover (pending, interrupted and approved-later purchases)', () => {
  it('delivers unfinished purchases and skips pending ones', async () => {
    const f = mockFetch((_u, init) => ok({ owned: [JSON.parse(init.body as string).productId], member: null, tokens: 0 }));
    const plugin = mockPlugin({ unfinished: [
      { id: 'disk02', token: 'a', transactionId: 't-a' },
      { id: 'disk03', token: 'b', transactionId: 't-b', pending: true },
    ] });
    const p = newProfile(T0);
    const got = await recoverPurchases(native(plugin, verifier(f.fn)), p, T0);
    expect(got).toEqual(['disk02']);
    expect(p.owned).toContain('disk02');
    expect(p.owned).not.toContain('disk03');
    expect(plugin.finished.map((x) => x.id)).toEqual(['disk02']);
  });

  it('a purchase the server refuses stays with the store and grants nothing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const f = mockFetch(() => ({ status: 400, body: { ok: false, error: 'refunded' } }));
    const plugin = mockPlugin({ unfinished: [{ id: 'disk02', token: 'a', transactionId: 't-a' }] });
    const p = newProfile(T0);
    expect(await recoverPurchases(native(plugin, verifier(f.fn)), p, T0)).toEqual([]);
    expect(p.owned).not.toContain('disk02');
    expect(plugin.finish).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('NativeBilling restore', () => {
  const jws = (payload: object) => `h.${btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.s`;

  it('verifies each owned item with the server and merges the grants; consumables are skipped', async () => {
    const until = T0 + 20 * DAY;
    const f = mockFetch((_u, init) => {
      const id = JSON.parse(init.body as string).productId as string;
      return id === 'locknet_yearly' ? ok({ owned: [], member: { plan: 'yearly', until }, tokens: 0 }) : ok({ owned: [id], member: null, tokens: 0 });
    });
    const plugin = mockPlugin({ owned: [
      { id: 'disk02', token: 'a', transactionId: '1' },
      { id: 'boxset', token: 'b', transactionId: '2' },
      { id: 'locknet_yearly', token: 'c', transactionId: '3' },
      { id: 'hints_10', token: 'd', transactionId: '4' },
    ] });
    const p = newProfile(T0);
    const added = await restorePurchases(native(plugin, verifier(f.fn)), p, T0);

    expect(plugin.owned).toHaveBeenCalledWith({ sync: true });
    expect(f.calls.map((c) => c.json.productId)).toEqual(['disk02', 'boxset', 'locknet_yearly']);
    expect(p.owned).toEqual(expect.arrayContaining(['disk02', 'boxset']));
    expect(p.member).toEqual({ plan: 'yearly', until });
    expect(added).toContain('locknet_yearly');
    expect(p.tokens.paid).toBe(0);
  });

  it('a server-rejected item is skipped, the rest still restored', async () => {
    const f = mockFetch((_u, init) => (JSON.parse(init.body as string).productId === 'disk02' ? { status: 400, body: { ok: false, error: 'bad' } } : ok({ owned: ['disk03'], member: null, tokens: 0 })));
    const plugin = mockPlugin({ owned: [{ id: 'disk02', token: 'a', transactionId: '1' }, { id: 'disk03', token: 'b', transactionId: '2' }] });
    const p = newProfile(T0);
    await restorePurchases(native(plugin, verifier(f.fn)), p, T0);
    expect(p.owned).toContain('disk03');
    expect(p.owned).not.toContain('disk02');
  });

  it('server unreachable: restores non-consumables from the store; a subscription only with Apple\'s own expiry', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const f = mockFetch(() => new Error('offline'));
    const until = T0 + 10 * DAY;
    const plugin = mockPlugin({ owned: [
      { id: 'boxset', token: 'x', transactionId: '1' },
      { id: 'locknet_monthly', token: jws({ expiresDate: until }), transactionId: '2' },
    ] });
    const p = newProfile(T0);
    await restorePurchases(native(plugin, verifier(f.fn)), p, T0);
    expect(p.owned).toContain('boxset');
    expect(p.owned).toContain('disk02');
    expect(p.member).toEqual({ plan: 'monthly', until });
    warn.mockRestore();
  });

  it('Google subscription cannot be restored offline (no expiry known): no free membership', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const plugin = mockPlugin({ owned: [{ id: 'locknet_monthly', token: 'g', transactionId: '1' }] });
    const p = newProfile(T0);
    await restorePurchases(native(plugin, new Verifier({ baseUrl: '' }), memoryLedger(), 'google'), p, T0);
    expect(p.member).toBeNull();
    warn.mockRestore();
  });

  it('a signed-in account\'s entitlements are merged in (GET with the bearer token)', async () => {
    const f = mockFetch(() => ({ status: 200, body: { grants: { owned: ['pack01'], member: null, tokens: 99 } } }));
    const v = verifier(f.fn, () => ({ accountId: 'acc 1', token: 'sess-token' }));
    const p = newProfile(T0);
    await restorePurchases(native(mockPlugin(), v), p, T0);
    expect(f.calls[0].url).toBe(`${BASE}/v1/entitlements?accountId=acc%201`);
    expect((f.calls[0].init.headers as Record<string, string>).authorization).toBe('Bearer sess-token');
    expect(p.owned).toContain('pack01');
    expect(p.tokens.paid).toBe(0); // restore never adds tokens
  });

  it('a store error on restore is thrown so the shop can say so', async () => {
    const plugin = mockPlugin();
    (plugin.owned as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('The App Store couldn\'t restore your purchases.'));
    await expect(native(plugin, new Verifier({ baseUrl: '' })).restore(T0)).rejects.toThrow(/couldn't restore/);
  });

  it('reads the expiry out of an Apple signed transaction', () => {
    expect(appleExpiry(jws({ expiresDate: 1234 }))).toBe(1234);
    expect(appleExpiry('garbage')).toBeNull();
  });
});

describe('store prices', () => {
  it('shows the store\'s localized price once loaded, and the catalog price before and when missing', async () => {
    setLivePrices({});
    const disk = productById('disk02')!;
    expect(displayPrice(disk)).toBe('£2.99');
    const plugin = mockPlugin({ prices: [{ id: 'disk02', price: '2,99 €' }, { id: 'locknet_monthly', price: '1,99 €' }, { id: 'zzz', price: '1' }] });
    await loadPrices(native(plugin, new Verifier({ baseUrl: '' })));
    expect(displayPrice(disk)).toBe('2,99 €');
    expect(displayPrice(productById('locknet_monthly')!)).toBe('1,99 €');
    expect(displayPrice(productById('disk03')!)).toBe('£2.99');   // the store did not list it
    // in-app and subscription ids are asked for separately; free and unreleased products are not
    const asked = (plugin.products as ReturnType<typeof vi.fn>).mock.calls[0][0] as { inapp: string[]; subs: string[] };
    expect(asked.subs.sort()).toEqual(['locknet_monthly', 'locknet_yearly']);
    expect(asked.inapp).toContain('disk02');
    expect(asked.inapp).not.toContain('disk01');
    expect(asked.inapp).not.toContain('disk04');
    setLivePrices({});
  });

  it('a failure loading prices keeps the catalog prices', async () => {
    setLivePrices({});
    await loadPrices(native(mockPlugin({ prices: new Error('no store') }), new Verifier({ baseUrl: '' })));
    expect(displayPrice(productById('pack01')!)).toBe('£3.99');
  });
});

// ── StripeBilling ────────────────────────────────────────────────────────
const memKv = (): KeyValue & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, get: async (k) => data.get(k) ?? null, set: (k, v) => { data.set(k, v); }, remove: (k) => { data.delete(k); } };
};

const stripe = (f: typeof fetch, extra: { base?: string; ledger?: ReturnType<typeof memoryLedger>; kv?: ReturnType<typeof memKv>; redirect?: (u: string) => void } = {}) =>
  new StripeBilling({
    verifier: new Verifier({ baseUrl: extra.base ?? BASE, fetch: f }),
    ledger: extra.ledger ?? memoryLedger(),
    kv: extra.kv ?? memKv(),
    returnUrl: () => 'https://doscape.test/play',
    redirect: extra.redirect ?? (() => {}),
    clock: () => T0,
  });

describe('StripeBilling', () => {
  it('asks the server for a Checkout Session and redirects to the url it returns', async () => {
    const f = mockFetch(() => ({ status: 200, body: { url: 'https://checkout.stripe.com/c/pay/abc' } }));
    const redirect = vi.fn();
    const kv = memKv();
    const res = await stripe(f.fn, { redirect, kv }).purchase('disk02');
    expect(res).toEqual({ ok: false, reason: 'redirecting' });
    expect(f.calls[0].url).toBe(`${BASE}/v1/stripe/checkout`);
    expect(f.calls[0].json).toEqual({ productId: 'disk02', returnUrl: 'https://doscape.test/play' });
    expect(redirect).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/abc');
    expect(JSON.parse(kv.data.get('doscape.stripe.pending.v1')!).productId).toBe('disk02');
  });

  it('refuses to send the player to an unsafe address', async () => {
    const redirect = vi.fn();
    const res = await stripe(mockFetch(() => ({ status: 200, body: { url: 'javascript:alert(1)' } })).fn, { redirect }).purchase('disk02');
    expect(res).toMatchObject({ ok: false, reason: 'error' });
    expect(redirect).not.toHaveBeenCalled();
  });

  it('with no server configured, or an unreachable one, online orders are down', async () => {
    const none = await stripe(mockFetch(() => { throw new Error('x'); }).fn, { base: '' }).purchase('disk02');
    expect(none).toEqual({ ok: false, reason: 'unavailable', message: ORDERS_DOWN });
    const down = await stripe(mockFetch(() => new Error('offline')).fn).purchase('disk02');
    expect(down).toEqual({ ok: false, reason: 'unavailable', message: ORDERS_DOWN });
    const err = await stripe(mockFetch(() => ({ status: 503 })).fn).purchase('disk02');
    expect(err).toEqual({ ok: false, reason: 'unavailable', message: ORDERS_DOWN });
  });

  it('a server 4xx on checkout shows its message', async () => {
    const res = await stripe(mockFetch(() => ({ status: 400, body: { ok: false, error: 'not for sale' } })).fn).purchase('disk02');
    expect(res).toEqual({ ok: false, reason: 'error', message: 'NOT FOR SALE' });
  });

  it('the return URL is verified with the server and delivers the grants; commit writes the receipt and a reload grants nothing more', async () => {
    const f = mockFetch(() => ok({ owned: [], member: null, tokens: 50 }, 'cs_123'));
    const kv = memKv();
    kv.data.set('doscape.stripe.pending.v1', JSON.stringify({ productId: 'hints_50' }));
    const ledger = memoryLedger();
    const b = stripe(f.fn, { kv, ledger });
    const r = await b.handleReturn('?checkout=success&session_id=cs_123');

    expect(r).toMatchObject({ status: 'delivered', productId: 'hints_50' });
    expect(f.calls[0].json).toEqual({ platform: 'stripe', productId: 'hints_50', transaction: 'cs_123', claimId: expect.stringMatching(/^[0-9a-f]{32}$/) });
    if (r?.status !== 'delivered') throw new Error();
    expect(r.grants.tokens).toBe(50);
    expect(await ledger.load()).toHaveLength(0);       // not until the profile is saved
    await r.commit();
    expect((await ledger.load())[0]).toMatchObject({ id: 'hints_50', txn: 'cs_123' });
    expect(kv.data.has('doscape.stripe.pending.v1')).toBe(false);

    const again = await b.handleReturn('?checkout=success&session_id=cs_123');
    expect(again).toMatchObject({ status: 'delivered' });
    expect(again?.status === 'delivered' && again.grants.tokens).toBe(0);
    expect(f.calls).toHaveLength(1);                   // not even asked again
  });

  it('applying the delivered grants puts the goods in the profile', async () => {
    const until = T0 + 365 * DAY;
    const f = mockFetch(() => ok({ owned: [], member: { plan: 'yearly', until }, tokens: 0 }, 'cs_y'));
    const r = await stripe(f.fn).handleReturn('?checkout=success&session_id=cs_y&product=locknet_yearly');
    expect(f.calls[0].json.productId).toBe('locknet_yearly');
    if (r?.status !== 'delivered') throw new Error();
    const { applyGrants } = await import('../src/entitlements');
    const p = newProfile(T0);
    applyGrants(p, r.grants, T0);
    expect(p.member).toEqual({ plan: 'yearly', until });
  });

  it('cancel, no session, unknown order, server 4xx and server down are each handled', async () => {
    const f = mockFetch(() => ({ status: 400, body: { ok: false, error: 'session not paid' } }));
    const b = stripe(f.fn);
    expect(await b.handleReturn('?checkout=cancel')).toEqual({ status: 'cancelled' });
    expect(await b.handleReturn('?other=1')).toBeNull();
    expect(await b.handleReturn('')).toBeNull();
    expect(await b.handleReturn('?checkout=success')).toMatchObject({ status: 'error', retry: false });
    expect(await b.handleReturn('?checkout=success&session_id=cs_1')).toMatchObject({ status: 'error', retry: false }); // nothing pending: unknown product
    expect(await b.handleReturn('?checkout=success&session_id=cs_1&product=disk02')).toEqual({ status: 'error', message: 'SESSION NOT PAID', retry: false });

    const down = stripe(mockFetch(() => new Error('offline')).fn);
    expect(await down.handleReturn('?checkout=success&session_id=cs_2&product=disk02')).toMatchObject({ status: 'error', retry: true });
    const none = stripe(mockFetch(() => ok({})).fn, { base: '' });
    expect(await none.handleReturn('?checkout=success&session_id=cs_2&product=disk02')).toEqual({ status: 'error', message: ORDERS_DOWN, retry: true });
  });

  it('restore asks the server only when signed in', async () => {
    const f = mockFetch(() => ({ status: 200, body: { ok: true, grants: { owned: ['disk02'], member: null, tokens: 0 } } }));
    const signedOut = stripe(f.fn);
    expect(await signedOut.restore()).toEqual({ owned: [], member: null });
    expect(f.calls).toHaveLength(0);
    const signedIn = new StripeBilling({ verifier: new Verifier({ baseUrl: BASE, fetch: f.fn, session: () => ({ accountId: 'a', token: 't' }) }), ledger: memoryLedger(), kv: memKv(), returnUrl: () => '', redirect: () => {} });
    expect(await signedIn.restore()).toEqual({ owned: ['disk02'], member: null });
  });
});

// ── channels ─────────────────────────────────────────────────────────────
describe('channel selection', () => {
  it('the phone apps pick their platform whatever VITE_CHANNEL says; elsewhere VITE_CHANNEL, default web', () => {
    expect(resolveChannel('web', 'ios')).toBe('ios');
    expect(resolveChannel(undefined, 'android')).toBe('android');
    expect(resolveChannel('steam', 'web')).toBe('steam');
    expect(resolveChannel('ITCH', 'web')).toBe('itch');
    expect(resolveChannel('playstation', 'web')).toBe('web');
    expect(resolveChannel(undefined, 'web')).toBe('web');
  });

  it('chooses the billing for the channel', () => {
    const ledger = memoryLedger();
    const v = new Verifier({ baseUrl: BASE, fetch: mockFetch(() => ({ status: 500 })).fn });
    expect(selectBilling({ channel: 'ios', ledger, verifier: v, plugin: null }).kind).toBe('native');
    expect(selectBilling({ channel: 'android', ledger, verifier: v, plugin: null }).kind).toBe('native');
    expect(selectBilling({ channel: 'web', ledger, verifier: v, kv: memKv() }).kind).toBe('stripe');
    expect(selectBilling({ channel: 'steam', ledger, verifier: v }).kind).toBe('none');
    expect(selectBilling({ channel: 'itch', ledger, verifier: v }).kind).toBe('none');
    expect(selectBilling({ channel: 'web', ledger, verifier: v, preview: true })).toBeInstanceOf(PreviewBilling);
    expect(selectBilling({ channel: 'ios', ledger, verifier: v, preview: true })).toBeInstanceOf(PreviewBilling);
  });

  it('hint packs are sold on web and phones, not on Steam or itch', () => {
    const hints = productById('hints_10')!;
    for (const c of ['web', 'ios', 'android']) expect(sellsHere(hints, c)).toBe(true);
    for (const c of ['steam', 'itch']) expect(sellsHere(hints, c)).toBe(false);
    expect(sellsHere(productById('disk02')!, 'steam')).toBe(true);
  });

  it('NoBilling sells nothing and says where to buy', async () => {
    const steam = new NoBilling('steam');
    expect(await steam.purchase('disk02')).toEqual({ ok: false, reason: 'unavailable', message: 'BUY ON THE STEAM PAGE' });
    expect(await new NoBilling('itch').purchase('disk02')).toMatchObject({ message: 'BUY ON THE ITCH.IO PAGE' });
    expect(await steam.restore()).toEqual({ owned: [], member: null });
    const p = newProfile(T0);
    await buy(steam, p, 'disk02', T0);
    expect(p.owned).not.toContain('disk02');
    expect(hintTokens(p, T0)).toBe(3);
  });
});

describe('LOCKNET login on purchase checks', () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ ok: true, grants: { owned: [], member: null, tokens: 10 }, transactionId: 't1', url: 'https://checkout.stripe.com/x' }), { status: 200 });
  }) as unknown as typeof fetch;

  it('sends the login as a Bearer token, and the claim id it was given: it never makes one up from the receipt', async () => {
    calls.length = 0;
    const v = new Verifier({ baseUrl: 'https://ln.test', fetch: f, session: () => ({ accountId: 'acc1', token: 'tok1' }) });
    await v.verifyPurchase({ platform: 'google', productId: 'hints_10', transaction: 'purchase-token-1', claimId: 'claim-from-the-ledger-1' });
    await v.verifyPurchase({ platform: 'google', productId: 'hints_10', transaction: 'purchase-token-1' });
    const [a, b] = calls.map((c) => ({ h: c.init.headers as Record<string, string>, body: JSON.parse(String(c.init.body)) }));
    expect(a.h.authorization).toBe('Bearer tok1');
    expect(a.body.accountId).toBe('acc1');
    expect(a.body.claimId).toBe('claim-from-the-ledger-1');
    expect(b.body.claimId).toBeUndefined(); // nothing derived from the transaction: anyone with the receipt could derive it too
    await v.createCheckout('disk02', 'https://game.test/');
    expect((calls[2].init.headers as Record<string, string>).authorization).toBe('Bearer tok1');
  });

  it('sends no login when nobody is signed in', async () => {
    calls.length = 0;
    const v = new Verifier({ baseUrl: 'https://ln.test', fetch: f, session: () => null });
    await v.verifyPurchase({ platform: 'apple', productId: 'disk02', transaction: 'jws' });
    expect((calls[0].init.headers as Record<string, string>).authorization).toBeUndefined();
    expect(JSON.parse(String(calls[0].init.body)).accountId).toBeUndefined();
  });
});
