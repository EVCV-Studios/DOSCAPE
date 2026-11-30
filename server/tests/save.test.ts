import { describe, it, expect } from 'vitest';
import { World } from './helpers';
import { sanitizeProfile } from '../src/save';

const profile = (extra: Record<string, unknown> = {}) => ({
  v: 1, name: 'ALICE', created: 1, settings: { sound: true, phosphor: 'plasma' }, chapters: { 1: { done: true } }, secrets: ['panes'], notes: 'hi',
  owned: [], streak: { current: 3 }, daily: null, tokens: { free: 3, day: '2026-11-30', paid: 0 }, member: null, ...extra,
});

describe('cloud save', () => {
  it('needs a login', async () => {
    const w = new World();
    expect((await w.get('/v1/save')).status).toBe(401);
    expect((await w.put('/v1/save', { revision: 0, profile: profile() })).status).toBe(401);
  });

  it('starts empty, then stores the profile, the story run and the daily run with a revision', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    expect((await w.get('/v1/save', { token })).json).toEqual({ ok: true, save: null });

    const run = { v: 1, room: 'cell', moves: 4, chapter: 1 };
    const daily = { v: 1, room: 'lock', moves: 2, chapter: 99999 };
    const put = await w.put('/v1/save', { revision: 0, profile: profile(), run, daily }, { token });
    expect(put.status).toBe(200);
    expect(put.json).toMatchObject({ ok: true, revision: 1 });

    const got = (await w.get('/v1/save', { token })).json.save;
    expect(got).toMatchObject({ revision: 1, run, daily, updatedAt: w.clock.now });
    expect(got.profile).toMatchObject({ name: 'ALICE', secrets: ['panes'], chapters: { 1: { done: true } } });

    const put2 = await w.put('/v1/save', { revision: 1, profile: profile({ name: 'ALICE2' }), run: null }, { token });
    expect(put2.json.revision).toBe(2);
    const got2 = (await w.get('/v1/save', { token })).json.save;
    expect(got2.profile.name).toBe('ALICE2');
    expect(got2.run).toBeNull();
    expect(got2.daily).toBeNull();
  });

  it('keeps each account\'s save to itself', async () => {
    const w = new World();
    const a = await w.signup('ALICE');
    const b = await w.signup('BOB');
    await w.put('/v1/save', { revision: 0, profile: profile({ name: 'ALICE' }) }, { token: a.token });
    expect((await w.get('/v1/save', { token: b.token })).json.save).toBeNull();
  });

  it('refuses a stale revision with 409 and the server copy, so the player can choose', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    await w.put('/v1/save', { revision: 0, profile: profile({ name: 'FIRST' }) }, { token });
    await w.put('/v1/save', { revision: 1, profile: profile({ name: 'SECOND' }) }, { token });

    // A device that only ever saw revision 1 tries to save.
    const stale = await w.put('/v1/save', { revision: 1, profile: profile({ name: 'STALE' }) }, { token });
    expect(stale.status).toBe(409);
    expect(stale.json.error).toBe('conflict');
    expect(stale.json.save).toMatchObject({ revision: 2 });
    expect(stale.json.save.profile.name).toBe('SECOND');
    // Nothing was overwritten ...
    expect((await w.get('/v1/save', { token })).json.save.profile.name).toBe('SECOND');
    // ... a device that has never saved (revision 0) is refused too ...
    expect((await w.put('/v1/save', { revision: 0, profile: profile() }, { token })).status).toBe(409);
    // ... and "KEEP THIS MACHINE" is: save again with the revision the conflict reply gave.
    const keep = await w.put('/v1/save', { revision: stale.json.save.revision, profile: profile({ name: 'MINE' }) }, { token });
    expect(keep.json.revision).toBe(3);
    expect((await w.get('/v1/save', { token })).json.save.profile.name).toBe('MINE');
  });

  it('a revision ahead of the server is a conflict too (e.g. the save was deleted)', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    const r = await w.put('/v1/save', { revision: 5, profile: profile() }, { token });
    expect(r.status).toBe(409);
    expect(r.json.save).toBeNull();
  });

  it('two uploads of the same revision at the same moment: one wins, one gets the conflict', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    await w.put('/v1/save', { revision: 0, profile: profile() }, { token });
    const rs = await Promise.all([
      w.put('/v1/save', { revision: 1, profile: profile({ name: 'ONE' }) }, { token }),
      w.put('/v1/save', { revision: 1, profile: profile({ name: 'TWO' }) }, { token }),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await w.get('/v1/save', { token })).json.save.revision).toBe(2);
  });

  it('strips owned, member and paid tokens from an uploaded profile: the server does not trust them', async () => {
    const w = new World();
    const { token, accountId } = await w.signup('CHEAT');
    const forged = profile({
      owned: ['disk02', 'boxset', 'supporter', 'theme_plasma'],
      member: { plan: 'yearly', until: 9_999_999_999_999 },
      tokens: { free: 3, day: '2026-11-30', paid: 999_999 },
    });
    expect((await w.put('/v1/save', { revision: 0, profile: forged }, { token })).status).toBe(200);

    const saved = (await w.get('/v1/save', { token })).json.save.profile;
    expect(saved).not.toHaveProperty('owned');
    expect(saved).not.toHaveProperty('member');
    expect(saved.tokens).toEqual({ free: 3, day: '2026-11-30' });
    expect(JSON.stringify(saved)).not.toContain('999999');
    // The row in the database is clean too, not just the reply.
    const row = await w.db.prepare('SELECT profile FROM saves WHERE account_id = ?').bind(accountId).first<{ profile: string }>();
    expect(row!.profile).not.toMatch(/disk02|boxset|supporter|yearly|999999/);
    // And the account owns nothing: entitlements come only from purchases.
    const ent = await w.get('/v1/entitlements', { token });
    expect(ent.json).toEqual({ ok: true, owned: [], member: null, tokens: 0, revoked: [], undelivered: [] });
  });

  it('sanitizeProfile clamps free tokens, keeps the rest, and refuses a non-profile', () => {
    expect(sanitizeProfile({ v: 1, name: 'X', tokens: { free: 50, day: 'x'.repeat(40), paid: 5 }, extra: { a: 1 } })).toEqual({
      v: 1, name: 'X', tokens: { free: 3, day: 'x'.repeat(10) }, extra: { a: 1 },
    });
    expect(sanitizeProfile({ v: 1 })).toEqual({ v: 1, tokens: { free: 3, day: '' } });
    expect(sanitizeProfile({ v: 2 })).toBeNull();
    expect(sanitizeProfile(null)).toBeNull();
    expect(sanitizeProfile([1])).toBeNull();
    expect(sanitizeProfile('x')).toBeNull();
  });

  it('refuses bad requests: revision, profile, run, daily', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    const bad = async (body: unknown) => (await w.put('/v1/save', body, { token })).json?.error;
    expect(await bad({ profile: profile() })).toBe('bad_revision');
    expect(await bad({ revision: -1, profile: profile() })).toBe('bad_revision');
    expect(await bad({ revision: 1.5, profile: profile() })).toBe('bad_revision');
    expect(await bad({ revision: '0', profile: profile() })).toBe('bad_revision');
    expect(await bad({ revision: 0 })).toBe('bad_profile');
    expect(await bad({ revision: 0, profile: { v: 7 } })).toBe('bad_profile');
    expect(await bad({ revision: 0, profile: profile(), run: 'x' })).toBe('bad_run');
    expect(await bad({ revision: 0, profile: profile(), run: { v: 2 } })).toBe('bad_run');
    expect(await bad({ revision: 0, profile: profile(), daily: [] })).toBe('bad_daily');
  });

  it('refuses a save over 64 KB', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    const fits = await w.put('/v1/save', { revision: 0, profile: profile({ notes: 'n'.repeat(60 * 1024) }) }, { token });
    expect(fits.status).toBe(200);
    const big = await w.put('/v1/save', { revision: 1, profile: profile({ notes: 'n'.repeat(70 * 1024) }) }, { token });
    expect(big.status).toBe(413);
    expect(big.json.error).toBe('too_large');
    // The stored save is untouched.
    expect((await w.get('/v1/save', { token })).json.save.revision).toBe(1);
  });

  it('limits uploads to 60 an hour per account', { timeout: 30_000 }, async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    let rev = 0;
    for (let i = 0; i < 60; i++) {
      const r = await w.put('/v1/save', { revision: rev, profile: profile() }, { token });
      expect(r.status).toBe(200);
      rev = r.json.revision;
    }
    expect((await w.put('/v1/save', { revision: rev, profile: profile() }, { token })).status).toBe(429);
  });
});
