// Set up (or bring up to date) everything DOSCAPE needs inside a Stripe account, from the one price table in src/catalog.ts.
// Safe to run again and again: it looks first, then changes only what differs.
//
//   STRIPE_SECRET_KEY=sk_test_... npx tsx scripts/stripe-setup.ts --webhook-url https://locknet.example.com --dry-run
//   STRIPE_SECRET_KEY=sk_test_... npx tsx scripts/stripe-setup.ts --webhook-url https://locknet.example.com
//
// What it does (docs/STRIPE-SETUP.md has the owner's walkthrough):
//   1. One Product per product id (its Stripe id is "doscape_<product id>", so a second run finds it and it cannot clash with another
//      game's products in the same Stripe account) with a GBP Price whose lookup_key is the same, tax_behavior "inclusive" (the shop
//      prices include VAT), metadata product_id and app=doscape, and a tax code. The script touches only things carrying app=doscape.
//      (The Worker maps product id -> price id through STRIPE_PRICES and reads the product id from Checkout metadata: it never looks at
//      the Stripe product id or lookup key, so this naming is free to choose.)
//      Memberships get a recurring monthly / yearly price. Products marked "soon" are skipped unless --all.
//   2. A webhook endpoint at <webhook-url>/v1/stripe/webhook for the events the LOCKNET server handles. Stripe shows its signing
//      secret only when the endpoint is created, so the script prints it ONCE.
//   3. The Customer Portal, so members can cancel, change their card and see invoices.
//   --check: instead of changing anything, makes a throwaway TEST-mode Checkout Session with exactly the parameters the shop will send
//   for the chosen tax mode, so a missing Terms of Service URL or an unapproved Managed Payments account shows up before launch.
// Then it prints the two settings to paste into the LOCKNET Worker's config (STRIPE_PRICES, STRIPE_PORTAL_CONFIG).
//
// It uses fetch against Stripe's REST API only (no SDK, no new dependency), reads the key from the environment, never writes it
// anywhere, and refuses a live key unless --live is given. The plan is built by pure functions (buildPlan) that tests/stripeSetup.test.ts covers.

import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { BRAND } from '../src/brand.ts';
import { ALL_PRODUCTS, productById, type Product } from '../src/catalog.ts';
import { checkoutForm, termsUrl, TAX_MODES, type TaxMode } from '../server/src/checkoutParams.ts';
import { checkoutReturnUrls } from '../server/src/returnUrls.ts';

export const API = 'https://api.stripe.com/v1';
export const CURRENCY = 'gbp';
export const WEBHOOK_PATH = '/v1/stripe/webhook';
/** The events server/src/stripe.ts handles. Keep this list and handleEvent() in step. */
export const WEBHOOK_EVENTS = [
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'invoice.paid',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'charge.refunded',
  'charge.dispute.created',
] as const;
/** Written into the portal configuration's metadata so a later run finds the one it made (and leaves the owner's own alone). */
export const PORTAL_TAG = 'doscape-stripe-setup';
/** Stripe product tax codes: video games, downloaded, permanent rights / conditional on a subscription. Both are Managed Payments codes. */
export const TAX_CODE_GAME = 'txcd_10201000';
export const TAX_CODE_GAME_SUBSCRIPTION = 'txcd_10201002';

// ── What we want ──────────────────────────────────────────────────────────

/** Written to every product and price the script makes. The script refuses to modify one that does not carry it. */
export const APP_MARK = 'doscape';
export const ID_PREFIX = 'doscape_';

export interface Desired {
  /** The catalog's product id: what the game, the Worker and STRIPE_PRICES call it. */
  id: string;
  /** The id of the Stripe Product, and the Price's lookup key. */
  stripeId: string;
  name: string;
  description: string;
  /** In pence. */
  amount: number;
  /** null for a one-off price. */
  interval: 'month' | 'year' | null;
  taxCode: string;
}

const ACRONYMS = new Set(['CRT', 'LCD', 'PC', 'EP1', 'EP2', 'LOCKNET', 'DOSCAPE', '286', '1995', 'DOS', 'PANES']);
const titleCase = (s: string) =>
  s.split(' ').map((w) => (ACRONYMS.has(w) || /\d/.test(w) ? w : w.charAt(0) + w.slice(1).toLowerCase())).join(' ');

/** "£2.99" -> 299. Throws on anything else, so a typo in the price table stops the run instead of making a wrong price. */
export function parsePence(price: string): number {
  const m = /^£(\d{1,4})\.(\d{2})$/.exec(price.trim());
  if (!m) throw new Error(`cannot read the price "${price}" (expected something like £2.99)`);
  const pence = Number(m[1]) * 100 + Number(m[2]);
  if (pence < 30) throw new Error(`the price "${price}" is below Stripe's 30p minimum`);
  return pence;
}

export interface Skipped { id: string; reason: string }

/** The products to put in Stripe, from the game's catalog. Free items are never sold; "soon" ones wait unless `all`. */
export function desiredProducts(all: readonly Product[], o: { all?: boolean; idPrefix?: string } = {}): { planned: Desired[]; skipped: Skipped[] } {
  const planned: Desired[] = [];
  const skipped: Skipped[] = [];
  for (const p of all) {
    if (p.status === 'free') { skipped.push({ id: p.id, reason: 'free' }); continue; }
    if (p.status === 'soon' && !o.all) { skipped.push({ id: p.id, reason: 'not out yet (use --all to create it now)' }); continue; }
    let interval: Desired['interval'] = null;
    if (p.kind === 'member') {
      interval = p.days === 30 ? 'month' : p.days === 365 ? 'year' : null;
      if (!interval) throw new Error(`membership ${p.id} lasts ${p.days} days: only 30 (monthly) and 365 (yearly) are supported`);
    }
    planned.push({
      id: p.id,
      stripeId: `${o.idPrefix ?? ID_PREFIX}${p.id}`,
      name: `${BRAND.game}: ${titleCase(p.title)}${p.kind === 'tokens' ? ` (${p.contents})` : ''}`,
      description: p.blurb.slice(0, 500),
      amount: parsePence(p.price),
      interval,
      taxCode: p.kind === 'member' ? TAX_CODE_GAME_SUBSCRIPTION : TAX_CODE_GAME,
    });
  }
  return { planned, skipped };
}

export interface DesiredWebhook { url: string; events: readonly string[]; description: string }

/** `<server>` or `<server>/v1/stripe/webhook` -> the full https address. */
export function webhookUrl(arg: string): string {
  let u: URL;
  try { u = new URL(arg); } catch { throw new Error(`--webhook-url "${arg}" is not an address`); }
  if (u.protocol !== 'https:') throw new Error('--webhook-url must start with https:// (Stripe only sends webhooks to secure addresses)');
  if (u.username || u.password || u.search || u.hash) throw new Error('--webhook-url must be a plain address: no login, query or #');
  if (u.pathname === '/' || u.pathname === '') u.pathname = WEBHOOK_PATH;
  return u.toString().replace(/\/+$/, '');
}

export interface DesiredPortal { name: string; params: Record<string, unknown> }

export function desiredPortal(site: string): DesiredPortal {
  const base = site.replace(/\/+$/, '');
  return {
    name: `${BRAND.game} membership`,
    params: {
      name: `${BRAND.game} membership`,
      default_return_url: `${base}/play/`,
      business_profile: {
        headline: `Manage your ${BRAND.net} membership`,
        privacy_policy_url: `${base}/legal/privacy-policy`,
        terms_of_service_url: `${base}/legal/terms-of-service`,
      },
      features: {
        subscription_cancel: {
          enabled: true,
          mode: 'at_period_end',
          proration_behavior: 'none',
          cancellation_reason: { enabled: true, options: ['too_expensive', 'missing_features', 'switched_service', 'unused', 'other'] },
        },
        payment_method_update: { enabled: true },
        invoice_history: { enabled: true },
        customer_update: { enabled: true, allowed_updates: ['address'] },
        subscription_update: { enabled: false },
      },
      metadata: { managed_by: PORTAL_TAG },
    },
  };
}

// ── What is there ─────────────────────────────────────────────────────────

export interface ExistingProduct { id: string; deleted?: boolean; active: boolean; name: string; description: string | null; tax_code: string | null; metadata: Record<string, string> }
export interface ExistingPrice {
  id: string; active: boolean; product: string; unit_amount: number | null; currency: string; tax_behavior: string | null;
  recurring: { interval: string; interval_count: number } | null; lookup_key: string | null; metadata?: Record<string, string>;
}
export interface ExistingWebhook { id: string; url: string; status: string; enabled_events: string[] }

/** Compare webhook addresses the way Stripe's own routing would: the host in lower case, no trailing slash. */
export function sameUrl(a: string, b: string): boolean {
  const norm = (u: string) => { try { const x = new URL(u); return `${x.protocol}//${x.host}${x.pathname.replace(/\/+$/, '')}${x.search}`; } catch { return u.trim().replace(/\/+$/, ''); } };
  return norm(a) === norm(b);
}
export interface ExistingPortal { id: string; active: boolean; metadata: Record<string, string>; features?: Record<string, any>; business_profile?: Record<string, any>; default_return_url?: string | null } // eslint-disable-line @typescript-eslint/no-explicit-any

export interface StripeState {
  /** By product id: the Product, or null if there is none. */
  products: Record<string, ExistingProduct | null>;
  /** By lookup key: the active Price that holds it, or null. */
  prices: Record<string, ExistingPrice | null>;
  webhooks: ExistingWebhook[];
  portals: ExistingPortal[];
}

// ── The plan ──────────────────────────────────────────────────────────────

export type Action =
  | { kind: 'create_product'; id: string; params: Record<string, unknown> }
  | { kind: 'update_product'; id: string; stripeId: string; params: Record<string, unknown>; why: string }
  | { kind: 'create_price'; id: string; params: Record<string, unknown>; replaces?: string; why?: string }
  | { kind: 'update_price'; id: string; priceId: string; params: Record<string, unknown>; why: string }
  | { kind: 'archive_price'; id: string; priceId: string }
  | { kind: 'create_webhook'; params: Record<string, unknown> }
  | { kind: 'update_webhook'; webhookId: string; params: Record<string, unknown>; why: string }
  | { kind: 'delete_webhook'; webhookId: string; why: string }
  | { kind: 'create_portal'; params: Record<string, unknown> }
  | { kind: 'update_portal'; portalId: string; params: Record<string, unknown>; why: string };

const marks = (d: Desired) => ({ product_id: d.id, app: APP_MARK });

const productParams = (d: Desired) => ({
  name: d.name, description: d.description, tax_code: d.taxCode, active: true, metadata: marks(d),
});

const priceParams = (d: Desired, productId: string) => ({
  product: productId, currency: CURRENCY, unit_amount: d.amount, tax_behavior: 'inclusive', lookup_key: d.stripeId,
  transfer_lookup_key: true, metadata: marks(d),
  ...(d.interval ? { recurring: { interval: d.interval } } : {}),
});

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

/** Does the existing portal configuration already say what we want? (Only the things this script sets.) */
export function portalMatches(e: ExistingPortal, want: DesiredPortal): boolean {
  const f = e.features ?? {};
  const w = want.params.features as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const bp = want.params.business_profile as Record<string, string>;
  return e.active !== false
    && f.subscription_cancel?.enabled === true && f.subscription_cancel?.mode === w.subscription_cancel.mode
    && f.payment_method_update?.enabled === true && f.invoice_history?.enabled === true
    && !f.subscription_update?.enabled
    && JSON.stringify(f.customer_update?.allowed_updates) === '["address"]'
    && e.business_profile?.privacy_policy_url === bp.privacy_policy_url
    && e.business_profile?.terms_of_service_url === bp.terms_of_service_url
    && e.default_return_url === want.params.default_return_url;
}

export interface PlanInput {
  desired: Desired[];
  state: StripeState;
  webhook: DesiredWebhook | null;
  portal: DesiredPortal | null;
  /** Delete and recreate the webhook endpoint (the only way to see a new signing secret through the API). */
  newWebhookSecret?: boolean;
}

/** Compare what we want with what Stripe has and list the changes, in the order they must run. Pure: no network. */
export function buildPlan(i: PlanInput): Action[] {
  const plan: Action[] = [];

  // Things in the account that are not ours (or are gone for good) stop the run before anything is changed.
  const conflicts: string[] = [];
  for (const d of i.desired) {
    const prod = i.state.products[d.id] ?? null;
    if (prod?.deleted) conflicts.push(`the product ${d.stripeId} was deleted in Stripe, and Stripe does not let a deleted product's id be used again: run with --id-prefix <another prefix>, e.g. doscape2_`);
    else if (prod && prod.metadata?.app !== APP_MARK) conflicts.push(`the product ${d.stripeId} already exists in this Stripe account but was not made by this script (it has no metadata app=${APP_MARK}): not touching it. Use --id-prefix to pick other ids, or add that metadata to it yourself if it really is ours`);
    const held = i.state.prices[d.id] ?? null;
    if (held && held.metadata?.app !== APP_MARK) conflicts.push(`the lookup key ${d.stripeId} is held by price ${held.id}, which was not made by this script (no metadata app=${APP_MARK}): not touching it`);
  }
  if (conflicts.length) throw new Error(`Stopped before changing anything:\n  - ${conflicts.join('\n  - ')}`);

  for (const d of i.desired) {
    const prod = i.state.products[d.id] ?? null;
    if (!prod) {
      plan.push({ kind: 'create_product', id: d.id, params: { id: d.stripeId, ...productParams(d) } });
    } else {
      const want = productParams(d);
      const diff: string[] = [];
      if (!prod.active) diff.push('archived');
      if (prod.name !== want.name) diff.push('name');
      if ((prod.description ?? '') !== want.description) diff.push('description');
      if (prod.tax_code !== want.tax_code) diff.push('tax code');
      if (prod.metadata?.product_id !== d.id) diff.push('metadata');
      if (diff.length) plan.push({ kind: 'update_product', id: d.id, stripeId: d.stripeId, params: want, why: diff.join(', ') });
    }

    const price = i.state.prices[d.id] ?? null;
    if (!price) {
      plan.push({ kind: 'create_price', id: d.id, params: priceParams(d, d.stripeId) });
      continue;
    }
    const diff: string[] = [];
    if (price.product !== d.stripeId) diff.push('belongs to another product');
    if (price.unit_amount !== d.amount) diff.push(`amount ${price.unit_amount} -> ${d.amount}`);
    if (price.currency !== CURRENCY) diff.push('currency');
    if ((price.recurring?.interval ?? null) !== d.interval || (price.recurring && price.recurring.interval_count !== 1)) diff.push('billing interval');
    if (price.tax_behavior === 'exclusive') diff.push('tax behaviour is exclusive (cannot be changed in place)');
    if (diff.length) {
      // A price cannot be edited (amount, interval, tax behaviour): make a new one that takes over the lookup key, and retire the old.
      // People already subscribed keep the old price; new buyers get the new one. STRIPE_PRICES must be updated with the printed id.
      plan.push({ kind: 'create_price', id: d.id, params: priceParams(d, d.stripeId), replaces: price.id, why: diff.join('; ') });
      plan.push({ kind: 'archive_price', id: d.id, priceId: price.id });
    } else if (price.tax_behavior !== 'inclusive') {
      plan.push({ kind: 'update_price', id: d.id, priceId: price.id, params: { tax_behavior: 'inclusive' }, why: 'tax behaviour was not set' });
    }
  }

  if (i.webhook) {
    const w = i.webhook;
    const found = i.state.webhooks.find((h) => sameUrl(h.url, w.url));
    const create: Action = { kind: 'create_webhook', params: { url: w.url, enabled_events: [...w.events], description: w.description } };
    if (!found) plan.push(create);
    else if (i.newWebhookSecret) {
      // The new endpoint first: there is never a moment with no endpoint to receive payments' events. Then the old one goes.
      plan.push(create, { kind: 'delete_webhook', webhookId: found.id, why: 'replaced: you asked for a new signing secret' });
    } else {
      const missing = w.events.filter((e) => !found.enabled_events.includes(e) && !found.enabled_events.includes('*'));
      if (missing.length || found.status !== 'enabled') {
        plan.push({
          kind: 'update_webhook', webhookId: found.id, params: { enabled_events: [...w.events], disabled: false },
          why: missing.length ? `missing events: ${missing.join(', ')}` : 'endpoint was disabled',
        });
      }
    }
  }

  if (i.portal) {
    const mine = i.state.portals.find((p) => p.metadata?.managed_by === PORTAL_TAG);
    if (!mine) plan.push({ kind: 'create_portal', params: i.portal.params });
    else if (!portalMatches(mine, i.portal)) {
      const { metadata: _m, ...rest } = i.portal.params; // eslint-disable-line @typescript-eslint/no-unused-vars
      plan.push({ kind: 'update_portal', portalId: mine.id, params: { ...rest, active: true }, why: 'settings differ' });
    }
  }
  return plan;
}

/** One line per action, for --dry-run and for the log of a real run. */
export function describeAction(a: Action): string {
  switch (a.kind) {
    case 'create_product': return `create product ${a.id}`;
    case 'update_product': return `update product ${a.id} (${a.why})`;
    case 'create_price': {
      const p = a.params as { unit_amount: number; recurring?: { interval: string } };
      return `create price ${a.id}: £${(p.unit_amount / 100).toFixed(2)}${p.recurring ? ` / ${p.recurring.interval}` : ''}, tax inclusive${a.replaces ? ` (replaces ${a.replaces}: ${a.why})` : ''}`;
    }
    case 'update_price': return `update price ${a.priceId} of ${a.id} (${a.why})`;
    case 'archive_price': return `archive old price ${a.priceId} of ${a.id}`;
    case 'create_webhook': return `create webhook endpoint ${String(a.params.url)} (${(a.params.enabled_events as string[]).length} events)`;
    case 'update_webhook': return `update webhook endpoint ${a.webhookId} (${a.why})`;
    case 'delete_webhook': return `delete webhook endpoint ${a.webhookId} (${a.why})`;
    case 'create_portal': return 'create the customer portal configuration (members can cancel, change card, see invoices)';
    case 'update_portal': return `update the customer portal configuration ${a.portalId} (${a.why})`;
  }
}

// ── Talking to Stripe ─────────────────────────────────────────────────────

/** Stripe's form encoding: nested objects as a[b][c]=v, arrays of strings as a[]=v, arrays of objects as a[0][b]=v. */
export function encodeForm(obj: Record<string, unknown>): string {
  const out: string[] = [];
  const add = (key: string, v: unknown): void => {
    if (v === undefined || v === null) return;
    if (Array.isArray(v)) v.forEach((x, n) => add(typeof x === 'object' && x !== null ? `${key}[${n}]` : `${key}[]`, x));
    else if (typeof v === 'object') for (const [k, x] of Object.entries(v)) add(`${key}[${k}]`, x);
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  };
  for (const [k, v] of Object.entries(obj)) add(k, v);
  return out.join('&').replace(/%5B/g, '[').replace(/%5D/g, ']');
}

/** Refuse a key that is not a Stripe secret or restricted key, and a live one unless --live was given. */
export function checkKey(key: string | undefined, live: boolean): 'test' | 'live' {
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set. Put your TEST key in the environment for this one command (never in a file).');
  const m = /^(sk|rk)_(test|live)_[A-Za-z0-9]{10,}$/.exec(key);
  if (!m) throw new Error('STRIPE_SECRET_KEY does not look like a Stripe secret key (sk_test_... or sk_live_...). A publishable key (pk_) will not work.');
  if (m[2] === 'live' && !live) throw new Error('That is a LIVE key. Nothing was done. Run in test mode first; when the test run-through works, repeat with --live.');
  if (m[2] === 'test' && live) throw new Error('--live was given but the key is a test key. Nothing was done.');
  return m[2] as 'test' | 'live';
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export class Stripe {
  constructor(private key: string, private doFetch: Fetch = (u, i) => fetch(u, i)) {}

  async call(method: 'GET' | 'POST' | 'DELETE', path: string, params?: Record<string, unknown>, allow404 = false): Promise<any> { // eslint-disable-line @typescript-eslint/no-explicit-any
    const q = method === 'GET' && params ? `?${encodeForm(params)}` : '';
    const res = await this.doFetch(`${API}${path}${q}`, {
      method,
      headers: { Authorization: `Bearer ${this.key}`, ...(method === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
      body: method === 'POST' && params ? encodeForm(params) : undefined,
    });
    const text = await res.text();
    let json: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    if (res.status === 404 && allow404) return null;
    if (!res.ok) throw new Error(`Stripe said ${res.status} for ${method} ${path}: ${json?.error?.message ?? text.slice(0, 200)}`);
    return json;
  }

  /** Every item of a list endpoint, page after page (Stripe returns at most 100 at a time). */
  async listAll(path: string, params: Record<string, unknown> = {}): Promise<any[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
    const out: any[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
    let after: string | undefined;
    for (let page = 0; page < 100; page++) {
      const r = await this.call('GET', path, { ...params, limit: 100, ...(after ? { starting_after: after } : {}) });
      const data: any[] = r?.data ?? []; // eslint-disable-line @typescript-eslint/no-explicit-any
      out.push(...data);
      if (!r?.has_more || !data.length) return out;
      after = data[data.length - 1].id;
    }
    throw new Error(`more than 10,000 items listed at ${path}: stopping`);
  }

  /** Read what already exists, for the products we care about (keyed by the catalog's product id). */
  async readState(items: { id: string; stripeId: string }[], needWebhooks: boolean, needPortals: boolean): Promise<StripeState> {
    const state: StripeState = { products: {}, prices: {}, webhooks: [], portals: [] };
    for (const { id, stripeId } of items) {
      state.products[id] = await this.call('GET', `/products/${encodeURIComponent(stripeId)}`, undefined, true);
      const list = await this.call('GET', '/prices', { lookup_keys: [stripeId], active: true, limit: 1 });
      const p = list?.data?.[0] ?? null;
      state.prices[id] = p ? { ...p, product: typeof p.product === 'string' ? p.product : p.product?.id } : null;
    }
    if (needWebhooks) state.webhooks = await this.listAll('/webhook_endpoints');
    if (needPortals) state.portals = await this.listAll('/billing_portal/configurations');
    return state;
  }
}

export interface Outcome {
  /** product id -> the Price id the Worker must sell (STRIPE_PRICES). */
  prices: Record<string, string>;
  portalId: string | null;
  /** Shown once: only the creation of a webhook endpoint returns its signing secret. */
  webhookSecret: string | null;
}

/** Run the plan. `state` supplies the price and portal ids of things that did not change. */
export async function applyPlan(stripe: Stripe, plan: Action[], desired: Desired[], state: StripeState, log: (s: string) => void = () => {}): Promise<Outcome> {
  const out: Outcome = { prices: {}, portalId: state.portals.find((p) => p.metadata?.managed_by === PORTAL_TAG)?.id ?? null, webhookSecret: null };
  for (const d of desired) { const p = state.prices[d.id]; if (p) out.prices[d.id] = p.id; }
  for (const a of plan) {
    log(`  ${describeAction(a)}`);
    switch (a.kind) {
      case 'create_product': await stripe.call('POST', '/products', a.params); break;
      case 'update_product': await stripe.call('POST', `/products/${encodeURIComponent(a.stripeId)}`, a.params); break;
      case 'create_price': out.prices[a.id] = (await stripe.call('POST', '/prices', a.params)).id; break;
      case 'update_price': await stripe.call('POST', `/prices/${a.priceId}`, a.params); break;
      case 'archive_price': await stripe.call('POST', `/prices/${a.priceId}`, { active: false }); break;
      case 'create_webhook': out.webhookSecret = (await stripe.call('POST', '/webhook_endpoints', a.params)).secret ?? null; break;
      case 'update_webhook': await stripe.call('POST', `/webhook_endpoints/${a.webhookId}`, a.params); break;
      case 'delete_webhook': await stripe.call('DELETE', `/webhook_endpoints/${a.webhookId}`); break;
      case 'create_portal': out.portalId = (await stripe.call('POST', '/billing_portal/configurations', a.params)).id; break;
      case 'update_portal': await stripe.call('POST', `/billing_portal/configurations/${a.portalId}`, a.params); out.portalId = a.portalId; break;
    }
  }
  return out;
}

// ── The command line ──────────────────────────────────────────────────────

export interface Options {
  webhookUrl: string | null;
  skipWebhook: boolean;
  skipPortal: boolean;
  all: boolean;
  live: boolean;
  dryRun: boolean;
  newWebhookSecret: boolean;
  site: string;
  idPrefix: string;
  /** --check: make a throwaway test Checkout Session per kind of product instead of changing the account. */
  check: boolean;
  taxMode: TaxMode | null;
  help: boolean;
}

export function parseArgs(argv: string[]): Options {
  const o: Options = { webhookUrl: null, skipWebhook: false, skipPortal: false, all: false, live: false, dryRun: false, newWebhookSecret: false, site: 'https://playdoscape.com', idPrefix: ID_PREFIX, check: false, taxMode: null, help: false };
  for (let n = 0; n < argv.length; n++) {
    const a = argv[n];
    const value = () => { const v = argv[++n]; if (!v || v.startsWith('--')) throw new Error(`${a} needs a value`); return v; };
    switch (a) {
      case '--webhook-url': o.webhookUrl = value(); break;
      case '--site': o.site = value(); break;
      case '--id-prefix': o.idPrefix = value(); if (!/^[a-z0-9_]{1,20}$/.test(o.idPrefix)) throw new Error('--id-prefix is lower case letters, digits and _ (up to 20)'); break;
      case '--check': o.check = true; break;
      case '--tax-mode': { const m = value(); if (!(TAX_MODES as readonly string[]).includes(m)) throw new Error(`--tax-mode is one of ${TAX_MODES.join(', ')}`); o.taxMode = m as TaxMode; break; }
      case '--skip-webhook': o.skipWebhook = true; break;
      case '--skip-portal': o.skipPortal = true; break;
      case '--all': o.all = true; break;
      case '--live': o.live = true; break;
      case '--dry-run': o.dryRun = true; break;
      case '--new-webhook-secret': o.newWebhookSecret = true; break;
      case '--help': case '-h': o.help = true; break;
      default: throw new Error(`unknown option ${a} (see --help)`);
    }
  }
  if (!o.help && !o.check && !o.skipWebhook && !o.webhookUrl) throw new Error('give --webhook-url https://<your LOCKNET address> (or --skip-webhook)');
  return o;
}

const HELP = `Set up Stripe for DOSCAPE (products, prices, webhook, customer portal). Safe to run again.

  STRIPE_SECRET_KEY=sk_test_... npx tsx scripts/stripe-setup.ts --webhook-url https://locknet.example.com [options]

  --webhook-url <url>     where Stripe sends events: the LOCKNET Worker's address (the path /v1/stripe/webhook is added)
  --skip-webhook          do not touch webhook endpoints
  --skip-portal           do not touch the customer portal
  --site <url>            the website, for the portal's links and return page (default https://playdoscape.com)
  --all                   also create products marked "soon" (disk03, disk04, disk05, pack02)
  --dry-run               show what would change; change nothing (reads from Stripe if a key is set)
  --new-webhook-secret    delete and recreate the webhook endpoint to get a fresh signing secret
  --id-prefix <p>         prefix of the Stripe product ids and lookup keys (default doscape_)
  --live                  required to run with a live key (sk_live_...)
  --check --tax-mode <m>  change nothing; make a throwaway TEST Checkout Session per kind of product, with exactly the parameters the shop sends
                          for tax mode m (none, stripe_tax or managed_payments), and say what Stripe thinks. Refuses a live key. Run it before launch.
`;

export interface CheckResult { product: string; ok: boolean; message: string }

/**
 * --check: for each KIND of thing the shop sells (a one-off and a membership) ask Stripe for a Checkout Session with the very parameters the
 * Worker sends (server/src/checkoutParams.ts), then expire it. Test mode only. A missing Terms of Service URL, an unapproved Managed Payments
 * account or a price that does not exist shows here instead of to the first customer.
 */
export async function runCheck(stripe: Stripe, o: { taxMode: TaxMode; site: string; idPrefix: string }): Promise<CheckResult[]> {
  const site = o.site.replace(/\/+$/, '');
  const results: CheckResult[] = [];
  for (const id of ['hints_10', 'locknet_monthly']) {
    const product = productById(id)!;
    const stripeId = `${o.idPrefix}${id}`;
    try {
      const prices = await stripe.call('GET', '/prices', { lookup_keys: [stripeId], active: true, limit: 1 });
      const price = prices?.data?.[0]?.id;
      if (!price) { results.push({ product: id, ok: false, message: `no price with lookup key ${stripeId}: run the setup (without --check) first` }); continue; }
      const urls = checkoutReturnUrls(new URL(`${site}/play/`), id);
      const form = checkoutForm({
        productId: id, subscription: product.kind === 'member', priceId: price, successUrl: urls.success, cancelUrl: urls.cancel,
        accountId: null, taxMode: o.taxMode, termsUrl: termsUrl(site),
      });
      const made = await stripe.call('POST', '/checkout/sessions', Object.fromEntries(form));
      results.push({ product: id, ok: true, message: `Stripe accepted a ${product.kind === 'member' ? 'subscription' : 'payment'} session (${made.id})` });
      try { await stripe.call('POST', `/checkout/sessions/${made.id}/expire`, {}); } catch { /* it expires by itself in 24 hours */ }
    } catch (e) {
      results.push({ product: id, ok: false, message: e instanceof Error ? e.message : String(e) });
    }
  }
  return results;
}

export async function main(argv: string[], env: Record<string, string | undefined>, io: { out(s: string): void; fetch?: Fetch }): Promise<number> {
  const o = parseArgs(argv);
  if (o.help) { io.out(HELP); return 0; }
  if (o.check) {
    const key = env.STRIPE_SECRET_KEY;
    if (/^(sk|rk)_live_/.test(key ?? '')) throw new Error('--check only runs against a TEST key: it makes (and expires) real Checkout Sessions. Nothing was done.');
    checkKey(key, false);
    const taxMode = o.taxMode ?? (env.STRIPE_TAX_MODE as TaxMode | undefined) ?? null;
    if (!taxMode || !(TAX_MODES as readonly string[]).includes(taxMode)) throw new Error('--check needs --tax-mode none|stripe_tax|managed_payments (the setting the Worker will have)');
    io.out(`Checking Checkout with tax mode "${taxMode}" in TEST mode...`);
    const results = await runCheck(new Stripe(key!, io.fetch), { taxMode, site: o.site, idPrefix: o.idPrefix });
    for (const r of results) io.out(`  ${r.ok ? 'OK    ' : 'FAILED'} ${r.product}: ${r.message}`);
    if (results.every((r) => r.ok)) { io.out('Checkout works with these settings.'); return 0; }
    io.out('Fix what Stripe complains about (docs/STRIPE-SETUP.md, stage 2 and 3), then run --check again.');
    return 1;
  }
  const { planned, skipped } = desiredProducts(ALL_PRODUCTS, { all: o.all, idPrefix: o.idPrefix });
  const webhook: DesiredWebhook | null = o.skipWebhook ? null : { url: webhookUrl(o.webhookUrl!), events: WEBHOOK_EVENTS, description: `${BRAND.game} LOCKNET: purchases and memberships` };
  const portal = o.skipPortal ? null : desiredPortal(o.site);

  const key = env.STRIPE_SECRET_KEY;
  const haveKey = !!key;
  // A dry run with no key plans against an empty account, so the owner can see the shape of it before opening Stripe at all.
  const mode = haveKey || !o.dryRun ? checkKey(key, o.live) : null;
  const stripe = haveKey ? new Stripe(key!, io.fetch) : null;

  io.out(`Stripe setup for ${BRAND.game}: ${mode ? `${mode.toUpperCase()} mode` : 'no key (dry run against an empty account)'}${o.dryRun ? ', DRY RUN' : ''}`);
  io.out(`Products: ${planned.length} (${skipped.map((s) => `${s.id}: ${s.reason.split(' (')[0]}`).join('; ') || 'none skipped'})`);

  const state = stripe ? await stripe.readState(planned.map((d) => ({ id: d.id, stripeId: d.stripeId })), !!webhook, !!portal) : { products: {}, prices: {}, webhooks: [], portals: [] } satisfies StripeState;
  const plan = buildPlan({ desired: planned, state, webhook, portal, newWebhookSecret: o.newWebhookSecret });
  if (!plan.length) io.out('Nothing to change: Stripe already matches.');
  else io.out(o.dryRun ? 'Would do:' : 'Doing:');

  if (o.dryRun || !stripe) {
    for (const a of plan) io.out(`  ${describeAction(a)}`);
    if (webhook && state.webhooks.find((h) => h.url === webhook.url) && !o.newWebhookSecret) io.out('  (the webhook endpoint exists: its signing secret cannot be shown again; use --new-webhook-secret for a fresh one)');
    return 0;
  }

  const out = await applyPlan(stripe, plan, planned, state, io.out);
  const priceJson = JSON.stringify(Object.fromEntries(Object.entries(out.prices).sort(([a], [b]) => a.localeCompare(b))));
  io.out('');
  io.out('Done. Paste these into server/wrangler.production.toml, under [vars], then redeploy the Worker:');
  io.out('');
  io.out(`STRIPE_PRICES = '${priceJson}'`);
  if (out.portalId) io.out(`STRIPE_PORTAL_CONFIG = "${out.portalId}"`);
  io.out('');
  if (out.webhookSecret) {
    io.out('WEBHOOK SIGNING SECRET (shown only this once; Stripe will not show it again through the API):');
    io.out('');
    io.out(`  ${out.webhookSecret}`);
    io.out('');
    io.out('Now run, and paste the secret when asked (it is never written to a file):');
    io.out('  cd server && npx wrangler secret put STRIPE_WEBHOOK_SECRET --config wrangler.production.toml');
  } else if (webhook) {
    io.out('The webhook endpoint already existed, so Stripe did not show its signing secret. If you have lost it: Developers > Webhooks > the endpoint > Signing secret > Reveal,');
    io.out('or rerun with --new-webhook-secret to recreate the endpoint with a fresh one.');
  }
  return 0;
}

// Run only when started as a script, not when a test imports this file.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2), process.env, { out: (s) => console.log(s) }).then(
    (code) => { process.exitCode = code; },
    (e: unknown) => { console.error(`\nStopped: ${e instanceof Error ? e.message : String(e)}`); process.exitCode = 1; },
  );
}
