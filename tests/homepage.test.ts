// /~tumbler, the hidden 1996 home page on the website (site/src/homepage.ts).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { run } from '../site/src/commands';
import { COUNTER_BASE, GUESTBOOK, HOMEPAGE_PATH, KEYHOLE_NUMBER, WEBRING, counterDigits, ringStep } from '../site/src/homepage';
import { BBS_NUMBER } from '../src/engine/mail';
import { CHEATS } from '../src/eggs/cheats';

describe('finding it', () => {
  it('uses the board number the game prints', () => {
    expect(KEYHOLE_NUMBER).toBe(BBS_NUMBER);
  });
  it('dialling the board at the site prompt leads there; other numbers do not', () => {
    for (const t of [`ATDT ${KEYHOLE_NUMBER}`, `atdt${KEYHOLE_NUMBER.replace('-', '')}`, `ATD ${KEYHOLE_NUMBER}`]) {
      expect(run(t).go, t).toBe(HOMEPAGE_PATH);
    }
    expect(run('ATDT 555-0100').go).toBeUndefined();
    expect(run('ATDT 555-0100').out).toContain('NO CARRIER');
    expect(run('ATDT').out).toEqual(['NO DIALTONE']);
  });
});

describe('the page', () => {
  it('has an address of its own, kept out of search results and the sitemap', () => {
    // seo.ts needs the site's build to load, so read it: the entry must say noindex (which also keeps it out of the sitemap).
    const seo = readFileSync('site/src/seo.ts', 'utf8');
    const entry = seo.slice(seo.indexOf(`'${HOMEPAGE_PATH}': {`));
    expect(entry.slice(0, entry.indexOf('},'))).toContain('noindex: true');
    expect(seo).toContain('SITEMAP_PATHS = INDEXED_PATHS.filter((p) => !PAGES[p].noindex)');
    expect(readFileSync('site/src/routes.tsx', 'utf8')).toContain('HOMEPAGE_PATH');
  });
  it('the counter is six digits and starts where TUMBLER left it', () => {
    expect(counterDigits(0)).toBe(String(COUNTER_BASE).padStart(6, '0'));
    expect(counterDigits(3)).toBe(String(COUNTER_BASE + 3).padStart(6, '0'));
    expect(counterDigits(-5)).toHaveLength(6);
  });
  it('the web ring goes round', () => {
    expect(ringStep(0, 'next')).toBe(1);
    expect(ringStep(0, 'prev')).toBe(WEBRING.length - 1);
    expect(ringStep(WEBRING.length - 1, 'next')).toBe(0);
    expect(ringStep(0, 'random', () => 0.999)).toBe(WEBRING.length - 1);
  });
  it('gives nothing away: no cheat code or real web address anywhere on it', () => {
    const page = readFileSync('site/src/pages/Tumbler.tsx', 'utf8') + readFileSync('site/src/homepage.ts', 'utf8');
    for (const c of CHEATS) expect(page, c.code).not.toContain(c.code);
    expect(page).not.toMatch(/https?:\/\/|www\.|\.com\b/i);
    expect(GUESTBOOK.length).toBeGreaterThan(3);
  });
});
