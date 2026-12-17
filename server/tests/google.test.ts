// Google Play, against a fake Play Developer API. What these tests cannot prove: that a REAL service
// account is accepted by Google and that real purchase tokens look as the fake ones do. That needs a
// real Play Console and a licence-tester purchase (see docs/LOCKNET.md).

import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { World, jsonReply, clearDb, T0, DAY, HOUR } from './helpers';
import { fromB64u, toB64, toB64u, utf8 } from '../src/crypto';
import { resetGoogleTokenCache, settleBacklog } from '../src/google';

const PKG = 'com.test.doscape';
const TOKEN = 'abcdefghijklmnop.AO-J1OyTestPurchaseToken_0123456789';
const TOKEN2 = 'qrstuvwxyzabcdef.AO-J1OyAnotherPurchaseToken_9876543210';
const BASE = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PKG}`;
const ACCESS = 'ya29.fake-access-token';

let serviceAccountJson = '';
let publicKey: CryptoKey;

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  publicKey = pair.publicKey;
  const pkcs8 = new Uint8Array((await crypto.subtle.exportKey('pkcs8', pair.privateKey)) as ArrayBuffer);
  const pem = `-----BEGIN PRIVATE KEY-----\n${toB64(pkcs8).replace(/(.{64})/g, '$1\n')}\n-----END PRIVATE KEY-----\n`;
  serviceAccountJson = JSON.stringify({ type: 'service_account', client_email: 'locknet@test-project.iam.gserviceaccount.com', private_key: pem, token_uri: 'https://oauth2.googleapis.com/token' });
});
beforeEach(() => resetGoogleTokenCache());

interface Fake {
  products: Record<string, Record<string, unknown>>;
  subs: Record<string, Record<string, unknown>>;
  tokenRequests: { assertion: string }[];
  calls: { method: string; path: string }[];
  fail?: number;
  tokenFails?: boolean;
}

/** A fake Google: the token endpoint (which checks the JWT's signature) and the Play Developer API. */
function fakeGoogle(w: World): Fake {
  const f: Fake = { products: {}, subs: {}, tokenRequests: [], calls: [] };
  w.outside = async (url, init) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      const form = new URLSearchParams(String(init?.body));
      f.tokenRequests.push({ assertion: form.get('assertion') ?? '' });
      if (f.tokenFails || form.get('grant_type') !== 'urn:ietf:params:oauth:grant-type:jwt-bearer') return jsonReply({ error: 'invalid_grant' }, 400);
      return jsonReply({ access_token: ACCESS, expires_in: 3600, token_type: 'Bearer' });
    }
    if (!url.startsWith(BASE + '/')) return jsonReply({ error: 'wrong package' }, 404);
    const headers = init?.headers as Record<string, string>;
    if (headers.Authorization !== `Bearer ${ACCESS}`) return jsonReply({ error: 'unauthorized' }, 401);
    const path = url.slice(BASE.length + 1);
    f.calls.push({ method: init?.method ?? 'GET', path });
    if (f.fail) return jsonReply({ error: 'backend' }, f.fail);
    const sub = /^purchases\/subscriptionsv2\/tokens\/(.+)$/.exec(path);
    if (sub) return sub[1] in f.subs ? jsonReply(f.subs[sub[1]]) : jsonReply({ error: 'not found' }, 404);
    const prod = /^purchases\/products\/([^/]+)\/tokens\/([^:]+)$/.exec(path);
    if (prod) return prod[2] in f.products ? jsonReply({ ...f.products[prod[2]], _asked: prod[1] }) : jsonReply({ error: 'not found' }, 404);
    if (/:(acknowledge|consume)$/.test(path)) return new Response(null, { status: 204 });
    return jsonReply({ error: 'unknown' }, 404);
  };
  return f;
}

const purchased = (over: Record<string, unknown> = {}) => ({ purchaseState: 0, consumptionState: 0, acknowledgementState: 0, purchaseType: undefined, orderId: 'GPA.1', ...over });
const subscription = (productId: string, expiry: number, over: Record<string, unknown> = {}) => ({
  subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE', acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED',
  lineItems: [{ productId, expiryTime: new Date(expiry).toISOString() }], ...over,
});

const verify = (w: World, productId: string, transaction = TOKEN, token?: string, extra: Record<string, unknown> = {}) =>
  w.post('/v1/purchases/verify', { platform: 'google', productId, transaction, ...extra }, { token });
/** What the daily job is given: the world's clock, and its fake Google (every call recorded). */
const jobDeps = (w: World) => ({ now: () => w.clock.now, fetch: async (u: string, i?: RequestInit) => { w.outbound.push({ url: u, init: i }); return w.outside(u, i); } });
const world = (over = {}) => new World({ GOOGLE_SERVICE_ACCOUNT_JSON: serviceAccountJson, ...over });

it('respects Play account binding for products and subscriptions before settlement', async () => {
  const w = world();
  const g = fakeGoogle(w);
  const a = await w.signup('ALICE');
  const b = await w.signup('BOBBY');
  const owner = { obfuscatedExternalAccountId: a.accountId };
  g.products[TOKEN] = purchased(owner);
  g.subs[TOKEN2] = subscription('locknet_monthly', T0 + 30 * DAY, { externalAccountIdentifiers: owner });
  for (const [id, key] of [['disk02', TOKEN], ['locknet_monthly', TOKEN2]] as const) {
    expect((await verify(w, id, key, b.token)).status).toBe(409);
    expect((await verify(w, id, key)).status).toBe(401);
    expect((await verify(w, id, key, a.token)).json.attached).toBe(true);
  }
});

describe('Google: signing in as the service account', () => {
  it('sends an RS256 JWT with the right claims, signed with the account\'s key, and caches the access token', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.products[TOKEN] = purchased();
    g.products[TOKEN2] = purchased();
    await verify(w, 'disk02', TOKEN);
    await verify(w, 'disk03', TOKEN2);
    expect(g.tokenRequests).toHaveLength(1); // one sign-in served both

    const [head, claims, sig] = g.tokenRequests[0].assertion.split('.');
    expect(JSON.parse(new TextDecoder().decode(fromB64u(head)!))).toEqual({ alg: 'RS256', typ: 'JWT' });
    const c = JSON.parse(new TextDecoder().decode(fromB64u(claims)!));
    expect(c).toMatchObject({ iss: 'locknet@test-project.iam.gserviceaccount.com', scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token' });
    expect(c.iat).toBe(Math.floor(T0 / 1000));
    expect(c.exp - c.iat).toBe(3600);
    expect(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', publicKey, fromB64u(sig)!, utf8(`${head}.${claims}`))).toBe(true);

    // An hour later the token is stale: a new sign-in.
    w.advance(HOUR + 1000);
    g.products['zzzzzzzzzzzzzz.token'] = purchased();
    await verify(w, 'disk02', 'zzzzzzzzzzzzzz.token');
    expect(g.tokenRequests).toHaveLength(2);
  });

  it('answers 503 when no service account is set up, and 502 when Google turns the sign-in down', async () => {
    const none = new World();
    expect((await verify(none, 'disk02')).status).toBe(503);
    const broken = new World({ GOOGLE_SERVICE_ACCOUNT_JSON: '{"client_email":"x","private_key":"not a key"}' });
    fakeGoogle(broken);
    expect((await verify(broken, 'disk02')).status).toBeGreaterThanOrEqual(500);
    const w = world();
    fakeGoogle(w).tokenFails = true;
    expect((await verify(w, 'disk02')).status).toBe(502);
  });
});

describe('Google: one-time products', () => {
  it('grants a non-consumable, acknowledges it with Google, and a replay records nothing new', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.products[TOKEN] = purchased();
    const r = await verify(w, 'disk02');
    expect(r.json).toMatchObject({ ok: true, transactionId: TOKEN, grants: { owned: ['disk02'], member: null, tokens: 0 } });
    expect(g.calls).toContainEqual({ method: 'GET', path: `purchases/products/disk02/tokens/${TOKEN}` });
    expect(g.calls).toContainEqual({ method: 'POST', path: `purchases/products/disk02/tokens/${TOKEN}:acknowledge` });
    expect((await verify(w, 'disk02')).json).toMatchObject({ replay: true, grants: { owned: ['disk02'] } });
    expect((await w.db.prepare('SELECT COUNT(*) AS n FROM purchases').first<{ n: number }>())!.n).toBe(1);
  });

  it('does not acknowledge what Google already has acknowledged', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.products[TOKEN] = purchased({ acknowledgementState: 1 });
    await verify(w, 'disk02');
    expect(g.calls.some((c) => c.path.endsWith(':acknowledge'))).toBe(false);
  });

  it('grants a consumable once and consumes it with Google', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.products[TOKEN] = purchased();
    expect((await verify(w, 'hints_10')).json.grants).toEqual({ owned: [], member: null, tokens: 10 });
    expect(g.calls).toContainEqual({ method: 'POST', path: `purchases/products/hints_10/tokens/${TOKEN}:consume` });
    expect((await verify(w, 'hints_10')).json.grants.tokens).toBe(0);
    g.products[TOKEN2] = purchased();
    expect((await verify(w, 'hints_10', TOKEN2)).json.grants.tokens).toBe(10); // a new purchase
  });

  it('refuses a pending purchase, a cancelled one, an unknown token, and Google being down', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.products[TOKEN] = purchased({ purchaseState: 2 });
    const pending = await verify(w, 'disk02');
    expect([pending.status, pending.json.error]).toEqual([402, 'not_paid']);
    g.products[TOKEN] = purchased({ purchaseState: 1 });
    const cancelled = await verify(w, 'disk02');
    expect([cancelled.status, cancelled.json.error]).toEqual([403, 'purchase_revoked']);
    const unknown = await verify(w, 'disk02', 'nonexistent.token.value');
    expect([unknown.status, unknown.json.error]).toEqual([404, 'unknown_transaction']);
    g.fail = 500;
    expect((await verify(w, 'disk02', TOKEN2)).status).toBe(502);
  });

  it('refuses a malformed token before asking Google anything', async () => {
    const w = world();
    const g = fakeGoogle(w);
    for (const t of ['short', '../../../etc/passwd', 'a b c d e f g h i j k', 'x'.repeat(2001)]) {
      expect((await verify(w, 'disk02', t)).status, t).toBe(400);
    }
    expect(g.calls).toHaveLength(0);
  });

  it('does not replay a consumed licence-test pack on a strict service', async () => {
    const w = world();
    fakeGoogle(w).products[TOKEN] = purchased({ purchaseType: 0 });
    expect((await verify(w, 'hints_10')).status).toBe(200);
    w.env.ACCEPT_TEST_PURCHASES = 'false';
    expect((await verify(w, 'hints_10')).json.error).toBe('test_purchase_not_accepted');
  });

  it('refuses test purchases when the service is set to accept only real ones', async () => {
    const strict = world({ ACCEPT_TEST_PURCHASES: 'false' });
    const g = fakeGoogle(strict);
    g.products[TOKEN] = purchased({ purchaseType: 0 }); // 0 = a licence tester's test purchase
    const r = await verify(strict, 'disk02');
    expect([r.status, r.json.error]).toEqual([400, 'test_purchase_not_accepted']);
    g.products[TOKEN2] = purchased();
    expect((await verify(strict, 'disk02', TOKEN2)).status).toBe(200);
    const open = world();
    fakeGoogle(open).products[TOKEN] = purchased({ purchaseType: 0 });
    expect((await verify(open, 'disk03')).status).toBe(200);
  });

  it('attaches to the logged-in account', async () => {
    const w = world();
    fakeGoogle(w).products[TOKEN] = purchased();
    const { token, accountId } = await w.signup('ALICE');
    expect((await verify(w, 'disk02', TOKEN, token, { accountId })).json.attached).toBe(true);
    expect((await w.get('/v1/entitlements', { token })).json.owned).toEqual(['disk02']);
  });
});

describe('Google: settling with Google only once the purchase is safely recorded', () => {
  it('does not acknowledge or consume anything that is refused (a test purchase on a live service, or another account\'s receipt)', async () => {
    const strict = world({ ACCEPT_TEST_PURCHASES: 'false' });
    const g = fakeGoogle(strict);
    g.products[TOKEN] = purchased({ purchaseType: 0 });
    expect((await verify(strict, 'hints_10')).status).toBe(400);
    expect(g.calls.some((c) => c.path.includes(':consume') || c.path.includes(':acknowledge'))).toBe(false);

    const w = world();
    const g2 = fakeGoogle(w);
    const a = await w.signup('ALICE');
    const b = await w.signup('BOBBY');
    g2.products[TOKEN2] = purchased();
    expect((await verify(w, 'disk02', TOKEN2, a.token)).status).toBe(200);
    const before = g2.calls.length;
    g2.products[TOKEN2] = purchased({ acknowledgementState: 0 });
    expect((await verify(w, 'disk02', TOKEN2, b.token)).json.error).toBe('receipt_claimed');
    expect(g2.calls.slice(before).some((c) => c.path.includes(':acknowledge'))).toBe(false);
  });

  it('records the purchase even when Google cannot be told yet, and tries again later: on the next check, and in the daily job', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.products[TOKEN] = purchased();
    // Google answers the lookup but fails the acknowledge call.
    const ok = w.outside;
    let broken = true;
    w.outside = (url, init) => (broken && url.endsWith(':acknowledge') ? jsonReply({ error: 'backend' }, 503) : ok(url, init));
    const r = await verify(w, 'disk02');
    expect(r.status).toBe(200); // the player has what they paid for
    expect(r.json.grants.owned).toEqual(['disk02']);
    const unsettled = () => w.db.prepare('SELECT settled_at FROM purchases').first<{ settled_at: number | null }>();
    expect((await unsettled())!.settled_at).toBeNull();

    // The daily job retries; Google is still down: still unsettled.
    expect(await settleBacklog(w.env, jobDeps(w))).toBe(0);
    expect((await unsettled())!.settled_at).toBeNull();
    // Google comes back: the job settles it.
    broken = false;
    w.advance(DAY);
    expect(await settleBacklog(w.env, jobDeps(w))).toBe(1);
    expect((await unsettled())!.settled_at).toBe(w.clock.now);
    expect(w.outbound.filter((c) => c.url.endsWith(':acknowledge')).length).toBe(3); // the check, the job while Google was down, the job when it was up
    // Nothing left to do.
    expect(await settleBacklog(w.env, jobDeps(w))).toBe(0);
  });

  /** Google answers the lookups, but every acknowledge or consume call gets `status` for as long as `broken.on` is true. */
  function settleCallsFail(w: World, status: number) {
    const inner = w.outside;
    const state = { on: true };
    w.outside = (url, init) => (state.on && /:(acknowledge|consume)$/.test(url) ? jsonReply({ error: { message: 'refused' } }, status) : inner(url, init));
    return state;
  }
  const settledAt = (w: World) => w.db.prepare('SELECT settled_at FROM purchases').first<{ settled_at: number | null }>().then((r) => r!.settled_at);

  it('a consume that Google refuses (400, 404) is not a settled purchase: it stays in the daily job\'s queue until Google accepts it', async () => {
    for (const status of [400, 404]) {
      await clearDb();
      const w = world();
      const g = fakeGoogle(w);
      g.products[TOKEN] = purchased();
      const down = settleCallsFail(w, status);
      const r = await verify(w, 'hints_10');
      expect(r.status).toBe(200);
      expect(r.json.grants.tokens).toBe(10); // what was paid for is still delivered
      expect(await settledAt(w), `status ${status}`).toBeNull();
      expect(await settleBacklog(w.env, jobDeps(w)), `status ${status}`).toBe(0); // Google still says no: still in the queue
      expect(await settledAt(w)).toBeNull();
      down.on = false;
      expect(await settleBacklog(w.env, jobDeps(w))).toBe(1);
      expect(await settledAt(w)).toBe(w.clock.now);
      expect(g.calls.filter((c) => c.path.endsWith(':consume')).length).toBeGreaterThanOrEqual(1);
    }
  });

  it('the same for an acknowledge of a disk or a subscription that Google refuses', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.products[TOKEN] = purchased();
    g.subs[TOKEN2] = subscription('locknet_monthly', T0 + 30 * DAY, { acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING' });
    const down = settleCallsFail(w, 400);
    expect((await verify(w, 'disk02')).status).toBe(200);
    expect((await verify(w, 'locknet_monthly', TOKEN2)).status).toBe(200);
    const rows = () => w.db.prepare('SELECT settled_at FROM purchases ORDER BY id').all<{ settled_at: number | null }>().then((r) => r.results.map((x) => x.settled_at));
    expect(await rows()).toEqual([null, null]);
    down.on = false;
    expect(await settleBacklog(w.env, jobDeps(w))).toBe(2);
    expect(await rows()).toEqual([w.clock.now, w.clock.now]);
  });

  it('a purchase Google already shows as acknowledged or consumed is settled without a call: that is Google\'s own word', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.products[TOKEN] = purchased({ acknowledgementState: 1 });
    await verify(w, 'disk02');
    expect(g.calls.some((c) => c.path.endsWith(':acknowledge'))).toBe(false);
    expect(await settledAt(w)).toBe(w.clock.now);

    // A pack the player's own device already consumed: the daily job asks Google, and is told so.
    await clearDb();
    g.products[TOKEN2] = purchased();
    const down = settleCallsFail(w, 500);
    await verify(w, 'hints_10', TOKEN2);
    down.on = false;
    g.products[TOKEN2] = purchased({ acknowledgementState: 1, consumptionState: 1 });
    const before = g.calls.length;
    expect(await settleBacklog(w.env, jobDeps(w))).toBe(1);
    expect(g.calls.slice(before).some((c) => c.method === 'POST')).toBe(false); // looked up, nothing to send
    expect(await settledAt(w)).toBe(w.clock.now);
  });

  it('the daily job does not settle what Google cannot find (an unknown or expired token), and does not stop at it', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.products[TOKEN] = purchased();
    g.products[TOKEN2] = purchased();
    const down = settleCallsFail(w, 503);
    await verify(w, 'disk02', TOKEN);
    await verify(w, 'disk03', TOKEN2);
    down.on = false;
    delete g.products[TOKEN]; // Google has forgotten the first one
    expect(await settleBacklog(w.env, jobDeps(w))).toBe(1);
    const rows = await w.db.prepare('SELECT transaction_id, settled_at FROM purchases ORDER BY id').all<{ transaction_id: string; settled_at: number | null }>();
    expect(rows.results.map((r) => [r.transaction_id, r.settled_at !== null])).toEqual([[TOKEN, false], [TOKEN2, true]]);
  });

  it('the daily job leaves alone what is settled, refunded or older than the 3 days Google allows', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.products[TOKEN] = purchased();
    await verify(w, 'disk02'); // settled at once
    g.products[TOKEN2] = purchased({ acknowledgementState: 0 });
    const now = w.clock.now;
    await w.db.batch([
      w.db.prepare("INSERT INTO purchases (platform, transaction_id, product_id, kind, granted, status, created_at, updated_at) VALUES ('google', 'oldtoken.aaaaaaaaaaaa', 'disk02', 'non_consumable', '[]', 'active', ?, ?)").bind(now - 4 * DAY, now - 4 * DAY),
      w.db.prepare("INSERT INTO purchases (platform, transaction_id, product_id, kind, granted, status, created_at, updated_at) VALUES ('google', 'refunded.aaaaaaaaaa', 'disk03', 'non_consumable', '[]', 'revoked', ?, ?)").bind(now - DAY, now - DAY),
    ]);
    const before = g.calls.length;
    expect(await settleBacklog(w.env, jobDeps(w))).toBe(0);
    expect(g.calls.length).toBe(before); // not one call to Google
  });

  it('grants only a purchase that Google says is purchased: a missing or odd state is not trusted', async () => {
    const w = world();
    const g = fakeGoogle(w);
    for (const state of [undefined, 3, -1, '0', null]) {
      g.products[TOKEN] = { acknowledgementState: 0, purchaseState: state };
      const r = await verify(w, 'disk02');
      expect([r.status, r.json.error], String(state)).toEqual([502, 'google_error']);
    }
    expect((await w.db.prepare('SELECT COUNT(*) AS n FROM purchases').first<{ n: number }>())!.n).toBe(0);
  });
});

describe('Google: a lost reply for a hint pack that Google has already consumed', () => {
  const CLAIM = 'claim-aaaaaaaaaaaaaaaa';
  const OTHER = 'claim-bbbbbbbbbbbbbbbb';
  const pack = (w: World, claimId?: string, token?: string, productId = 'hints_10', transaction = TOKEN) => verify(w, productId, transaction, token, claimId ? { claimId } : {});

  /** The Play API after the purchase was consumed: it no longer answers for the token. */
  function consumed(g: Fake, token = TOKEN) { delete g.products[token]; }

  it('the same claim asking again still gets its tokens: the recorded purchase is served before Google is asked anything', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.products[TOKEN] = purchased();
    const first = await pack(w, CLAIM);
    expect([first.json.grants.tokens, first.json.delivery]).toEqual([10, 'delivered']);
    expect(g.calls).toContainEqual({ method: 'POST', path: `purchases/products/hints_10/tokens/${TOKEN}:consume` }); // consumed BEFORE the reply
    // ... the reply never arrived, and Google will not answer for a consumed token (404): the retry must not need Google.
    consumed(g);
    const before = w.outbound.length;
    const retry = await pack(w, CLAIM);
    expect([retry.status, retry.json.grants.tokens, retry.json.delivery]).toEqual([200, 10, 'repeated']);
    expect(retry.json.replay).toBe(true);
    expect(w.outbound.slice(before).filter((c) => c.url.includes('/purchases/products/') && !(c.init?.method === 'POST'))).toEqual([]); // no lookup at all
  });

  it('with Google down or erroring the retry is the same; a different claim gets 0 and the reason, not an error', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.products[TOKEN] = purchased();
    await pack(w, CLAIM);
    g.fail = 503;
    expect((await pack(w, CLAIM)).json.grants.tokens).toBe(10);
    const other = await pack(w, OTHER);
    expect([other.status, other.json.grants.tokens, other.json.delivery]).toEqual([200, 0, 'already_delivered']);
    expect((await pack(w)).json.delivery).toBe('already_delivered');
  });

  it('a token that was never recorded is still looked up (and an unknown one is still 404)', async () => {
    const w = world();
    const g = fakeGoogle(w);
    const unknown = await pack(w, CLAIM);
    expect([unknown.status, unknown.json.error]).toEqual([404, 'unknown_transaction']);
    g.products[TOKEN] = purchased();
    expect((await pack(w, CLAIM)).json.grants.tokens).toBe(10);
  });

  it('respects a refund: a voided purchase is refused even though Google can no longer be asked', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.products[TOKEN] = purchased();
    await pack(w, CLAIM);
    consumed(g);
    const data = toB64(utf8(JSON.stringify({ version: '1.0', packageName: PKG, voidedPurchaseNotification: { purchaseToken: TOKEN, orderId: 'GPA.1', productType: 2, refundType: 1 } })));
    await w.post('/v1/google/rtdn?key=rtdn-test-secret-value-1234567890', { message: { data, messageId: '1' } });
    const r = await pack(w, CLAIM);
    expect([r.status, r.json.error]).toEqual([403, 'purchase_revoked']);
  });

  it('keeps the rules about accounts and products: another account\'s receipt, the wrong product, the owner\'s login', async () => {
    const w = world();
    const g = fakeGoogle(w);
    const a = await w.signup('ALICE');
    const b = await w.signup('BOBBY');
    g.products[TOKEN] = purchased();
    expect((await pack(w, CLAIM, a.token)).json).toMatchObject({ attached: true, delivery: 'delivered', grants: { tokens: 10 } });
    consumed(g);
    expect((await pack(w, CLAIM, b.token)).json.error).toBe('receipt_claimed');
    expect((await pack(w, CLAIM)).json).toMatchObject({ delivery: 'account_only', grants: { tokens: 0 } }); // belongs to Alice: not to someone who only holds the token
    expect((await pack(w, CLAIM, a.token)).json).toMatchObject({ delivery: 'repeated', grants: { tokens: 10 } });
    expect((await pack(w, CLAIM, a.token, 'hints_50')).json.error).toBe('product_mismatch');
  });

  it('a purchase verified anonymously and recorded is attached by a later login without asking Google', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.products[TOKEN] = purchased();
    await pack(w, CLAIM);
    consumed(g);
    const a = await w.signup('ALICE');
    expect((await pack(w, OTHER, a.token)).json).toMatchObject({ attached: true, delivery: 'already_delivered' });
    expect((await w.get('/v1/entitlements', { token: a.token })).json).toMatchObject({ tokens: 10, undelivered: [] });
  });

  it('a one-off product that is not a hint pack is still checked with Google each time (its refund state and acknowledgement matter)', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.products[TOKEN] = purchased();
    await verify(w, 'disk02');
    const before = g.calls.length;
    await verify(w, 'disk02');
    expect(g.calls.slice(before)).toContainEqual({ method: 'GET', path: `purchases/products/disk02/tokens/${TOKEN}` });
  });

  it('the player\'s next check also finishes the settling that failed the first time', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.products[TOKEN] = purchased();
    const down = (() => { const inner = w.outside; const s = { on: true }; w.outside = (u, i) => (s.on && u.endsWith(':consume') ? jsonReply({ error: 'x' }, 400) : inner(u, i)); return s; })();
    await pack(w, CLAIM);
    expect((await w.db.prepare('SELECT settled_at FROM purchases').first<{ settled_at: number | null }>())!.settled_at).toBeNull();
    down.on = false;
    const r = await pack(w, CLAIM); // answered from the ledger, and settled on the way
    expect(r.json.grants.tokens).toBe(10);
    expect((await w.db.prepare('SELECT settled_at FROM purchases').first<{ settled_at: number | null }>())!.settled_at).toBe(w.clock.now);
  });
});

describe('Google: subscriptions', () => {
  it('grants membership until the expiry Google reports, and acknowledges the subscription', async () => {
    const w = world();
    const g = fakeGoogle(w);
    const end = T0 + 30 * DAY;
    g.subs[TOKEN] = subscription('locknet_monthly', end, { acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING' });
    const r = await verify(w, 'locknet_monthly');
    expect(r.json).toMatchObject({ ok: true, transactionId: TOKEN, grants: { owned: [], tokens: 0, member: { plan: 'monthly', until: end } } });
    expect(g.calls).toContainEqual({ method: 'GET', path: `purchases/subscriptionsv2/tokens/${TOKEN}` });
    expect(g.calls).toContainEqual({ method: 'POST', path: `purchases/subscriptions/locknet_monthly/tokens/${TOKEN}:acknowledge` });
  });

  it('keeps access through a cancellation and a grace period, and ends it for a hold, a pause or expiry', async () => {
    const w = world();
    const g = fakeGoogle(w);
    const end = T0 + 10 * DAY;
    const states: [string, boolean][] = [
      ['SUBSCRIPTION_STATE_ACTIVE', true], ['SUBSCRIPTION_STATE_CANCELED', true], ['SUBSCRIPTION_STATE_IN_GRACE_PERIOD', true],
      ['SUBSCRIPTION_STATE_ON_HOLD', false], ['SUBSCRIPTION_STATE_PAUSED', false], ['SUBSCRIPTION_STATE_EXPIRED', false],
    ];
    for (const [i, [state, entitled]] of states.entries()) {
      const tok = `subscriptiontoken${i}.abcdefghij`;
      g.subs[tok] = subscription('locknet_yearly', end, { subscriptionState: state });
      const r = await verify(w, 'locknet_yearly', tok);
      expect(r.status, state).toBe(200);
      expect(r.json.grants.member, state).toEqual(entitled ? { plan: 'yearly', until: end } : null);
    }
  });

  it('refuses a pending subscription, and one for a different product than the player says', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.subs[TOKEN] = subscription('locknet_monthly', T0 + DAY, { subscriptionState: 'SUBSCRIPTION_STATE_PENDING' });
    expect((await verify(w, 'locknet_monthly')).json.error).toBe('not_paid');
    g.subs[TOKEN2] = subscription('locknet_monthly', T0 + 30 * DAY);
    const r = await verify(w, 'locknet_yearly', TOKEN2); // a monthly token offered for the dearer yearly product
    expect([r.status, r.json.error]).toEqual([400, 'product_mismatch']);
    expect((await w.db.prepare('SELECT COUNT(*) AS n FROM purchases').first<{ n: number }>())!.n).toBe(0);
  });

  it('a later check moves the end date to what Google now says, even if that is earlier (Google is the authority)', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.subs[TOKEN] = subscription('locknet_monthly', T0 + 30 * DAY);
    await verify(w, 'locknet_monthly');
    g.subs[TOKEN] = subscription('locknet_monthly', T0 + 10 * DAY, { subscriptionState: 'SUBSCRIPTION_STATE_CANCELED' });
    expect((await verify(w, 'locknet_monthly')).json.grants.member.until).toBe(T0 + 10 * DAY);
  });
});

describe('Google: real-time developer notifications', () => {
  const push = (w: World, notification: Record<string, unknown>, key: string | null = 'rtdn-test-secret-value-1234567890', raw?: string) => {
    const data = raw ?? toB64(utf8(JSON.stringify({ version: '1.0', packageName: PKG, eventTimeMillis: String(T0), ...notification })));
    return w.post(`/v1/google/rtdn${key === null ? '' : `?key=${key}`}`, { message: { data, messageId: '1' }, subscription: 'projects/p/subscriptions/s' });
  };
  const status = async (w: World, token: string) => (await w.get('/v1/entitlements', { token })).json;

  async function member(w: World, g: Fake, end = T0 + 30 * DAY) {
    const { token, accountId } = await w.signup('ALICE');
    g.subs[TOKEN] = subscription('locknet_monthly', end);
    await verify(w, 'locknet_monthly', TOKEN, token, { accountId });
    return token;
  }

  it('is authenticated by the secret in the URL, compared safely', async () => {
    const w = world();
    fakeGoogle(w);
    expect((await push(w, { testNotification: { version: '1.0' } }, null)).status).toBe(401);
    expect((await push(w, { testNotification: { version: '1.0' } }, 'wrong')).status).toBe(401);
    expect((await push(w, { testNotification: { version: '1.0' } }, 'rtdn-test-secret-value-1234567891')).status).toBe(401);
    const ok = await push(w, { testNotification: { version: '1.0' } });
    expect([ok.status, ok.json.received]).toEqual([200, true]);
    const off = new World({ GOOGLE_RTDN_SECRET: undefined });
    expect((await push(off, { testNotification: {} })).status).toBe(503);
  });

  it('a renewal notification makes the server look the subscription up again and extend it', async () => {
    const w = world();
    const g = fakeGoogle(w);
    const token = await member(w, g);
    g.subs[TOKEN] = subscription('locknet_monthly', T0 + 60 * DAY);
    const r = await push(w, { subscriptionNotification: { version: '1.0', notificationType: 2, purchaseToken: TOKEN, subscriptionId: 'locknet_monthly' } });
    expect(r.json).toMatchObject({ ok: true, known: true });
    expect((await status(w, token)).member).toEqual({ plan: 'monthly', until: T0 + 60 * DAY });
  });

  it('an expiry notification ends the membership when Google says it is no longer entitled', async () => {
    const w = world();
    const g = fakeGoogle(w);
    const token = await member(w, g, T0 + 5 * DAY);
    w.advance(6 * DAY);
    g.subs[TOKEN] = subscription('locknet_monthly', T0 + 5 * DAY, { subscriptionState: 'SUBSCRIPTION_STATE_EXPIRED' });
    await push(w, { subscriptionNotification: { version: '1.0', notificationType: 13, purchaseToken: TOKEN, subscriptionId: 'locknet_monthly' } });
    expect((await status(w, token)).member).toBeNull();
  });

  it('keeps repeated voids before the first verification', async () => {
    const w = world();
    const g = fakeGoogle(w);
    g.products[TOKEN] = purchased();
    const { token } = await w.signup('ALICE');
    for (let i = 0; i < 2; i++) await push(w, { voidedPurchaseNotification: { purchaseToken: TOKEN } });
    expect((await verify(w, 'disk02', TOKEN, token)).json.error).toBe('purchase_revoked');
    expect((await status(w, token)).owned).toEqual([]);
  });

  it('a voided purchase (refund, chargeback) takes the purchase away', async () => {
    const w = world();
    const g = fakeGoogle(w);
    const { token, accountId } = await w.signup('ALICE');
    g.products[TOKEN] = purchased();
    await verify(w, 'disk02', TOKEN, token, { accountId });
    expect((await status(w, token)).owned).toEqual(['disk02']);
    await push(w, { voidedPurchaseNotification: { purchaseToken: TOKEN, orderId: 'GPA.1', productType: 2, refundType: 1 } });
    expect((await status(w, token)).owned).toEqual([]);
    expect((await verify(w, 'disk02', TOKEN, token)).json.error).toBe('purchase_revoked');
  });

  it('a voided subscription ends the membership at once', async () => {
    const w = world();
    const g = fakeGoogle(w);
    const token = await member(w, g);
    expect((await status(w, token)).member).not.toBeNull();
    await push(w, { voidedPurchaseNotification: { purchaseToken: TOKEN, orderId: 'GPA.2', productType: 1, refundType: 1 } });
    expect((await status(w, token)).member).toBeNull();
  });

  it('a cancelled one-time purchase takes it away; unknown tokens and other notices are acknowledged', async () => {
    const w = world();
    const g = fakeGoogle(w);
    const { token, accountId } = await w.signup('ALICE');
    g.products[TOKEN] = purchased();
    await verify(w, 'disk02', TOKEN, token, { accountId });
    await push(w, { oneTimeProductNotification: { version: '1.0', notificationType: 2, purchaseToken: TOKEN, sku: 'disk02' } });
    expect((await status(w, token)).owned).toEqual([]);
    expect((await push(w, { subscriptionNotification: { purchaseToken: 'unknowntoken.abcdefghij' } })).json).toMatchObject({ ok: true, known: false });
    expect((await push(w, { voidedPurchaseNotification: { purchaseToken: 'unknowntoken.abcdefghij' } })).json).toMatchObject({ ok: true, known: false });
    expect((await push(w, { somethingNew: {} })).json).toMatchObject({ ok: true, ignored: 'unhandled' });
  });

  it('refuses a notification for another app and a body that is not a notification', async () => {
    const w = world();
    fakeGoogle(w);
    const other = await push(w, { packageName: 'com.someone.else', testNotification: {} });
    expect([other.status, other.json.error]).toEqual([400, 'package_mismatch']);
    expect((await push(w, {}, 'rtdn-test-secret-value-1234567890', '!!!notbase64!!!')).json.error).toBe('bad_notification');
    expect((await push(w, {}, 'rtdn-test-secret-value-1234567890', toB64(utf8('not json')))).json.error).toBe('bad_notification');
    expect((await w.post('/v1/google/rtdn?key=rtdn-test-secret-value-1234567890', { message: {} })).json.error).toBe('bad_notification');
  });

  it('answers 5xx when Google cannot be reached, so Pub/Sub delivers the notification again', async () => {
    const w = world();
    const g = fakeGoogle(w);
    await member(w, g);
    g.fail = 503;
    const r = await push(w, { subscriptionNotification: { purchaseToken: TOKEN } });
    expect(r.status).toBe(502);
  });
});
