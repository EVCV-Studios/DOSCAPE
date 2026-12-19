import { expect, it } from 'vitest';
import { PurchaseCache, type Proof } from '../src/billing/proofs';
import { fixProfile, newProfile } from '../src/profile';
import { ownsDisk, spendHintToken, hasCosmetic, isMember } from '../src/entitlements';

async function device() {
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = JSON.stringify(await crypto.subtle.exportKey('jwk', keys.publicKey));
  let store = '';
  const cache = new PurchaseCache(pub, value => { store = value; });
  const proof = async (id: number | null, owned: string[], tokens = 0, until = 0, account: string | null = null): Promise<Proof> => {
    const grants = { owned, tokens, member: until ? { plan: 'monthly', until } : null };
    const data = JSON.stringify({ id, account, grants });
    const bytes = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, new TextEncoder().encode(data));
    return { data, signature: btoa(String.fromCharCode(...new Uint8Array(bytes))) };
  };
  return { cache, proof, reload: () => cache.load(store) };
}

it('retains offline progress and the free disk but ignores forged ownership, membership and paid tokens', async () => {
  const { cache, proof } = await device();
  const p = fixProfile({ ...newProfile(), notes: 'clue', owned: ['disk02', 'theme_blue'],
    tokens: { free: 2, day: '', paid: 99 }, member: { plan: 'monthly', until: Date.now() + 5000 } });
  const forged = await proof(1, ['disk02']);
  forged.data = forged.data.replace('disk02', 'disk03');
  await cache.load(JSON.stringify({ proofs: [forged, null], spent: 0 }));
  cache.restore(p, Date.now());
  expect(p.notes).toBe('clue');
  expect(ownsDisk(p, 'disk01', Date.now())).toBe(true);
  expect(ownsDisk(p, 'disk02', Date.now())).toBe(false);
  expect(hasCosmetic(p, 'theme_blue')).toBe(false);
  expect(isMember(p, Date.now())).toBe(false);
  expect(p.tokens).toMatchObject({ paid: 0, free: 2 });
  expect(p.owned).toEqual([]);
});

it('restores authentic purchases offline, counts a pack once and retains spending across a restart', async () => {
  const { cache, proof, reload } = await device();
  const p = newProfile();
  const pack = await proof(1, [], 5);
  await cache.remember(pack);
  await cache.remember(pack);
  await cache.remember(await proof(2, ['disk02', 'theme_blue']));
  await reload();
  cache.restore(p, Date.now());
  expect(p.tokens.paid).toBe(5);
  p.tokens.free = 0;
  p.tokens.day = '9999-12-31';
  expect(spendHintToken(p, Date.now())).toBe(true);
  cache.saveBalance(p.tokens.paid);
  await reload();
  cache.restore(p, Date.now());
  await cache.refresh(async () => { throw Error('offline'); }, () => p, () => {});
  expect(p.tokens.paid).toBe(4);
  expect(ownsDisk(p, 'disk02', Date.now())).toBe(true);
  expect(hasCosmetic(p, 'theme_blue')).toBe(true);
});

it('removes confirmed guest refunds on reconnect without removing overlapping account rights', async () => {
  const { cache, proof, reload } = await device();
  const p = newProfile();
  const now = Date.now();
  await cache.remember(await proof(1, ['disk02', 'disk03']));
  await cache.remember(await proof(2, [], 0, now + 20000));
  await cache.remember(await proof(null, ['disk02'], 0, now + 10000, 'alice'));
  cache.restore(p, now);
  await cache.refresh(async () => ({}), () => p, () => {});
  expect(p.owned).toContain('disk03');
  await cache.refresh(async () => null, () => p, () => {});
  expect(p.owned).toEqual(['disk02']);
  expect(p.member?.until).toBe(now + 10000);
  expect(cache.held('alice')).toBeNull();
  await reload();
  cache.restore(p, now);
  expect(p.owned).toEqual(['disk02']);
  await cache.remember(await proof(null, [], 0, 0, 'alice'));
  await reload();
  cache.restore(p, now);
  expect(p.member).toBeNull();
  expect(p.owned).toEqual([]);
});
