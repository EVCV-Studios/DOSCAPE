// Apple: checking a StoreKit 2 signed transaction (a JWS) and App Store Server Notifications v2.
//
// Apple signs these with a certificate chain carried in the JWS header (x5c: leaf, intermediate,
// root). We trust a JWS only if all of this holds:
//   * the root in the chain is byte-for-byte the Apple Root CA - G3 certificate we were given
//     (APPLE_ROOT_CA_G3_BASE64), so nobody can bring their own chain;
//   * the leaf is signed by the intermediate and the intermediate by the root (ECDSA);
//   * every certificate was valid when Apple signed the payload (its signedDate);
//   * the leaf and intermediate carry Apple's marker extensions (the "this is an App Store signing
//     certificate" OIDs), so an ordinary Apple developer certificate cannot be used;
//   * the JWS signature (ES256) checks out under the leaf's key.
// Then the payload must be for our app (bundle id), for the product the player says, and the
// right kind of product. It does not call the App Store Server API: a JWS Apple signed cannot be
// forged, and refunds and renewals arrive by notification (see docs/LOCKNET.md).

import type { Ctx, Env } from './env';
import { HttpError, isPlainObject, ok, readJson } from './http';
import { fromB64, fromB64u, fromUtf8, timingSafeEqual, utf8 } from './crypto';
import { productById } from './catalog';
import { revokePurchase, updatePurchase, type Verified } from './ledger';

type Json = Record<string, unknown>;

// ── A tiny DER reader: just enough of X.509 ───────────────────────────────

interface Tlv { tag: number; /** where the header starts */ at: number; /** content */ start: number; end: number }

function tlv(buf: Uint8Array, at: number): Tlv {
  if (at + 2 > buf.length) throw new Error('der');
  const tag = buf[at];
  let len = buf[at + 1];
  let p = at + 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n < 1 || n > 4 || p + n > buf.length) throw new Error('der');
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + buf[p++];
  }
  if (p + len > buf.length) throw new Error('der');
  return { tag, at, start: p, end: p + len };
}

function kids(buf: Uint8Array, parent: Tlv): Tlv[] {
  const out: Tlv[] = [];
  for (let at = parent.start; at < parent.end;) {
    const t = tlv(buf, at);
    out.push(t);
    at = t.end;
  }
  return out;
}

const hexOf = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const OID = {
  ecdsaSha256: '2a8648ce3d040302', ecdsaSha384: '2a8648ce3d040303',
  p256: '2a8648ce3d030107', p384: '2b81040022',
};
/** Apple's marker extensions (1.2.840.113635.100.6.11.1 on the signing certificate, 1.2.840.113635.100.6.2.1 on the intermediate). */
const APPLE_LEAF_MARK = Uint8Array.from([0x06, 0x0a, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x63, 0x64, 0x06, 0x0b, 0x01]);
const APPLE_INTERMEDIATE_MARK = Uint8Array.from([0x06, 0x0a, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x63, 0x64, 0x06, 0x02, 0x01]);

function contains(hay: Uint8Array, needle: Uint8Array): boolean {
  outer: for (let i = 0; i + needle.length <= hay.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

interface Cert {
  tbs: Uint8Array; sigAlg: string; signature: Uint8Array;
  notBefore: number; notAfter: number; spki: Uint8Array; issuer: Uint8Array; subject: Uint8Array; curve: string;
}

function parseTime(buf: Uint8Array, t: Tlv): number {
  const s = fromUtf8(buf.subarray(t.start, t.end));
  const m = t.tag === 0x17 ? /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?Z$/.exec(s) : /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?Z$/.exec(s);
  if (!m) throw new Error('der');
  const yy = Number(m[1]);
  const year = t.tag === 0x17 ? (yy >= 50 ? 1900 + yy : 2000 + yy) : yy;
  return Date.UTC(year, Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0));
}

function parseCert(der: Uint8Array): Cert {
  const cert = tlv(der, 0);
  const [tbs, alg, sig] = kids(der, cert);
  if (cert.tag !== 0x30 || !tbs || !alg || !sig || sig.tag !== 0x03) throw new Error('der');
  const f = kids(der, tbs);
  const i = f[0].tag === 0xa0 ? 1 : 0; // skip the explicit version
  const validity = kids(der, f[i + 3]);
  const spki = f[i + 5];
  const keyAlg = kids(der, kids(der, spki)[0]);
  return {
    tbs: der.subarray(tbs.at, tbs.end),
    sigAlg: hexOf(der.subarray(kids(der, alg)[0].start, kids(der, alg)[0].end)),
    signature: der.subarray(sig.start + 1, sig.end), // the first byte counts unused bits
    notBefore: parseTime(der, validity[0]),
    notAfter: parseTime(der, validity[1]),
    spki: der.subarray(spki.at, spki.end),
    issuer: der.subarray(f[i + 2].at, f[i + 2].end),
    subject: der.subarray(f[i + 4].at, f[i + 4].end),
    curve: hexOf(der.subarray(keyAlg[1].start, keyAlg[1].end)),
  };
}

/** A DER ECDSA signature (SEQUENCE of r and s) as the fixed-width r||s that WebCrypto wants. */
function derToRaw(der: Uint8Array, size: number): Uint8Array {
  const seq = tlv(der, 0);
  const [r, s] = kids(der, seq);
  if (seq.tag !== 0x30 || !r || !s || r.tag !== 0x02 || s.tag !== 0x02) throw new Error('der');
  const out = new Uint8Array(size * 2);
  for (const [t, off] of [[r, 0], [s, size]] as const) {
    let v = der.subarray(t.start, t.end);
    while (v.length > size && v[0] === 0) v = v.subarray(1);
    if (v.length > size) throw new Error('der');
    out.set(v, off + size - v.length);
  }
  return out;
}

const CURVES: Record<string, { name: 'P-256' | 'P-384'; size: number }> = {
  [OID.p256]: { name: 'P-256', size: 32 }, [OID.p384]: { name: 'P-384', size: 48 },
};

async function verifyEcdsa(spki: Uint8Array, curveOid: string, hash: 'SHA-256' | 'SHA-384', raw: Uint8Array, data: Uint8Array): Promise<boolean> {
  const curve = CURVES[curveOid];
  if (!curve) return false;
  const key = await crypto.subtle.importKey('spki', spki, { name: 'ECDSA', namedCurve: curve.name }, false, ['verify']);
  return crypto.subtle.verify({ name: 'ECDSA', hash }, key, raw, data);
}

/** Is `cert` signed by the holder of `issuer`'s key? */
async function signedBy(cert: Cert, issuer: Cert): Promise<boolean> {
  const hash = cert.sigAlg === OID.ecdsaSha256 ? 'SHA-256' : cert.sigAlg === OID.ecdsaSha384 ? 'SHA-384' : null;
  const curve = CURVES[issuer.curve];
  if (!hash || !curve) return false;
  return verifyEcdsa(issuer.spki, issuer.curve, hash, derToRaw(cert.signature, curve.size), cert.tbs);
}

// ── Checking a JWS ────────────────────────────────────────────────────────

const bad = (code = 'bad_receipt') => new HttpError(400, code);

/**
 * Verify an Apple JWS and return its payload. Throws 400 for anything that is not a genuine,
 * current Apple signature, and 503 when the Apple root certificate has not been configured.
 */
export async function verifyAppleJws(jws: string, env: Env, now: number): Promise<Json> {
  const root = env.APPLE_ROOT_CA_G3_BASE64 ? fromB64(env.APPLE_ROOT_CA_G3_BASE64.trim()) : null;
  if (!root || root.length < 100) throw new HttpError(503, 'not_configured');

  const parts = jws.split('.');
  if (parts.length !== 3) throw bad();
  const headerBytes = fromB64u(parts[0]);
  const payloadBytes = fromB64u(parts[1]);
  const signature = fromB64u(parts[2]);
  if (!headerBytes || !payloadBytes || !signature) throw bad();
  let header: unknown;
  let payload: unknown;
  try { header = JSON.parse(fromUtf8(headerBytes)); payload = JSON.parse(fromUtf8(payloadBytes)); } catch { throw bad(); }
  if (!isPlainObject(header) || !isPlainObject(payload) || header.alg !== 'ES256') throw bad();

  const x5c = header.x5c;
  if (!Array.isArray(x5c) || x5c.length !== 3) throw bad('untrusted_chain');
  const ders = x5c.map((c) => (typeof c === 'string' ? fromB64(c) : null));
  if (ders.some((d) => !d)) throw bad('untrusted_chain');
  const [leafDer, midDer, rootDer] = ders as Uint8Array[];
  if (!timingSafeEqual(rootDer, root)) throw bad('untrusted_chain'); // not Apple's root

  try {
    const [leaf, mid, rootCert] = [parseCert(leafDer), parseCert(midDer), parseCert(rootDer)];
    if (!timingSafeEqual(leaf.issuer, mid.subject) || !timingSafeEqual(mid.issuer, rootCert.subject)) throw bad('untrusted_chain');
    if (!contains(leaf.tbs, APPLE_LEAF_MARK) || !contains(mid.tbs, APPLE_INTERMEDIATE_MARK)) throw bad('untrusted_chain');
    if (!(await signedBy(leaf, mid)) || !(await signedBy(mid, rootCert))) throw bad('untrusted_chain');
    // The certificates must have been valid when Apple signed this (an old receipt outlives its leaf certificate).
    const when = typeof payload.signedDate === 'number' ? payload.signedDate : now;
    for (const c of [leaf, mid, rootCert]) if (when < c.notBefore || when > c.notAfter) throw bad('untrusted_chain');
    if (leaf.curve !== OID.p256) throw bad('untrusted_chain');
    if (!(await verifyEcdsa(leaf.spki, leaf.curve, 'SHA-256', signature, utf8(`${parts[0]}.${parts[1]}`)))) throw bad('bad_signature');
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw bad(); // unreadable certificate data
  }
  return payload;
}

// ── A signed transaction -> a verified purchase ───────────────────────────

const APPLE_TYPES: Record<string, string> = {
  'Auto-Renewable Subscription': 'subscription', Consumable: 'consumable', 'Non-Consumable': 'non_consumable',
};

function fromTransaction(env: Env, tx: Json, wantProduct?: string): Verified {
  if (tx.bundleId !== env.APPLE_BUNDLE_ID) throw new HttpError(400, 'bundle_mismatch');
  const product = productById(tx.productId);
  if (!product) throw new HttpError(400, 'unknown_product');
  if (wantProduct !== undefined && product.id !== wantProduct) throw new HttpError(400, 'product_mismatch');
  if (APPLE_TYPES[String(tx.type)] !== product.kind) throw new HttpError(400, 'product_type_mismatch');
  const sub = product.kind === 'subscription';
  const key = sub ? tx.originalTransactionId : tx.transactionId;
  if ((typeof key !== 'string' && typeof key !== 'number') || String(key).length > 64) throw bad('bad_transaction');
  return {
    platform: 'apple',
    transactionId: String(key),
    owner: tx.appAccountToken == null ? null : String(tx.appAccountToken).replaceAll('-', '').toLowerCase(),
    productId: product.id,
    expiresAt: sub && typeof tx.expiresDate === 'number' ? tx.expiresDate : null,
    revoked: typeof tx.revocationDate === 'number',
    test: tx.environment !== 'Production',
  };
}

/** For POST /v1/purchases/verify: `jws` is the StoreKit 2 signedTransaction. */
export async function verifyAppleTransaction(ctx: Ctx, productId: string, jws: string): Promise<Verified> {
  return fromTransaction(ctx.env, await verifyAppleJws(jws, ctx.env, ctx.deps.now()), productId);
}

// ── POST /v1/apple/notifications ──────────────────────────────────────────

/**
 * App Store Server Notifications v2. Apple posts { signedPayload }; the signature on it is the
 * authentication. Renewals extend a subscription, refunds and revocations end a purchase.
 */
export async function appleNotification(ctx: Ctx): Promise<Response> {
  const body = await readJson(ctx.req, 64 * 1024);
  if (typeof body.signedPayload !== 'string') throw new HttpError(400, 'bad_notification');
  const n = await verifyAppleJws(body.signedPayload, ctx.env, ctx.deps.now());
  const type = String(n.notificationType ?? '');
  if (type === 'TEST') return ok({ received: true });
  const data = isPlainObject(n.data) ? n.data : {};
  if (data.bundleId !== ctx.env.APPLE_BUNDLE_ID) throw new HttpError(400, 'bundle_mismatch');
  if (typeof data.signedTransactionInfo !== 'string') return ok({ received: true, ignored: 'no_transaction' });

  const tx = await verifyAppleJws(data.signedTransactionInfo, ctx.env, ctx.deps.now());
  let v: Verified;
  try { v = fromTransaction(ctx.env, tx); } catch (e) {
    if (e instanceof HttpError && e.status < 500) return ok({ received: true, ignored: e.code }); // not one of our products
    throw e;
  }
  const revoked = v.revoked || type === 'REFUND' || type === 'REVOKE';
  const known = revoked
    ? await revokePurchase(ctx, 'apple', { transactionId: v.transactionId })
    : await updatePurchase(ctx, 'apple', v.transactionId, { expiresAt: v.expiresAt });
  return ok({ received: true, known });
}
