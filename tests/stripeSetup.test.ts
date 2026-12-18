// scripts/stripe-setup.ts: the plan it builds from the catalog and from what Stripe already has. Pure functions and a fake
// Stripe: nothing here touches the network or a key.

import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { ALL_PRODUCTS } from '../src/catalog';
import { checkoutForm, termsUrl } from '../server/src/checkoutParams';
import {
  applyPlan, buildPlan, checkKey, desiredPortal, desiredProducts, encodeForm, main, parseArgs, parsePence, portalMatches, runCheck, sameUrl, Stripe, webhookUrl,
  PORTAL_TAG, WEBHOOK_EVENTS, type Action, type Desired, type ExistingPortal, type ExistingPrice, type ExistingProduct, type StripeState,
} from '../scripts/stripe-setup';

const empty = (): StripeState => ({ products: {}, prices: {}, webhooks: [], portals: [] });
const { planned } = desiredProducts(ALL_PRODUCTS);
const byId = (id: string) => planned.find((d) => d.id === id)!;
const WH = { url: 'https://locknet.test/v1/stripe/webhook', events: WEBHOOK_EVENTS, description: 'x' };

/** A Stripe account that already has exactly what the plan asks for. */
function settled(): StripeState {
  const s = empty();
  for (const d of planned) {
    s.products[d.id] = { id: d.stripeId, active: true, name: d.name, description: d.description, tax_code: d.taxCode, metadata: { product_id: d.id, app: 'doscape' } } satisfies ExistingProduct;
    s.prices[d.id] = {
      id: `price_${d.id}`, active: true, product: d.stripeId, unit_amount: d.amount, currency: 'gbp', tax_behavior: 'inclusive', lookup_key: d.stripeId, metadata: { product_id: d.id, app: 'doscape' },
      recurring: d.interval ? { interval: d.interval, interval_count: 1 } : null,
    } satisfies ExistingPrice;
  }
  return s;
}
const settledPortal = (): ExistingPortal => {
  const p = desiredPortal('https://playdoscape.com').params as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  return { id: 'bpc_1', active: true, metadata: { managed_by: PORTAL_TAG }, features: p.features, business_profile: p.business_profile, default_return_url: p.default_return_url };
};

describe('the products to create', () => {
  it('are the sellable ones from the game\'s catalog: not the free disk, and not the "soon" ones', () => {
    const ids = planned.map((d) => d.id);
    expect(ids).not.toContain('disk01');
    for (const soon of ['disk03', 'disk04', 'disk05', 'pack02']) expect(ids).not.toContain(soon);
    for (const id of ['disk02', 'pack01', 'boxset', 'hints_10', 'hints_50', 'locknet_monthly', 'locknet_yearly', 'theme_plasma', 'retro_pack', 'supporter']) expect(ids).toContain(id);
    // every product that is on sale in the game is in the plan
    expect(ids.sort()).toEqual(ALL_PRODUCTS.filter((p) => p.status === 'sale').map((p) => p.id).sort());
  });

  it('--all adds the "soon" ones, and still never the free one', () => {
    const all = desiredProducts(ALL_PRODUCTS, { all: true });
    expect(all.planned.map((d) => d.id)).toEqual(expect.arrayContaining(['disk03', 'disk04', 'disk05', 'pack02']));
    expect(all.planned.map((d) => d.id)).not.toContain('disk01');
    expect(all.skipped).toEqual([{ id: 'disk01', reason: 'free' }]);
  });

  it('take their price from the catalog, in pence, with memberships recurring', () => {
    expect(byId('disk02').amount).toBe(299);
    expect(byId('hints_10').amount).toBe(149);
    expect(byId('boxset').amount).toBe(999);
    expect(byId('locknet_monthly')).toMatchObject({ amount: 199, interval: 'month' });
    expect(byId('locknet_yearly')).toMatchObject({ amount: 1499, interval: 'year' });
    expect(planned.filter((d) => d.interval).map((d) => d.id)).toEqual(['locknet_monthly', 'locknet_yearly']);
  });

  it('refuse a price they cannot read, and a membership length they cannot bill', () => {
    expect(() => parsePence('FREE')).toThrow(/cannot read/);
    expect(() => parsePence('£2')).toThrow(/cannot read/);
    expect(() => parsePence('£0.10')).toThrow(/minimum/);
    expect(parsePence('£14.99')).toBe(1499);
    const odd = { ...ALL_PRODUCTS.find((p) => p.id === 'locknet_monthly')!, days: 90 };
    expect(() => desiredProducts([odd])).toThrow(/30 \(monthly\) and 365/);
  });
});

describe('the plan for an empty Stripe account', () => {
  const plan = buildPlan({ desired: planned, state: empty(), webhook: WH, portal: desiredPortal('https://playdoscape.com') });
  const of = (kind: Action['kind']) => plan.filter((a) => a.kind === kind);

  it('makes a product (named by the product id) and a GBP price with the lookup key for each, product first', () => {
    expect(of('create_product')).toHaveLength(planned.length);
    expect(of('create_price')).toHaveLength(planned.length);
    const hints = plan.filter((a) => 'id' in a && a.id === 'hints_10');
    expect(hints.map((a) => a.kind)).toEqual(['create_product', 'create_price']);
    // Namespaced ids, and every object marked as ours: the Worker looks neither up by Stripe product id nor by lookup key (STRIPE_PRICES + metadata).
    expect(hints[0]).toMatchObject({ params: { id: 'doscape_hints_10', tax_code: 'txcd_10201000', metadata: { product_id: 'hints_10', app: 'doscape' } } });
    expect(hints[1]).toMatchObject({ params: { product: 'doscape_hints_10', currency: 'gbp', unit_amount: 149, tax_behavior: 'inclusive', lookup_key: 'doscape_hints_10', metadata: { product_id: 'hints_10', app: 'doscape' } } });
    expect((hints[1] as any).params.recurring).toBeUndefined(); // eslint-disable-line @typescript-eslint/no-explicit-any
  });

  it('bills the memberships monthly and yearly, with the subscription tax code', () => {
    const price = (id: string) => of('create_price').find((a) => (a as any).id === id) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(price('locknet_monthly').params.recurring).toEqual({ interval: 'month' });
    expect(price('locknet_yearly').params.recurring).toEqual({ interval: 'year' });
    const prod = of('create_product').find((a) => (a as any).id === 'locknet_yearly') as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(prod.params.tax_code).toBe('txcd_10201002');
  });

  it('registers the webhook with every event the server handles, and the portal', () => {
    expect(of('create_webhook')).toHaveLength(1);
    expect((of('create_webhook')[0] as any).params.enabled_events).toEqual([...WEBHOOK_EVENTS]); // eslint-disable-line @typescript-eslint/no-explicit-any
    for (const e of ['checkout.session.completed', 'invoice.paid', 'customer.subscription.updated', 'customer.subscription.deleted', 'charge.refunded']) expect(WEBHOOK_EVENTS).toContain(e);
    expect(of('create_portal')).toHaveLength(1);
    const f = (of('create_portal')[0] as any).params.features; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(f.subscription_cancel.enabled).toBe(true);
    expect(f.subscription_update.enabled).toBe(false);
  });
});

describe('running it again', () => {
  it('changes nothing when Stripe already matches', () => {
    const s = settled();
    s.webhooks = [{ id: 'we_1', url: WH.url, status: 'enabled', enabled_events: [...WEBHOOK_EVENTS] }];
    s.portals = [settledPortal()];
    expect(buildPlan({ desired: planned, state: s, webhook: WH, portal: desiredPortal('https://playdoscape.com') })).toEqual([]);
  });

  it('creates only what is missing (a product whose price was never made, a new product)', () => {
    const s = settled();
    delete s.prices.disk02; s.prices.disk02 = null;
    s.products.supporter = null; s.prices.supporter = null;
    const plan = buildPlan({ desired: planned, state: s, webhook: null, portal: null });
    expect(plan.map((a) => `${a.kind}:${(a as any).id}`)).toEqual(['create_price:disk02', 'create_product:supporter', 'create_price:supporter']); // eslint-disable-line @typescript-eslint/no-explicit-any
  });

  it('updates a product whose name, tax code or archive state differs, in place', () => {
    const s = settled();
    s.products.boxset = { ...s.products.boxset!, name: 'old name', tax_code: null, active: false };
    const plan = buildPlan({ desired: planned, state: s, webhook: null, portal: null });
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ kind: 'update_product', id: 'boxset', stripeId: 'doscape_boxset', why: 'archived, name, tax code' });
  });

  it('a changed price becomes a NEW price that takes the lookup key, and the old one is archived', () => {
    const s = settled();
    s.prices.disk02 = { ...s.prices.disk02!, unit_amount: 199 };
    const plan = buildPlan({ desired: planned, state: s, webhook: null, portal: null });
    expect(plan.map((a) => a.kind)).toEqual(['create_price', 'archive_price']);
    expect(plan[0]).toMatchObject({ replaces: 'price_disk02', params: { unit_amount: 299, lookup_key: 'doscape_disk02', transfer_lookup_key: true } });
    expect(plan[1]).toMatchObject({ priceId: 'price_disk02' });
  });

  it('fixes a price with no tax behaviour in place, and replaces one that is exclusive (Stripe will not change it)', () => {
    const s = settled();
    s.prices.disk02 = { ...s.prices.disk02!, tax_behavior: 'unspecified' };
    s.prices.pack01 = { ...s.prices.pack01!, tax_behavior: 'exclusive' };
    const plan = buildPlan({ desired: planned, state: s, webhook: null, portal: null });
    expect(plan.find((a) => a.kind === 'update_price')).toMatchObject({ priceId: 'price_disk02', params: { tax_behavior: 'inclusive' } });
    expect(plan.find((a) => a.kind === 'create_price')).toMatchObject({ id: 'pack01', replaces: 'price_pack01' });
  });

  it('replaces a membership price whose interval is wrong', () => {
    const s = settled();
    s.prices.locknet_monthly = { ...s.prices.locknet_monthly!, recurring: { interval: 'year', interval_count: 1 } };
    expect(buildPlan({ desired: planned, state: s, webhook: null, portal: null }).map((a) => a.kind)).toEqual(['create_price', 'archive_price']);
  });

  it('adds missing events to the webhook it finds, never makes a second endpoint, and can recreate it for a new secret', () => {
    const s = settled();
    s.webhooks = [{ id: 'we_1', url: WH.url, status: 'enabled', enabled_events: ['checkout.session.completed'] }];
    const upd = buildPlan({ desired: [], state: s, webhook: WH, portal: null });
    expect(upd).toHaveLength(1);
    expect(upd[0]).toMatchObject({ kind: 'update_webhook', webhookId: 'we_1', params: { enabled_events: [...WEBHOOK_EVENTS], disabled: false } });
    const fresh = buildPlan({ desired: [], state: s, webhook: WH, portal: null, newWebhookSecret: true });
    expect(fresh.map((a) => a.kind)).toEqual(['create_webhook', 'delete_webhook']); // the new endpoint exists before the old one goes
    // another endpoint at another address is left alone
    s.webhooks = [{ id: 'we_9', url: 'https://other.test/hook', status: 'enabled', enabled_events: ['*'] }];
    expect(buildPlan({ desired: [], state: s, webhook: WH, portal: null }).map((a) => a.kind)).toEqual(['create_webhook']);
  });

  it('updates its own portal configuration when it differs, and ignores the owner\'s own', () => {
    const s = settled();
    s.portals = [{ id: 'bpc_owner', active: true, metadata: {} }];
    expect(buildPlan({ desired: [], state: s, webhook: null, portal: desiredPortal('https://playdoscape.com') }).map((a) => a.kind)).toEqual(['create_portal']);
    const mine = settledPortal();
    mine.features = { ...mine.features, subscription_cancel: { enabled: false } };
    s.portals = [mine];
    const plan = buildPlan({ desired: [], state: s, webhook: null, portal: desiredPortal('https://playdoscape.com') });
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ kind: 'update_portal', portalId: 'bpc_1' });
    expect(portalMatches(settledPortal(), desiredPortal('https://playdoscape.com'))).toBe(true);
  });
});

describe('what the script will not touch', () => {
  it('stops, before changing anything, at a product or price in the account that it did not make', () => {
    const s = settled();
    s.products.disk02 = { ...s.products.disk02!, metadata: { product_id: 'disk02' } };
    s.prices.boxset = { ...s.prices.boxset!, metadata: {} };
    expect(() => buildPlan({ desired: planned, state: s, webhook: null, portal: null })).toThrow(/doscape_disk02 already exists.*not made by this script[\s\S]*lookup key doscape_boxset is held by price price_boxset/);
  });

  it('says plainly that a deleted product id cannot be reused', () => {
    const s = settled();
    s.products.supporter = { id: 'doscape_supporter', deleted: true } as ExistingProduct;
    expect(() => buildPlan({ desired: planned, state: s, webhook: null, portal: null })).toThrow(/doscape_supporter was deleted in Stripe.*--id-prefix/);
  });

  it('a different --id-prefix gives different ids', () => {
    expect(desiredProducts(ALL_PRODUCTS, { idPrefix: 'd2_' }).planned[0].stripeId).toBe('d2_disk02');
    expect(() => parseArgs(['--skip-webhook', '--id-prefix', 'Bad Prefix'])).toThrow(/--id-prefix/);
  });

  it('adds nothing to a portal setting for the customer except their address', () => {
    expect(((desiredPortal('https://playdoscape.com').params as any).features.customer_update.allowed_updates)).toEqual(['address']); // eslint-disable-line @typescript-eslint/no-explicit-any
    const mine = settledPortal();
    mine.features = { ...mine.features, customer_update: { enabled: true, allowed_updates: ['email', 'name', 'address'] } };
    expect(portalMatches(mine, desiredPortal('https://playdoscape.com'))).toBe(false);
  });

  it('finds its webhook endpoint whatever the case of the host or a trailing slash', () => {
    expect(sameUrl('https://LOCKNET.test/v1/stripe/webhook/', 'https://locknet.test/v1/stripe/webhook')).toBe(true);
    expect(sameUrl('https://locknet.test/v1/stripe/webhook', 'https://locknet.test/other')).toBe(false);
    const s = settled();
    s.webhooks = [{ id: 'we_1', url: 'https://LOCKNET.test/v1/stripe/webhook/', status: 'enabled', enabled_events: [...WEBHOOK_EVENTS] }];
    expect(buildPlan({ desired: [], state: s, webhook: WH, portal: null })).toEqual([]);
  });

  it('every event it registers is one the Worker handles, and every one the Worker handles is registered', () => {
    const src = readFileSync(new URL('../server/src/stripe.ts', import.meta.url), 'utf8');
    const handler = src.slice(src.indexOf('async function handleEvent'), src.indexOf('export async function stripeWebhook'));
    const handled = [...handler.matchAll(/case '([a-z_.]+)':/g)].map((m) => m[1]);
    expect(handled.sort()).toEqual([...WEBHOOK_EVENTS].sort());
  });
});

describe('the command line', () => {
  it('encodes nested forms the way Stripe reads them', () => {
    expect(encodeForm({ a: 1, b: { c: 'x y', d: true }, e: ['p', 'q'], f: [{ g: 1 }], n: null, u: undefined }))
      .toBe('a=1&b[c]=x%20y&b[d]=true&e[]=p&e[]=q&f[0][g]=1');
    expect(encodeForm({ enabled_events: ['a.b'], 'metadata': { product_id: 'disk02' } })).toBe('enabled_events[]=a.b&metadata[product_id]=disk02');
  });

  it('refuses a live key without --live, a test key with it, and anything that is not a secret key', () => {
    expect(() => checkKey('sk_live_' + 'a'.repeat(24), false)).toThrow(/LIVE key/);
    expect(checkKey('sk_live_' + 'a'.repeat(24), true)).toBe('live');
    expect(() => checkKey('sk_test_' + 'a'.repeat(24), true)).toThrow(/test key/);
    expect(checkKey('sk_test_' + 'a'.repeat(24), false)).toBe('test');
    expect(() => checkKey('pk_test_' + 'a'.repeat(24), false)).toThrow(/secret key/);
    expect(() => checkKey(undefined, false)).toThrow(/not set/);
  });

  it('reads the options, and wants somewhere to send webhooks', () => {
    expect(parseArgs(['--webhook-url', 'https://l.test', '--all', '--dry-run'])).toMatchObject({ webhookUrl: 'https://l.test', all: true, dryRun: true, live: false });
    expect(() => parseArgs([])).toThrow(/--webhook-url/);
    expect(parseArgs(['--skip-webhook']).skipWebhook).toBe(true);
    expect(() => parseArgs(['--nope'])).toThrow(/unknown option/);
    expect(() => parseArgs(['--webhook-url'])).toThrow(/needs a value/);
  });

  it('makes the webhook address from the server address, over https only', () => {
    expect(webhookUrl('https://locknet.test')).toBe('https://locknet.test/v1/stripe/webhook');
    expect(webhookUrl('https://locknet.test/')).toBe('https://locknet.test/v1/stripe/webhook');
    expect(webhookUrl('https://locknet.test/v1/stripe/webhook')).toBe('https://locknet.test/v1/stripe/webhook');
    expect(() => webhookUrl('http://locknet.test')).toThrow(/https/);
    expect(() => webhookUrl('nonsense')).toThrow(/not an address/);
  });

  it('a dry run with no key prints the plan against an empty account and calls nothing', async () => {
    const lines: string[] = [];
    const code = await main(['--webhook-url', 'https://locknet.test', '--dry-run'], {}, { out: (s) => lines.push(s), fetch: async () => { throw new Error('network!'); } });
    expect(code).toBe(0);
    const text = lines.join('\n');
    expect(text).toContain('DRY RUN');
    expect(text).toContain('create product disk02');
    expect(text).toContain('create price locknet_yearly: £14.99 / year');
    expect(text).toContain('create webhook endpoint https://locknet.test/v1/stripe/webhook');
    expect(text).not.toContain('create product disk03');
  });

  it('refuses a live key without --live before calling Stripe', async () => {
    let called = false;
    await expect(main(['--webhook-url', 'https://locknet.test'], { STRIPE_SECRET_KEY: 'sk_live_' + 'a'.repeat(24) }, { out: () => {}, fetch: async () => { called = true; return new Response('{}'); } })).rejects.toThrow(/LIVE key/);
    expect(called).toBe(false);
  });
});

describe('applying the plan to a fake Stripe', () => {
  /** Enough of Stripe to run the script end to end: products, prices, webhooks, portal configurations. */
  function fakeStripe() {
    const calls: string[] = [];
    const sessions = { sent: [] as URLSearchParams[], expired: [] as string[], reject: '' };
    const products = new Map<string, any>(); const prices: any[] = []; const hooks: any[] = []; const portals: any[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
    const reply = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    const f = async (url: string, init?: RequestInit) => {
      const u = new URL(url); const method = init?.method ?? 'GET';
      const body = new URLSearchParams(String(init?.body ?? ''));
      calls.push(`${method} ${u.pathname.replace('/v1', '')}`);
      if ((init?.headers as Record<string, string>).Authorization !== 'Bearer sk_test_' + 'a'.repeat(24)) return reply({ error: { message: 'bad key' } }, 401);
      const [, , r1, r2] = u.pathname.split('/');
      if (r1 === 'products') {
        if (method === 'GET') return products.has(r2) ? reply(products.get(r2)) : reply({ error: { message: 'No such product' } }, 404);
        if (!r2) { products.set(body.get('id')!, { id: body.get('id'), active: true, name: body.get('name'), description: body.get('description'), tax_code: body.get('tax_code'), metadata: { product_id: body.get('metadata[product_id]'), app: body.get('metadata[app]') } }); return reply(products.get(body.get('id')!)); }
      }
      if (r1 === 'prices') {
        if (method === 'GET') return reply({ data: prices.filter((p) => p.active && p.lookup_key === u.searchParams.get('lookup_keys[]')).slice(0, 1) });
        if (!r2) {
          for (const p of prices) if (p.lookup_key === body.get('lookup_key')) p.lookup_key = null;
          const p = { id: `price_${prices.length + 1}`, active: true, product: body.get('product'), unit_amount: Number(body.get('unit_amount')), currency: body.get('currency'), tax_behavior: body.get('tax_behavior'), lookup_key: body.get('lookup_key'), metadata: { product_id: body.get('metadata[product_id]'), app: body.get('metadata[app]') }, recurring: body.get('recurring[interval]') ? { interval: body.get('recurring[interval]'), interval_count: 1 } : null };
          prices.push(p); return reply(p);
        }
      }
      if (r1 === 'webhook_endpoints') {
        if (method === 'DELETE') { const n = hooks.findIndex((h) => h.id === r2); if (n >= 0) hooks.splice(n, 1); return reply({ id: r2, deleted: true }); }
        if (method === 'GET') {
          // two per page, to prove the script reads every page
          const after = u.searchParams.get('starting_after');
          const start = after ? hooks.findIndex((h) => h.id === after) + 1 : 0;
          return reply({ data: hooks.slice(start, start + 2), has_more: start + 2 < hooks.length });
        }
        if (!r2) { const h = { id: `we_${hooks.length + 1}`, url: body.get('url'), status: 'enabled', enabled_events: body.getAll('enabled_events[]'), secret: 'whsec_THE_ONE_TIME_SECRET' }; hooks.push({ ...h, secret: undefined }); return reply(h); }
      }
      if (r1 === 'billing_portal' && r2 === 'configurations') {
        if (method === 'GET') return reply({ data: portals });
        const p = { id: `bpc_${portals.length + 1}`, active: true, metadata: { managed_by: body.get('metadata[managed_by]') }, features: { subscription_cancel: { enabled: body.get('features[subscription_cancel][enabled]') === 'true', mode: body.get('features[subscription_cancel][mode]') }, payment_method_update: { enabled: true }, invoice_history: { enabled: true }, subscription_update: { enabled: false }, customer_update: { allowed_updates: body.getAll('features[customer_update][allowed_updates][]') } }, business_profile: { privacy_policy_url: body.get('business_profile[privacy_policy_url]'), terms_of_service_url: body.get('business_profile[terms_of_service_url]') }, default_return_url: body.get('default_return_url') };
        portals.push(p); return reply(p);
      }
      if (r1 === 'checkout' && r2 === 'sessions') {
        const parts = u.pathname.split('/');
        if (parts[5] === 'expire') { sessions.expired.push(parts[4]); return reply({ id: parts[4], status: 'expired' }); }
        sessions.sent.push(body);
        if (sessions.reject) return reply({ error: { message: sessions.reject } }, 400);
        return reply({ id: `cs_test_${sessions.sent.length}`, url: 'https://checkout.stripe.com/c/pay/x' });
      }
      return reply({ error: { message: `unexpected ${method} ${u.pathname}` } }, 400);
    };
    return { f, calls, products, prices, hooks, portals, sessions };
  }
  const KEY = 'sk_test_' + 'a'.repeat(24);
  const run = (fake: ReturnType<typeof fakeStripe>, extra: string[] = []) => {
    const lines: string[] = [];
    return main(['--webhook-url', 'https://locknet.test', ...extra], { STRIPE_SECRET_KEY: KEY }, { out: (s) => lines.push(s), fetch: fake.f }).then((code) => ({ code, text: lines.join('\n') }));
  };

  it('sets everything up once, prints the settings and the secret once, and a second run changes nothing', async () => {
    const fake = fakeStripe();
    const first = await run(fake);
    expect(first.code).toBe(0);
    expect(fake.products.size).toBe(planned.length);
    expect(fake.prices).toHaveLength(planned.length);
    expect(fake.hooks).toHaveLength(1);
    expect(first.text).toMatch(/STRIPE_PRICES = '\{.*"disk02":"price_\d+".*\}'/);
    expect(first.text).toContain('STRIPE_PORTAL_CONFIG = "bpc_1"');
    expect(first.text).toContain('whsec_THE_ONE_TIME_SECRET');
    expect(first.text).toContain('wrangler secret put STRIPE_WEBHOOK_SECRET');
    expect(first.text).not.toContain(KEY);

    const writes = () => fake.calls.filter((c) => c.startsWith('POST') || c.startsWith('DELETE')).length;
    const before = writes();
    const second = await run(fake);
    expect(writes()).toBe(before);
    expect(second.text).toContain('Nothing to change');
    expect(second.text).not.toContain('whsec_');
    expect(second.text).toMatch(/STRIPE_PRICES = /); // the settings are printed again: the prices are read from Stripe
  });

  it('reads every page of the webhook list, and finds its endpoint on a later page', async () => {
    const fake = fakeStripe();
    for (const n of [1, 2, 3, 4]) fake.hooks.push({ id: `we_${n}`, url: n === 4 ? 'https://locknet.test/v1/stripe/webhook' : `https://other${n}.test/x`, status: 'enabled', enabled_events: [...WEBHOOK_EVENTS] });
    const out = await run(fake);
    expect(fake.hooks).toHaveLength(4); // found on page 2, not created again
    expect(out.text).not.toContain('whsec_');
  });

  it('--new-webhook-secret makes the new endpoint first and then deletes the old one', async () => {
    const fake = fakeStripe();
    await run(fake);
    const before = fake.calls.length;
    const again = await run(fake, ['--new-webhook-secret']);
    const writes = fake.calls.slice(before).filter((c) => c.startsWith('POST /webhook') || c.startsWith('DELETE'));
    expect(writes).toEqual(['POST /webhook_endpoints', 'DELETE /webhook_endpoints/we_1']);
    expect(again.text).toContain('whsec_THE_ONE_TIME_SECRET');
  });

  it('refuses to run against a product it did not make, without writing anything', async () => {
    const fake = fakeStripe();
    fake.products.set('doscape_disk02', { id: 'doscape_disk02', active: true, name: 'x', description: null, tax_code: null, metadata: {} });
    await expect(run(fake)).rejects.toThrow(/not made by this script/);
    expect(fake.calls.some((c) => c.startsWith('POST'))).toBe(false);
  });

  it('a dry run with a key reads but never writes', async () => {
    const fake = fakeStripe();
    await run(fake, ['--dry-run']);
    expect(fake.calls.every((c) => c.startsWith('GET'))).toBe(true);
    expect(fake.products.size).toBe(0);
  });

  it('applyPlan reports a Stripe error with its message and never the key', async () => {
    const fake = fakeStripe();
    const stripe = new Stripe('sk_test_wrong_key_' + 'b'.repeat(10), fake.f);
    await expect(stripe.call('GET', '/products/x')).rejects.toThrow(/401.*bad key/);
    await expect(applyPlan(stripe, [{ kind: 'archive_price', id: 'x', priceId: 'price_1' }], [], empty())).rejects.not.toThrow(/sk_test_wrong/);
  });
});

describe('--check: a throwaway test Checkout Session with the Worker\'s own parameters', () => {
  const KEY = 'sk_test_' + 'a'.repeat(24);
  // A Stripe that has the prices (by lookup key) and takes checkout sessions.
  function checkStripe(reject = '') {
    const sent: URLSearchParams[] = []; const expired: string[] = [];
    const f = async (url: string, init?: RequestInit) => {
      const u = new URL(url); const reply = (b: unknown, st = 200) => new Response(JSON.stringify(b), { status: st });
      if (u.pathname === '/v1/prices') return reply({ data: [{ id: 'price_' + u.searchParams.get('lookup_keys[]') }] });
      if (u.pathname === '/v1/checkout/sessions') { sent.push(new URLSearchParams(String(init?.body))); return reject ? reply({ error: { message: reject } }, 400) : reply({ id: 'cs_test_' + sent.length }); }
      if (u.pathname.endsWith('/expire')) { expired.push(u.pathname.split('/')[4]); return reply({}); }
      return reply({ error: { message: 'unexpected' } }, 400);
    };
    return { f, sent, expired };
  }

  it('sends Stripe exactly what the shop sends for that tax mode, then expires the sessions', async () => {
    const st = checkStripe();
    const results = await runCheck(new Stripe(KEY, st.f), { taxMode: 'managed_payments', site: 'https://playdoscape.com', idPrefix: 'doscape_' });
    expect(results.map((r) => r.ok)).toEqual([true, true]);
    expect(st.expired).toEqual(['cs_test_1', 'cs_test_2']);
    expect(st.sent[0].get('mode')).toBe('payment');
    expect(st.sent[1].get('mode')).toBe('subscription');
    expect(st.sent[0].get('managed_payments[enabled]')).toBe('true');
    expect(st.sent[0].has('consent_collection[terms_of_service]')).toBe(false);
    // The same builder the Worker uses: identical parameters for the same inputs.
    const urls = (id: string) => ({ s: `https://playdoscape.com/play/?checkout=success&product=${id}&session_id={CHECKOUT_SESSION_ID}`, c: 'https://playdoscape.com/play/?checkout=cancel' });
    const expected = checkoutForm({ productId: 'hints_10', subscription: false, priceId: 'price_doscape_hints_10', successUrl: urls('hints_10').s, cancelUrl: urls('hints_10').c, accountId: null, taxMode: 'managed_payments', termsUrl: termsUrl('https://playdoscape.com') });
    expect(Object.fromEntries(st.sent[0])).toEqual(Object.fromEntries(expected));
  });

  it('in the other modes it sends the consent box (and automatic tax for stripe_tax)', async () => {
    const st = checkStripe();
    await runCheck(new Stripe(KEY, st.f), { taxMode: 'stripe_tax', site: 'https://playdoscape.com', idPrefix: 'doscape_' });
    expect(st.sent[0].get('automatic_tax[enabled]')).toBe('true');
    expect(st.sent[0].get('consent_collection[terms_of_service]')).toBe('required');
  });

  it('reports what Stripe complains about (a missing Terms URL) and exits non-zero', async () => {
    const st = checkStripe('You must set a Terms of Service URL in your account public details');
    const lines: string[] = [];
    const code = await main(['--check', '--tax-mode', 'none'], { STRIPE_SECRET_KEY: KEY }, { out: (x) => lines.push(x), fetch: st.f });
    expect(code).toBe(1);
    expect(lines.join('\n')).toContain('FAILED hints_10');
    expect(lines.join('\n')).toContain('Terms of Service URL');
  });

  it('passes with exit code 0 when Stripe accepts them', async () => {
    const lines: string[] = [];
    expect(await main(['--check', '--tax-mode', 'none'], { STRIPE_SECRET_KEY: KEY }, { out: (x) => lines.push(x), fetch: checkStripe().f })).toBe(0);
    expect(lines.join('\n')).toContain('Checkout works');
  });

  it('refuses a live key (even with --live), needs a tax mode, and calls nothing', async () => {
    const st = checkStripe();
    await expect(main(['--check', '--tax-mode', 'none', '--live'], { STRIPE_SECRET_KEY: 'sk_live_' + 'a'.repeat(24) }, { out: () => {}, fetch: st.f })).rejects.toThrow(/only runs against a TEST key/);
    await expect(main(['--check'], { STRIPE_SECRET_KEY: KEY }, { out: () => {}, fetch: st.f })).rejects.toThrow(/--tax-mode/);
    expect(st.sent).toHaveLength(0);
  });
});
