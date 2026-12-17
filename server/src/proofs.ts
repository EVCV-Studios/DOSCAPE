import type { Ctx } from './env';
import { fromB64, toB64, utf8 } from './crypto';
import { eligible, rowById, type Grants } from './ledger';
import { HttpError, ok, readJson } from './http';
import { rateLimit, LIMITS } from './ratelimit';

const curve = { name: 'ECDSA', namedCurve: 'P-256' };
const algorithm = { name: 'ECDSA', hash: 'SHA-256' };

// A null purchase id denotes an account snapshot. Never sign the account's lifetime
// token total as a delivery. A paid pack is identified by its unique ledger row.
export async function proofFor(ctx: Ctx, id: number | null, account: string | null, grants: Grants) {
  if (!ctx.env.ENTITLEMENT_JWK) return {};
  const key = await crypto.subtle.importKey('jwk', JSON.parse(ctx.env.ENTITLEMENT_JWK), curve, false, ['sign']);
  const data = JSON.stringify({ id, account, grants: { owned: grants.owned, member: grants.member, tokens: id === null ? 0 : grants.tokens } });
  const signature = toB64(new Uint8Array(await crypto.subtle.sign(algorithm, key, utf8(data))));
  return { proof: { data, signature } };
}

// A signed guest receipt authorizes checking only that row. This cannot attach a
// purchase, deliver tokens, or reveal the account that subsequently claimed it.
export async function refreshGuest(ctx: Ctx) {
  await rateLimit(ctx, LIMITS.verify, ctx.ip);
  if (!ctx.env.ENTITLEMENT_JWK) throw new HttpError(503, 'not_configured');
  const { data, signature } = await readJson(ctx.req, 8192);
  const { kty, crv, x, y } = JSON.parse(ctx.env.ENTITLEMENT_JWK);
  const key = await crypto.subtle.importKey('jwk', { kty, crv, x, y }, curve, false, ['verify']);
  const sig = typeof signature === 'string' && fromB64(signature);
  if (typeof data !== 'string' || !sig || !await crypto.subtle.verify(algorithm, key, sig, utf8(data))) {
    throw new HttpError(400, 'bad_proof');
  }
  const { id, account, grants } = JSON.parse(data);
  if (!Number.isSafeInteger(id) || account !== null || grants.tokens) throw new HttpError(400, 'bad_proof');
  const row = await rowById(ctx, id);
  if (!row || row.account_id || row.status !== 'active' || !eligible(ctx, row.is_test)
      || (row.kind === 'subscription' && (!row.expires_at || row.expires_at <= ctx.deps.now()))) {
    return ok({ proof: null });
  }
  const member: Grants['member'] = row.kind === 'subscription' && row.expires_at
    ? { plan: row.plan === 'yearly' ? 'yearly' : 'monthly', until: row.expires_at } : null;
  return ok(await proofFor(ctx, id, null, { owned: JSON.parse(row.granted), member, tokens: 0 }));
}
