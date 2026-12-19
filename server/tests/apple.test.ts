// Apple, with a TEST certificate chain shaped like Apple's (tests/fixtures/make-apple-fixtures.mjs).
// What these tests cannot prove: that the REAL Apple certificates and real sandbox receipts verify.
// That needs the real Apple Root CA - G3 file and a sandbox purchase (see docs/LOCKNET.md).

import { describe, it, expect } from 'vitest';
import { World, T0, DAY, pki, clearDb } from './helpers';
import { fromB64, toB64u, utf8 } from '../src/crypto';

type Chain = typeof pki.good;

async function jws(payload: unknown, chain: Chain = pki.good, o: { x5c?: string[]; alg?: string; signWith?: string } = {}): Promise<string> {
  const header = { alg: o.alg ?? 'ES256', x5c: o.x5c ?? [chain.leaf, chain.intermediate, chain.root] };
  const head = `${toB64u(utf8(JSON.stringify(header)))}.${toB64u(utf8(JSON.stringify(payload)))}`;
  const key = await crypto.subtle.importKey('pkcs8', fromB64(o.signWith ?? chain.leafPkcs8)!, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(head)));
  return `${head}.${toB64u(sig)}`;
}

const tx = (over: Record<string, unknown> = {}) => ({
  transactionId: '2000000111', originalTransactionId: '2000000111', bundleId: 'com.test.doscape', productId: 'disk02',
  purchaseDate: T0 - 1000, signedDate: T0, type: 'Non-Consumable', environment: 'Production', ...over,
});
const sub = (over: Record<string, unknown> = {}) =>
  tx({ transactionId: 'T1', originalTransactionId: 'OT1', productId: 'locknet_monthly', type: 'Auto-Renewable Subscription', expiresDate: T0 + 30 * DAY, ...over });

const verify = (w: World, transaction: string, productId: string, token?: string, extra: Record<string, unknown> = {}) =>
  w.post('/v1/purchases/verify', { platform: 'apple', productId, transaction, ...extra }, { token });

describe('Apple: verifying a signed transaction', () => {
  it('refreshes only authentic guest purchases and withdraws refunded coverage', async () => {
    const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
    const w = new World({ ENTITLEMENT_JWK: JSON.stringify(await crypto.subtle.exportKey('jwk', keys.privateKey)) });
    const refresh = (proof: Record<string, unknown>) => w.post('/v1/purchases/refresh', proof);
    const proof = (await verify(w, await jws(sub()), 'locknet_monthly')).json.proof;
    expect(JSON.parse((await refresh(proof)).json.proof.data).grants.member.until).toBe(T0 + 30 * DAY);
    expect((await refresh({ ...proof, data: proof.data + ' ' })).status).toBe(400);
    await w.db.prepare("UPDATE purchases SET status = 'revoked' WHERE transaction_id = 'OT1'").run();
    expect((await refresh(proof)).json).toEqual({ ok: true, proof: null });

    const a = await w.signup('ALICE');
    const disk = await jws(tx());
    const guest = (await verify(w, disk, 'disk02')).json.proof;
    const attached = (await verify(w, disk, 'disk02', a.token)).json.proof;
    expect((await refresh(guest)).json.proof).toBeNull();
    expect((await refresh(attached)).status).toBe(400);
    const snapshot = (await w.get('/v1/entitlements', { token: a.token })).json.proof;
    expect(JSON.parse(snapshot.data).grants).toEqual({ owned: ['disk02'], member: null, tokens: 0 });
  });
  it('requires the signed StoreKit owner before attaching a purchase', async () => {
    const w = new World();
    const a = await w.signup('ALICE');
    const b = await w.signup('BOBBY');
    const uuid = a.accountId.toUpperCase().replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
    const proof = await jws(tx({ appAccountToken: uuid }));
    expect((await verify(w, proof, 'disk02', b.token)).status).toBe(409);
    expect((await verify(w, proof, 'disk02')).status).toBe(401);
    expect((await verify(w, proof, 'disk02', a.token)).json.attached).toBe(true);
  });

  it('requires a login for replays of an attached membership even without a store owner', async () => {
    const w = new World();
    const a = await w.signup('ALICE');
    const proof = await jws(sub());
    expect((await verify(w, proof, 'locknet_monthly', a.token)).json.attached).toBe(true);
    expect((await verify(w, proof, 'locknet_monthly')).status).toBe(401);
  });
  it('grants a non-consumable, and a replay grants it again but records nothing new', async () => {
    const w = new World();
    const r = await verify(w, await jws(tx()), 'disk02');
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true, transactionId: '2000000111', grants: { owned: ['disk02'], member: null, tokens: 0 }, replay: false });
    const again = await verify(w, await jws(tx()), 'disk02');
    expect(again.json).toMatchObject({ ok: true, replay: true, grants: { owned: ['disk02'] } });
    expect((await w.db.prepare('SELECT COUNT(*) AS n FROM purchases').first<{ n: number }>())!.n).toBe(1);
  });

  it('grants a consumable once: the same receipt again gives 0 tokens', async () => {
    const w = new World();
    const t = await jws(tx({ transactionId: '3000000001', originalTransactionId: '3000000001', productId: 'hints_50', type: 'Consumable' }));
    expect((await verify(w, t, 'hints_50')).json.grants).toEqual({ owned: [], member: null, tokens: 50 });
    expect((await verify(w, t, 'hints_50')).json.grants.tokens).toBe(0);
    // A new purchase of the same pack is a new transaction and grants again.
    const t2 = await jws(tx({ transactionId: '3000000002', originalTransactionId: '3000000002', productId: 'hints_50', type: 'Consumable' }));
    expect((await verify(w, t2, 'hints_50')).json.grants.tokens).toBe(50);
  });

  it('grants a subscription, extends it when a renewal receipt arrives, and never shortens it with an older receipt', async () => {
    const w = new World();
    const first = T0 + 30 * DAY;
    const r1 = await verify(w, await jws(sub({ expiresDate: first })), 'locknet_monthly');
    expect(r1.json).toMatchObject({ transactionId: 'OT1', grants: { member: { plan: 'monthly', until: first } } }); // the subscription is keyed by its ORIGINAL transaction
    const second = first + 30 * DAY;
    const r2 = await verify(w, await jws(sub({ transactionId: 'T2', expiresDate: second })), 'locknet_monthly');
    expect(r2.json.grants.member.until).toBe(second);
    expect(r2.json.replay).toBe(true);
    const old = await verify(w, await jws(sub({ expiresDate: first })), 'locknet_monthly');
    expect(old.json.grants.member.until).toBe(second);
    expect((await w.db.prepare('SELECT COUNT(*) AS n FROM purchases').first<{ n: number }>())!.n).toBe(1);
  });

  it('knows the yearly plan, and says no membership for a subscription that has already run out', async () => {
    const w = new World();
    const y = await verify(w, await jws(sub({ productId: 'locknet_yearly', originalTransactionId: 'OT9', expiresDate: T0 + 365 * DAY })), 'locknet_yearly');
    expect(y.json.grants.member).toEqual({ plan: 'yearly', until: T0 + 365 * DAY });
    const expired = await verify(w, await jws(sub({ originalTransactionId: 'OT8', expiresDate: T0 - DAY })), 'locknet_monthly');
    expect(expired.status).toBe(200);
    expect(expired.json.grants.member).toBeNull();
  });

  it('checks the app, the product and the kind of product', async () => {
    const w = new World();
    const wrongApp = await verify(w, await jws(tx({ bundleId: 'com.someone.else' })), 'disk02');
    expect([wrongApp.status, wrongApp.json.error]).toEqual([400, 'bundle_mismatch']);
    const wrongProduct = await verify(w, await jws(tx({ productId: 'disk03' })), 'disk02');
    expect([wrongProduct.status, wrongProduct.json.error]).toEqual([400, 'product_mismatch']);
    const unknown = await verify(w, await jws(tx({ productId: 'gems_1000' })), 'disk02');
    expect(unknown.json.error).toBe('unknown_product');
    // A consumable product id signed as a non-consumable (or the other way) is not what the catalog sells.
    const kind = await verify(w, await jws(tx({ productId: 'hints_10', type: 'Non-Consumable' })), 'hints_10');
    expect([kind.status, kind.json.error]).toEqual([400, 'product_type_mismatch']);
    const renewing = await verify(w, await jws(tx({ type: 'Non-Renewing Subscription' })), 'disk02');
    expect(renewing.json.error).toBe('product_type_mismatch');
    expect((await w.db.prepare('SELECT COUNT(*) AS n FROM purchases').first<{ n: number }>())!.n).toBe(0);
  });

  it('refuses a refunded transaction', async () => {
    const w = new World();
    const r = await verify(w, await jws(tx({ revocationDate: T0 - 1000 })), 'disk02');
    expect([r.status, r.json.error]).toEqual([403, 'purchase_revoked']);
  });

  it('withdraws sandbox content and membership on the next strict sync, preserving live purchases', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    const ent = async () => (await w.get('/v1/entitlements', { token })).json;
    await verify(w, await jws(tx({ environment: 'Sandbox' })), 'disk02', token);
    await verify(w, await jws(sub({ environment: 'Sandbox' })), 'locknet_monthly', token);
    const live = await jws(tx({ transactionId: 'live', productId: 'disk03' }));
    await verify(w, live, 'disk03', token);
    expect(await ent()).toMatchObject({ owned: ['disk02', 'disk03'], member: { plan: 'monthly' } });
    w.env.ACCEPT_TEST_PURCHASES = 'false';
    expect(await ent()).toMatchObject({ owned: ['disk03'], revoked: ['disk02'], member: null });
    await w.db.prepare("UPDATE purchases SET is_test = NULL WHERE transaction_id = 'live'").run();
    expect((await ent()).owned).toEqual([]);
    expect((await verify(w, live, 'disk03', token)).status).toBe(200);
    expect((await ent()).owned).toEqual(['disk03']);
  });

  it('accepts sandbox purchases only when the service is set to', async () => {
    const strict = new World({ ACCEPT_TEST_PURCHASES: 'false' });
    for (const environment of ['Sandbox', 'Xcode', 'LocalTesting']) {
      const r = await verify(strict, await jws(tx({ environment })), 'disk02');
      expect([r.status, r.json.error], environment).toEqual([400, 'test_purchase_not_accepted']);
    }
    expect((await verify(strict, await jws(tx({ environment: 'Production' })), 'disk02')).status).toBe(200);
    const open = new World();
    expect((await verify(open, await jws(tx({ transactionId: '77', environment: 'Sandbox' })), 'disk02')).status).toBe(200);
  });

  it('attaches to the logged-in account, and the account then owns it', async () => {
    const w = new World();
    const { token, accountId } = await w.signup('ALICE');
    const r = await verify(w, await jws(tx()), 'disk02', token, { accountId });
    expect(r.json.attached).toBe(true);
    expect((await w.get('/v1/entitlements', { token })).json).toEqual({ ok: true, owned: ['disk02'], member: null, tokens: 0, revoked: [], undelivered: [] });
  });
});

describe('Apple: the JWS has to be Apple\'s', () => {
  const refuses = async (w: World, token: string, code: string, status = 400) => {
    const r = await verify(w, token, 'disk02');
    expect([r.status, r.json.error]).toEqual([status, code]);
    expect((await w.db.prepare('SELECT COUNT(*) AS n FROM purchases').first<{ n: number }>())!.n).toBe(0);
  };

  it('refuses a chain that does not end at the Apple root we were given', async () => {
    await refuses(new World(), await jws(tx(), pki.other), 'untrusted_chain');
  });

  it('refuses a payload changed after signing', async () => {
    const w = new World();
    const good = await jws(tx());
    const [h, , s] = good.split('.');
    const forged = `${h}.${toB64u(utf8(JSON.stringify(tx({ productId: 'boxset' }))))}.${s}`;
    await refuses(w, forged, 'bad_signature');
  });

  it('refuses a signature made with some other key, even under Apple\'s certificates', async () => {
    await refuses(new World(), await jws(tx(), pki.good, { signWith: pki.other.leafPkcs8 }), 'bad_signature');
  });

  it('refuses a leaf swapped in from another chain, or a chain with a missing or reordered certificate', async () => {
    const g = pki.good;
    await refuses(new World(), await jws(tx(), g, { x5c: [pki.other.leaf, g.intermediate, g.root] }), 'untrusted_chain');
    await refuses(new World(), await jws(tx(), g, { x5c: [g.leaf, g.root] }), 'untrusted_chain');
    await refuses(new World(), await jws(tx(), g, { x5c: [g.intermediate, g.leaf, g.root] }), 'untrusted_chain');
    await refuses(new World(), await jws(tx(), g, { x5c: [g.leaf, g.intermediate, g.root, g.root] }), 'untrusted_chain');
    await refuses(new World(), await jws(tx(), g, { x5c: ['!!!', g.intermediate, g.root] }), 'untrusted_chain');
  });

  it('refuses a leaf that is not an App Store signing certificate (no Apple marker)', async () => {
    const w = new World({ APPLE_ROOT_CA_G3_BASE64: pki.noMark.root });
    await refuses(w, await jws(tx(), pki.noMark), 'untrusted_chain');
  });

  it('refuses a leaf certificate that had expired when Apple signed, but accepts an old receipt signed while it was valid', async () => {
    const w = new World({ APPLE_ROOT_CA_G3_BASE64: pki.expired.root });
    await refuses(w, await jws(tx({ signedDate: T0 }), pki.expired), 'untrusted_chain'); // signed in 2026, leaf ended 2024
    const old = await verify(w, await jws(tx({ signedDate: Date.UTC(2023, 5, 1) }), pki.expired), 'disk02');
    expect(old.status).toBe(200);
  });

  it('refuses anything that is not an ES256 JWS', async () => {
    const w = new World();
    await refuses(w, await jws(tx(), pki.good, { alg: 'none' }), 'bad_receipt');
    await refuses(w, await jws(tx(), pki.good, { alg: 'HS256' }), 'bad_receipt');
    await refuses(w, 'not.a.jws', 'bad_receipt');
    await refuses(w, 'only.two', 'bad_receipt');
    await refuses(w, '', 'bad_transaction' as string); // (an empty transaction is refused before it gets this far)
  });

  it('is not available until the Apple root certificate has been set up', async () => {
    const w = new World({ APPLE_ROOT_CA_G3_BASE64: '' });
    await refuses(w, await jws(tx()), 'not_configured', 503);
  });
});

describe('Apple: server notifications v2', () => {
  const note = async (w: World, type: string, signedTx: string | null, over: Record<string, unknown> = {}, subtype?: string) =>
    w.post('/v1/apple/notifications', {
      signedPayload: await jws({
        notificationType: type, subtype, notificationUUID: crypto.randomUUID(), signedDate: T0,
        data: { bundleId: 'com.test.doscape', environment: 'Production', ...(signedTx ? { signedTransactionInfo: signedTx } : {}) }, ...over,
      }),
    });

  async function member(w: World, expires = T0 + 30 * DAY) {
    const { token, accountId } = await w.signup('ALICE');
    await verify(w, await jws(sub({ expiresDate: expires })), 'locknet_monthly', token, { accountId });
    return token;
  }
  const status = async (w: World, token: string) => (await w.get('/v1/entitlements', { token })).json;

  it('DID_RENEW extends the membership of the account', async () => {
    const w = new World();
    const token = await member(w);
    const renewed = T0 + 60 * DAY;
    const r = await note(w, 'DID_RENEW', await jws(sub({ transactionId: 'T2', expiresDate: renewed })));
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true, known: true });
    expect((await status(w, token)).member).toEqual({ plan: 'monthly', until: renewed });
  });

  it('EXPIRED and a renewal that is not newer leave the end date alone', async () => {
    const w = new World();
    const token = await member(w, T0 + 5 * DAY);
    await note(w, 'DID_FAIL_TO_RENEW', await jws(sub({ expiresDate: T0 + 5 * DAY })), {}, 'GRACE_PERIOD');
    expect((await status(w, token)).member.until).toBe(T0 + 5 * DAY);
    w.advance(6 * DAY);
    await note(w, 'EXPIRED', await jws(sub({ expiresDate: T0 + 5 * DAY })), {}, 'VOLUNTARY');
    expect((await status(w, token)).member).toBeNull();
  });

  it('REFUND of a purchase takes it away, and the same receipt is refused afterwards', async () => {
    const w = new World();
    const { token, accountId } = await w.signup('ALICE');
    await verify(w, await jws(tx()), 'disk02', token, { accountId });
    expect((await status(w, token)).owned).toEqual(['disk02']);
    expect((await note(w, 'REFUND', await jws(tx({ revocationDate: T0 + 1000 })))).status).toBe(200);
    expect((await status(w, token)).owned).toEqual([]);
    const again = await verify(w, await jws(tx()), 'disk02', token);
    expect([again.status, again.json.error]).toEqual([403, 'purchase_revoked']);
    // Even a receipt that says nothing about the refund cannot bring it back.
  });

  it('REVOKE (family sharing ended) and a REFUND of a subscription end the membership now', async () => {
    const w = new World();
    const token = await member(w, T0 + 20 * DAY);
    await note(w, 'REVOKE', await jws(sub({ revocationDate: T0 + 100 })));
    expect((await status(w, token)).member).toBeNull();
    await clearDb();
    const w2 = new World();
    const token2 = await member(w2, T0 + 20 * DAY);
    await note(w2, 'REFUND', await jws(sub({ revocationDate: T0 + 100 })));
    expect((await status(w2, token2)).member).toBeNull();
  });

  it('answers 200 for a transaction it never saw, a TEST ping and a product that is not ours', async () => {
    const w = new World();
    const unknown = await note(w, 'DID_RENEW', await jws(sub({ originalTransactionId: 'NEVER' })));
    expect(unknown.json).toMatchObject({ ok: true, known: false });
    expect((await note(w, 'TEST', null)).json).toMatchObject({ ok: true, received: true });
    const other = await note(w, 'DID_RENEW', await jws(sub({ productId: 'other_product' })));
    expect(other.status).toBe(200);
    expect(other.json.ignored).toBe('unknown_product');
    expect((await note(w, 'ONE_TIME_CHARGE', null)).json.ignored).toBe('no_transaction');
  });

  it('the signature is the authentication: unsigned, forged or foreign notifications are refused', async () => {
    const w = new World();
    const token = await member(w);
    const forgedTx = await jws(sub({ transactionId: 'T3', expiresDate: T0 + 999 * DAY }), pki.other);
    const foreign = await note(w, 'DID_RENEW', forgedTx);
    expect(foreign.status).toBe(400);
    const forgedOuter = await w.post('/v1/apple/notifications', { signedPayload: await jws({ notificationType: 'DID_RENEW', data: { bundleId: 'com.test.doscape', signedTransactionInfo: await jws(sub({ expiresDate: T0 + 999 * DAY })) } }, pki.other) });
    expect(forgedOuter.status).toBe(400);
    expect((await w.post('/v1/apple/notifications', { signedPayload: 'nope' })).status).toBe(400);
    expect((await w.post('/v1/apple/notifications', {})).json.error).toBe('bad_notification');
    expect((await w.post('/v1/apple/notifications', { signedPayload: 12 })).json.error).toBe('bad_notification');
    expect((await status(w, token)).member.until).toBe(T0 + 30 * DAY);
  });

  it('refuses a notification for another app', async () => {
    const w = new World();
    const r = await w.post('/v1/apple/notifications', { signedPayload: await jws({ notificationType: 'DID_RENEW', data: { bundleId: 'com.someone.else' } }) });
    expect([r.status, r.json.error]).toEqual([400, 'bundle_mismatch']);
  });

  it('remembers a refund that arrives BEFORE the player checks the receipt, so the old receipt cannot be used afterwards', async () => {
    const w = new World();
    // The refund notification for a transaction we never saw ...
    const r = await note(w, 'REFUND', await jws(tx({ revocationDate: T0 + 1000 })));
    expect(r.json).toMatchObject({ ok: true, known: false });
    // ... then the player's game sends the receipt it had from before the refund (no revocationDate in it).
    const later = await verify(w, await jws(tx()), 'disk02');
    expect([later.status, later.json.error]).toEqual([403, 'purchase_revoked']);
    const row = await w.db.prepare('SELECT status, account_id FROM purchases').first<{ status: string; account_id: string | null }>();
    expect(row).toEqual({ status: 'revoked', account_id: null });
  });

  it('a refund and a check at the same moment: the purchase ends up revoked either way round', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    const [refund] = await Promise.all([
      note(w, 'REFUND', await jws(tx({ revocationDate: T0 + 1000 }))),
      verify(w, await jws(tx()), 'disk02', token),
      verify(w, await jws(tx()), 'disk02', token),
    ]);
    expect(refund.status).toBe(200);
    expect((await w.db.prepare('SELECT status FROM purchases').first<{ status: string }>())!.status).toBe('revoked');
    expect((await status(w, token)).owned).toEqual([]);
    expect((await status(w, token)).revoked).toEqual(['disk02']);
  });
});
