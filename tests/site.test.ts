// The website (site/): its DOS prompt, and the facts it repeats from the game.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { run, FILES, NEW_CTX, type Ctx } from '../site/src/commands';
import { GEMS, gemsLog } from '../site/src/secrets';
import { fixDisplay, DEFAULT_DISPLAY } from '../site/src/display';
import { FREE_DAILY_TOKENS } from '../src/entitlements';
import { BRAND } from '../src/brand';
import { ACCOUNTS, SOCIAL, liveAccounts } from '../site/src/social';

describe('the website prompt', () => {
  it('opens pages by CD, TYPE or file name', () => {
    expect(run('cd disks').go).toBe('/disks');
    expect(run('TYPE HOWTO.TXT').go).toBe('/how-to-play');
    expect(run('news.txt').go).toBe('/news');
    expect(run('cd ..').go).toBe('/');
    expect(run('cd c:\\help').go).toBe('/support');
  });

  it('starts the game', () => {
    expect(run(BRAND.exe.toLowerCase()).play).toBe(true);
    expect(run(`run ${BRAND.exe}`).play).toBe(true);
  });

  it('lists every file, and every file opens', () => {
    const dir = run('dir').out.join('\n');
    for (const f of FILES) {
      expect(dir).toContain(f.name);
      // HELP on its own lists the commands, as in DOS; CD HELP opens the page.
      const r = run(f.name === 'HELP' ? 'cd help' : f.name);
      expect(r.go ?? (r.play ? '/play/' : undefined)).toBe(f.to);
    }
  });

  it('sets the phosphor, and refuses colours it does not have', () => {
    expect(run('color amber').phosphor).toBe('amber');
    expect(run('color pink').phosphor).toBeUndefined();
    expect(run('color paper').phosphor).toBe('paper');
    expect(run('options').options).toBe(true);
  });

  it('never does anything for the jokes, and says so for nonsense', () => {
    for (const c of ['format c:', 'del *.*', 'exit']) {
      expect(run(c).go).toBeUndefined();
      expect(run(c).play).toBeUndefined();
    }
    expect(run('frobnicate').out[0]).toBe('Bad command or file name');
  });
});

describe('the hidden layer', () => {
  const ctx = (c: Partial<Ctx> = {}): Ctx => ({ ...NEW_CTX, ...c });

  it('hides SECRET.TXT from a plain DIR, shows it with /A, and gives a gem for reading it', () => {
    expect(run('dir').out.join('\n')).not.toContain('SECRET');
    expect(run('dir /a').out.join('\n')).toContain('SECRET');
    expect(run('type secret.txt').gem).toBe('secret');
  });

  it('CHKDSK asks first, and only then are the lost chains readable', () => {
    expect(run('type file0000.chk').out).toEqual(['File not found']);
    const q = run('chkdsk');
    expect(q.pending).toBe('chkdsk');
    expect(run('maybe', ctx({ pending: 'chkdsk' })).pending).toBe('chkdsk');
    expect(run('n', ctx({ pending: 'chkdsk' })).recover).toBeUndefined();
    expect(run('y', ctx({ pending: 'chkdsk' })).recover).toBe(true);
    const after = ctx({ recovered: true });
    expect(run('dir', after).out.join('\n')).toContain('FOUND');
    expect(run('type found.000\\file0001.chk', after).gem).toBe('chk1');
    expect(run('type FILE0002.CHK', after).gem).toBe('chk2');
    expect(run('chkdsk', after).out).toContain('No errors found.');
  });

  it('FORMAT only breaks the screen after a yes', () => {
    expect(run('format c:').pending).toBe('format');
    expect(run('n', ctx({ pending: 'format' })).breakdown).toBeUndefined();
    expect(run('y', ctx({ pending: 'format' })).breakdown).toBe(true);
  });

  it('XYZZY pays the second time, and something is resident in memory', () => {
    expect(run('xyzzy').gem).toBeUndefined();
    expect(run('xyzzy', ctx({ xyzzy: 1 })).gem).toBe('xyzzy');
    expect(run('mem /c').out.join('\n')).toContain('GHOST');
    expect(run('ghost').gem).toBe('ghost');
  });

  it('gems found elsewhere are unreadable until found, and GEMS.LOG never gives an answer away', () => {
    expect(run('type padlock.sys').out).toEqual(['File not found']);
    expect(run('type padlock.sys', ctx({ found: ['padlock'] })).out).toEqual(GEMS.find((g) => g.id === 'padlock')!.text);
    const log = gemsLog([]).join('\n');
    for (const g of GEMS) {
      expect(log).toContain(g.clue);
      expect(log).not.toContain(g.text[0]);
    }
    expect(run('del gems.log').resetGems).toBe(true);
  });

  it('every gem has a different file name, and ten of them', () => {
    expect(new Set(GEMS.map((g) => g.file)).size).toBe(GEMS.length);
    expect(GEMS).toHaveLength(10);
  });
});

describe('display options', () => {
  it('falls back to the defaults for anything stored that is not a choice', () => {
    expect(fixDisplay(null)).toEqual(DEFAULT_DISPLAY);
    expect(fixDisplay({ phosphor: 'pink', size: 'huge', scanlines: 'no' })).toEqual(DEFAULT_DISPLAY);
    expect(fixDisplay({ phosphor: 'paper', contrast: 'high', scanlines: false, motion: 'off' })).toMatchObject({ phosphor: 'paper', contrast: 'high', scanlines: false, motion: 'off' });
  });

  it('the early script (display.js) knows every colour display.ts offers', () => {
    const early = readFileSync('site/public/display.js', 'utf8');
    for (const p of ['amber', 'white', 'paper']) expect(early).toContain(`'${p}'`);
    expect(early).toContain('doscape.site.display');
  });
});

describe('facts the website repeats', () => {
  it('How to play says the right number of free hint tokens', () => {
    const page = readFileSync('site/src/pages/HowToPlay.tsx', 'utf8');
    expect(page).toContain(`const FREE = ${FREE_DAILY_TOKENS};`);
  });

  it('names one domain, playdoscape.com, everywhere (doscape.com was taken)', () => {
    const files = ['site/index.html', 'site/public/_headers', 'site/src/config.ts', ...readdirSync('site/legal').map((f) => `site/legal/${f}`)];
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      expect(src.match(/(?<![a-z])doscape\.com/gi), f).toBeNull();
    }
    expect(readFileSync('site/src/config.ts', 'utf8')).toContain("SITE_URL = 'https://playdoscape.com'");
  });

  it('visit statistics can load on the website but never in the game (the privacy policy says so)', () => {
    // The policy a path's rule sets: the Content-Security-Policy line under it.
    const rules = readFileSync('site/public/_headers', 'utf8').split(/\r?\n(?=\/)/);
    const rule = (path: string) => rules.find((r) => r.split(/\r?\n/)[0] === path) ?? '';
    const csp = (path: string) => /^  Content-Security-Policy: (.+)$/m.exec(rule(path))?.[1] ?? '';
    expect(csp('/*')).toContain('https://static.cloudflareinsights.com');
    expect(csp('/play/*')).toContain("script-src 'self' 'unsafe-inline';");
    expect(csp('/play/*')).not.toContain('cloudflareinsights');
    // Without this the site-wide policy would apply to the game as well.
    expect(rule('/play/*')).toContain('  ! Content-Security-Policy');
    expect(readFileSync('site/legal/privacy-policy.md', 'utf8')).toContain('no analytics inside the game');
  });

  it('only chapter titles reach the website, never a chapter file', () => {
    for (const f of readdirSync('site/src', { recursive: true }) as string[]) {
      if (!/\.(tsx?|css)$/.test(f)) continue;
      const src = readFileSync(`site/src/${f}`, 'utf8');
      const imports = src.split('\n').filter((l) => /^\s*(import|export) .* from /.test(l)).join('\n');
      expect(imports, f).not.toMatch(/chapters\/|engine\/|src\/store'|entitlements|profile|session/);
    }
  });
});

describe('social accounts', () => {
  const sample = [
    { id: 'a', label: 'A', handle: '@a', href: 'https://example.com/a', live: true },
    { id: 'b', label: 'B', handle: '@b', href: 'https://example.com/b', live: false },
  ];

  it('only live accounts are ever listed', () => {
    expect(liveAccounts(sample).map((s) => s.id)).toEqual(['a']);
    expect(SOCIAL.every((s) => s.live)).toBe(true);
    expect(SOCIAL).toHaveLength(ACCOUNTS.filter((s) => s.live).length);
  });

  it('the footer, the press kit and the search-engine data all use the live list, never the plan', () => {
    for (const f of ['site/src/components/Layout.tsx', 'site/src/pages/Press.tsx', 'site/src/seo.ts']) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).toMatch(/import \{[^}]*\bSOCIAL\b[^}]*\} from '(\.\.\/)?(\.\/)?(\.\.\/)?social'/);
      expect(src, f).not.toContain('ACCOUNTS');
    }
    // Both lists stay hidden while nothing is live.
    expect(readFileSync('site/src/components/Layout.tsx', 'utf8')).toContain('SOCIAL.length > 0');
    expect(readFileSync('site/src/pages/Press.tsx', 'utf8')).toContain('SOCIAL.length > 0');
  });

  it('every account is complete, https, and has its own id and label', () => {
    expect(new Set(ACCOUNTS.map((s) => s.id)).size).toBe(ACCOUNTS.length);
    expect(new Set(ACCOUNTS.map((s) => s.label)).size).toBe(ACCOUNTS.length);
    for (const s of ACCOUNTS) {
      expect(s.label, s.id).not.toBe('');
      expect(s.handle, s.id).not.toBe('');
      expect(s.href, s.id).toMatch(/^https:\/\/[^\s]+$/);
      if (s.profile) expect(s.profile, s.id).toMatch(/^https:\/\/[^\s]+$/);
    }
  });

  it('plans the channels the launch needs', () => {
    for (const id of ['discord', 'youtube', 'tiktok', 'bluesky', 'instagram', 'threads', 'facebook', 'x', 'reddit', 'itch', 'linkedin']) {
      expect(ACCOUNTS.map((s) => s.id), id).toContain(id);
    }
    // Bluesky's handle is the domain itself (a DNS record proves it): docs/social/BLUESKY.md.
    expect(ACCOUNTS.find((s) => s.id === 'bluesky')?.handle).toBe('@playdoscape.com');
  });

  it('/discord has a redirect, and the invite is set before Discord goes live', () => {
    const rule = readFileSync('site/public/_redirects', 'utf8')
      .split(/\r?\n/)
      .find((l) => /^\/discord\s/.test(l));
    expect(rule).toBeDefined();
    if (ACCOUNTS.find((s) => s.id === 'discord')?.live) {
      expect(rule).toMatch(/^\/discord\s+https:\/\/discord\.gg\/\S+\s+30[12]$/);
    }
  });
});
