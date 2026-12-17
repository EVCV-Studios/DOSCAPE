// /mainframe, LOCKNET on the website (site/src/mainframe.ts): how it is found, its puzzle and its prize.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { run } from '../site/src/commands';
import { gemsLog, GEMS } from '../site/src/secrets';
import { MAINFRAME_NUMBER, MAINFRAME_PATH, NEW_SESSION, SEAL_WORD, STAFF, VAULT_CODE, mainframeStep, type Session } from '../site/src/mainframe';
import { BBS_NUMBER, SHOP_NUMBER } from '../src/engine/mail';
import { KEYHOLE_NUMBER } from '../site/src/homepage';
import { byId, CHEATS } from '../src/eggs/cheats';

const said = (line: string, s: Session = NEW_SESSION) => mainframeStep(line, s).out.join('\n');

describe('finding it', () => {
  it('has its own number, not one the game or the homepage uses', () => {
    expect([BBS_NUMBER, SHOP_NUMBER, KEYHOLE_NUMBER]).not.toContain(MAINFRAME_NUMBER);
  });
  it('dialling the night line at the site prompt opens it', () => {
    for (const t of [`ATDT ${MAINFRAME_NUMBER}`, `atdt${MAINFRAME_NUMBER.replace('-', '')}`]) expect(run(t).go, t).toBe(MAINFRAME_PATH);
  });
  it('the number is in robots.txt, the page source and the full GEMS.LOG', () => {
    expect(readFileSync('site/prerender.mjs', 'utf8')).toContain(`night line ${MAINFRAME_NUMBER}`);
    expect(readFileSync('site/index.html', 'utf8')).toMatch(new RegExp(`<!--[^>]*${MAINFRAME_NUMBER}[^>]*-->`));
    expect(gemsLog(GEMS.map((g) => g.id)).join('\n')).toContain(MAINFRAME_NUMBER);
    expect(gemsLog(GEMS.slice(1).map((g) => g.id)).join('\n')).not.toContain(MAINFRAME_NUMBER);
  });
  it('is a hidden page with its own look: noindex, routed, outside the layout', () => {
    const seo = readFileSync('site/src/seo.ts', 'utf8');
    const entry = seo.slice(seo.indexOf(`'${MAINFRAME_PATH}': {`));
    expect(entry.slice(0, entry.indexOf('},'))).toContain('noindex: true');
    const routes = readFileSync('site/src/routes.tsx', 'utf8');
    expect(routes).toContain('MAINFRAME_PATH');
    expect(routes).toMatch(/BARE_PATHS[^\n]*MAINFRAME_PATH/);
    for (const f of ['site/src/App.tsx', 'site/src/entry-server.tsx']) expect(readFileSync(f, 'utf8'), f).toContain('BARE_PATHS.includes(path)');
  });
});

describe('the puzzle', () => {
  it('the seal word is the first letters of the favourites, in clock-on order', () => {
    const sorted = [...STAFF].sort((a, b) => a.clockOn.localeCompare(b.clockOn));
    expect(sorted.map((s) => s.favourite[0]).join('').toUpperCase()).toBe(SEAL_WORD);
    // Listed alphabetically, the letters do not spell it: the roster is needed.
    expect([...STAFF].sort((a, b) => a.name.localeCompare(b.name)).map((s) => s.favourite[0]).join('').toUpperCase()).not.toBe(SEAL_WORD);
  });
  it('every clue can be read: the memo, the roster and each staff file', () => {
    expect(said('READ MEMO.TXT')).toMatch(/first letter of each person's favourite/);
    for (const s of STAFF) {
      expect(said('READ ROSTER.DAT')).toContain(s.clockOn);
      expect(said(`read ${s.name.toLowerCase()}.txt`)).toContain(s.favourite);
      expect(said('LIST')).toContain(`${s.name}.TXT`);
    }
  });
  it('the vault stays sealed until the word; three misses point at the memo', () => {
    expect(said('READ VAULT.DAT')).toContain('SEALED');
    let s = NEW_SESSION;
    for (let i = 0; i < 3; i++) s = mainframeStep('UNSEAL OWLS', s).session;
    expect(s.open).toBe(false);
    expect(said('UNSEAL OWLS', { open: false, misses: 2 })).toContain('READ MEMO.TXT');
    expect(said('UNSEAL OWLS', NEW_SESSION)).not.toContain('MEMO');
    const r = mainframeStep('unseal spool', s);
    expect(r).toMatchObject({ opened: true, session: { open: true } });
    expect(said('READ VAULT.DAT', r.session)).toContain(`TRAINER ${VAULT_CODE}`);
  });
  it('BYE goes home; it never asks for a name or a password', () => {
    expect(mainframeStep('BYE').bye).toBe(true);
    expect(said('LOGIN')).toContain('NO NEED');
    const src = readFileSync('site/src/pages/Mainframe.tsx', 'utf8') + readFileSync('site/src/mainframe.ts', 'utf8');
    expect(src).not.toMatch(/type="password"|USERNAME:|PASSWORD:/i);
    expect(src).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon/);
  });
});

describe('the prize', () => {
  it('is a toy, and its code is the one the trainer knows', () => {
    expect(byId('bar')).toMatchObject({ code: VAULT_CODE, kind: 'toy' });
  });
  it('the vault holds no other cheat code', () => {
    const src = readFileSync('site/src/mainframe.ts', 'utf8');
    for (const c of CHEATS) if (c.id !== 'bar') expect(src, c.code).not.toContain(c.code);
  });
});
