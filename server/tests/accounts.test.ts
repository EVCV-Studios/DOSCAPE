import { describe, it, expect } from 'vitest';
import { World, DAY, MIN, HOUR } from './helpers';
import { hashPassword, verifyPassword, sha256Hex, PBKDF2_ITERATIONS } from '../src/crypto';
import { isBlockedHandle, normaliseHandle } from '../src/validate';

const PW = 'correct horse battery';

describe('sign up', () => {
  it('makes an account and logs it in', async () => {
    const w = new World();
    const r = await w.post('/v1/accounts', { handle: 'alice_1', password: PW });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ ok: true, handle: 'ALICE_1' });
    expect(r.json.token).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 random bytes
    expect(r.json.accountId).toMatch(/^[0-9a-f]{32}$/);
    expect(r.json.expiresAt).toBe(w.clock.now + 90 * DAY);
    const me = await w.get('/v1/accounts/me', { token: r.json.token });
    expect(me.json).toMatchObject({ ok: true, handle: 'ALICE_1', accountId: r.json.accountId });
  });

  it('keeps a salted PBKDF2-SHA256 hash, never the password or the token', async () => {
    const w = new World();
    const { token } = await w.signup('BOB', PW);
    const a = await w.db.prepare('SELECT pw_hash FROM accounts WHERE handle = ?').bind('BOB').first<{ pw_hash: string }>();
    const [scheme, iter, salt, hash] = a!.pw_hash.split('$');
    expect(scheme).toBe('pbkdf2-sha256');
    expect(Number(iter)).toBeGreaterThanOrEqual(100_000);
    expect(salt.length).toBeGreaterThan(10);
    expect(a!.pw_hash).not.toContain(PW);
    expect(hash).toBeTruthy();
    const s = await w.db.prepare('SELECT token_hash FROM sessions').first<{ token_hash: string }>();
    expect(s!.token_hash).toBe(await sha256Hex(token));
    expect(s!.token_hash).not.toBe(token);
    // Two accounts with the same password get different salts, so different hashes.
    await w.signup('BOB2', PW);
    const all = await w.db.prepare('SELECT pw_hash FROM accounts').all<{ pw_hash: string }>();
    expect(new Set(all.results.map((r) => r.pw_hash)).size).toBe(2);
  });

  it('refuses a handle that is taken, whatever its case', async () => {
    const w = new World();
    await w.signup('CAROL');
    const r = await w.post('/v1/accounts', { handle: 'carol', password: PW });
    expect(r.status).toBe(409);
    expect(r.json).toEqual({ ok: false, error: 'handle_taken' });
  });

  it('two sign-ups for one handle at the same moment: only one wins', async () => {
    const w = new World();
    const rs = await Promise.all([w.post('/v1/accounts', { handle: 'RACE', password: PW }), w.post('/v1/accounts', { handle: 'RACE', password: PW })]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it.each([
    ['too short', 'AB'], ['too long', 'A'.repeat(17)], ['a space', 'A B C'], ['a symbol', 'ALICE!'], ['a dash', 'AL-ICE'], ['not a string', 42],
  ])('refuses a bad handle: %s', async (_why, handle) => {
    const w = new World();
    const r = await w.post('/v1/accounts', { handle, password: PW });
    expect(r.status).toBe(400);
    expect(r.json.error).toBe('bad_handle');
  });

  it('accepts 3 to 16 characters of A-Z, 0-9 and _', async () => {
    const w = new World();
    expect((await w.post('/v1/accounts', { handle: 'abc', password: PW })).status).toBe(201);
    expect((await w.post('/v1/accounts', { handle: 'Z9_' + '8'.repeat(13), password: PW })).status).toBe(201);
  });

  it('wants a password of at least 8 characters', async () => {
    const w = new World();
    for (const password of ['short', '1234567', '', undefined, 12345678, 'x'.repeat(129)]) {
      const r = await w.post('/v1/accounts', { handle: 'DAVE', password });
      expect(r.status, String(password)).toBe(400);
      expect(r.json.error).toBe('bad_password');
    }
    expect((await w.post('/v1/accounts', { handle: 'DAVE', password: '12345678' })).status).toBe(201);
  });

  it('refuses rude and official-sounding handles, also in leetspeak', async () => {
    const w = new World();
    for (const handle of ['FUCKER', 'xSHITx', 'N4Z1_FAN', 'ADMIN', 'sysop', 'LOCKNET', 'DOSCAPE']) {
      const r = await w.post('/v1/accounts', { handle, password: PW });
      expect(r.status, handle).toBe(400);
      expect(r.json.error, handle).toBe('handle_not_allowed');
    }
    expect(isBlockedHandle('GLASSES')).toBe(false); // no Scunthorpe problem for ordinary names
    expect(isBlockedHandle('CLASSIC')).toBe(false);
    expect(normaliseHandle(' alice ')).toBe('ALICE');
  });

  it('limits sign-ups per address', async () => {
    const w = new World();
    for (let i = 0; i < 10; i++) expect((await w.post('/v1/accounts', { handle: `USER${i}`, password: PW }, { ip: '198.51.100.7' })).status).toBe(201);
    const r = await w.post('/v1/accounts', { handle: 'USER10', password: PW }, { ip: '198.51.100.7' });
    expect(r.status).toBe(429);
    expect(Number(r.headers.get('Retry-After'))).toBeGreaterThan(0);
    // Another address is unaffected, and an hour later this one is free again.
    expect((await w.post('/v1/accounts', { handle: 'USER11', password: PW }, { ip: '198.51.100.8' })).status).toBe(201);
    w.advance(HOUR + MIN);
    expect((await w.post('/v1/accounts', { handle: 'USER12', password: PW }, { ip: '198.51.100.7' })).status).toBe(201);
  });
});

describe('password hashing', () => {
  it('uses the platform maximum of 100,000 iterations, a fresh salt each time, and checks in full', async () => {
    expect(PBKDF2_ITERATIONS).toBe(100_000);
    const a = await hashPassword('hunter2hunter2');
    const b = await hashPassword('hunter2hunter2');
    expect(a).not.toBe(b);
    expect(a.startsWith('pbkdf2-sha256$100000$')).toBe(true);
    expect(await verifyPassword('hunter2hunter2', a)).toBe(true);
    expect(await verifyPassword('hunter2hunter3', a)).toBe(false);
    expect(await verifyPassword('hunter2hunter2', 'garbage')).toBe(false);
    expect(await verifyPassword('x', 'pbkdf2-sha256$999999999$AAAA$AAAA')).toBe(false); // absurd iteration count refused
  });
});

describe('log in and out', () => {
  it('logs in with the right password and refuses the wrong one', async () => {
    const w = new World();
    await w.signup('ERIN', PW);
    const ok = await w.post('/v1/sessions', { handle: 'erin', password: PW });
    expect(ok.status).toBe(200);
    expect(ok.json.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const bad = await w.post('/v1/sessions', { handle: 'ERIN', password: 'wrong password!' });
    expect(bad.status).toBe(401);
    expect(bad.json).toEqual({ ok: false, error: 'bad_credentials' });
  });

  it('answers an unknown handle exactly like a wrong password', async () => {
    const w = new World();
    await w.signup('FRANK', PW);
    const unknown = await w.post('/v1/sessions', { handle: 'NOBODY', password: PW });
    const wrong = await w.post('/v1/sessions', { handle: 'FRANK', password: 'not the password' });
    expect(unknown.status).toBe(wrong.status);
    expect(unknown.text).toBe(wrong.text);
  });

  it('rate-limits login per address and handle: 8 wrong tries, then 429 even for the right password', async () => {
    const w = new World();
    await w.signup('GRACE', PW);
    const ip = '192.0.2.10';
    for (let i = 0; i < 8; i++) expect((await w.post('/v1/sessions', { handle: 'GRACE', password: `wrong password ${i}` }, { ip })).status).toBe(401);
    const locked = await w.post('/v1/sessions', { handle: 'GRACE', password: PW }, { ip });
    expect(locked.status).toBe(429);
    expect(locked.json.error).toBe('rate_limited');
    expect(Number(locked.headers.get('Retry-After'))).toBeGreaterThan(0);
    // A different address (the real owner, elsewhere) is not locked out ...
    expect((await w.post('/v1/sessions', { handle: 'GRACE', password: PW }, { ip: '192.0.2.11' })).status).toBe(200);
    // ... and the lock ends with the 15 minute window.
    w.advance(16 * MIN);
    expect((await w.post('/v1/sessions', { handle: 'GRACE', password: PW }, { ip })).status).toBe(200);
  });

  it('a good login forgives earlier wrong tries', async () => {
    const w = new World();
    await w.signup('HEIDI', PW);
    const ip = '192.0.2.20';
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 7; i++) await w.post('/v1/sessions', { handle: 'HEIDI', password: 'nope nope nope' }, { ip });
      expect((await w.post('/v1/sessions', { handle: 'HEIDI', password: PW }, { ip })).status).toBe(200);
    }
  });

  it('keeps a session for 90 days, then it stops working', async () => {
    const w = new World();
    const { token } = await w.signup('IVAN', PW);
    w.advance(89 * DAY);
    expect((await w.get('/v1/accounts/me', { token })).status).toBe(200);
    w.advance(2 * DAY);
    expect((await w.get('/v1/accounts/me', { token })).status).toBe(401);
  });

  it('rejects a missing, malformed or invented token', async () => {
    const w = new World();
    await w.signup('JUDY', PW);
    expect((await w.get('/v1/accounts/me')).status).toBe(401);
    expect((await w.get('/v1/accounts/me', { headers: { Authorization: 'Basic abc' } })).status).toBe(401);
    expect((await w.get('/v1/accounts/me', { token: 'A'.repeat(43) })).status).toBe(401);
  });

  it('logs out: the token stops working but other devices stay logged in', async () => {
    const w = new World();
    const a = await w.signup('KARL', PW);
    const b = (await w.post('/v1/sessions', { handle: 'KARL', password: PW })).json;
    expect((await w.del('/v1/sessions', { token: a.token })).status).toBe(200);
    expect((await w.get('/v1/accounts/me', { token: a.token })).status).toBe(401);
    expect((await w.get('/v1/accounts/me', { token: b.token })).status).toBe(200);
  });

  it('keeps at most 10 logins per account', async () => {
    const w = new World();
    await w.signup('LENA', PW);
    for (let i = 0; i < 12; i++) { w.advance(1000); await w.post('/v1/sessions', { handle: 'LENA', password: PW }); }
    const n = await w.db.prepare('SELECT COUNT(*) AS n FROM sessions').first<{ n: number }>();
    expect(n!.n).toBe(10);
  });
});

describe('delete account', () => {
  it('erases the account and everything it owns; purchase records stay but lose the link', async () => {
    const w = new World();
    const { token, accountId } = await w.signup('MAX', PW);
    await w.put('/v1/save', { revision: 0, profile: { v: 1, name: 'MAX' } }, { token });
    const now = w.clock.now;
    await w.db.prepare('INSERT INTO challenge_scores (week, account_id, moves, hints, time_ms, submitted_at) VALUES (?, ?, 1, 0, 5000, ?)').bind('2026-W49', accountId, now).run();
    await w.db.prepare("INSERT INTO purchases (platform, transaction_id, product_id, kind, account_id, granted, tokens, status, created_at, updated_at) VALUES ('stripe', 'cs_test_x', 'hints_10', 'consumable', ?, '[]', 10, 'active', ?, ?)").bind(accountId, now, now).run();

    const r = await w.del('/v1/accounts/me', { token });
    expect(r.status).toBe(200);
    for (const table of ['accounts', 'sessions', 'saves', 'challenge_scores']) {
      const n = await w.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>();
      expect(n!.n, table).toBe(0);
    }
    const p = await w.db.prepare('SELECT account_id FROM purchases').first<{ account_id: string | null }>();
    expect(p!.account_id).toBeNull();
    expect((await w.get('/v1/accounts/me', { token })).status).toBe(401);
    // The handle can be used again, by anybody.
    expect((await w.post('/v1/accounts', { handle: 'MAX', password: PW })).status).toBe(201);
  });

  it('needs a login', async () => {
    const w = new World();
    expect((await w.del('/v1/accounts/me')).status).toBe(401);
  });
});

describe('the HTTP edge', () => {
  it('answers CORS for the game and the apps, and for nobody else', async () => {
    const w = new World();
    for (const origin of ['https://play.test', 'capacitor://localhost', 'https://localhost']) {
      const pre = await w.call('OPTIONS', '/v1/save', undefined, { origin });
      expect(pre.status, origin).toBe(204);
      expect(pre.headers.get('Access-Control-Allow-Origin')).toBe(origin);
      expect(pre.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');
      const get = await w.get('/v1/health', { origin });
      expect(get.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    }
    const evil = await w.get('/v1/health', { origin: 'https://evil.example' });
    expect(evil.status).toBe(200);
    expect(evil.headers.get('Access-Control-Allow-Origin')).toBeNull();
    const evilPre = await w.call('OPTIONS', '/v1/save', undefined, { origin: 'https://evil.example' });
    expect(evilPre.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('refuses an oversized body with 413 and bad JSON with 400, and knows its routes', async () => {
    const w = new World();
    const big = await w.post('/v1/accounts', undefined, { raw: JSON.stringify({ handle: 'BIG', password: 'x'.repeat(40_000) }) });
    expect(big.status).toBe(413);
    expect((await w.post('/v1/accounts', undefined, { raw: '{not json' })).status).toBe(400);
    expect((await w.post('/v1/accounts', undefined, { raw: '[1,2]' })).status).toBe(400);
    expect((await w.get('/v1/nothing')).status).toBe(404);
    const wrong = await w.get('/v1/sessions');
    expect(wrong.status).toBe(405);
    expect(wrong.headers.get('Allow')).toContain('POST');
    expect(wrong.headers.get('Cache-Control')).toBe('no-store');
  });

  it('never puts the password or token in an error reply', async () => {
    const w = new World();
    const r = await w.post('/v1/sessions', { handle: 'NOONE', password: 'my secret password' });
    expect(r.text).not.toContain('my secret password');
  });
});
