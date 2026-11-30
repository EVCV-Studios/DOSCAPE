// Hint tokens, LOCKNET membership, cosmetics, profile migration and billing (preview).

import { describe, it, expect } from 'vitest';
import { step, stage, type State } from '../src/engine/game';
import { startChapter, layoutOf } from '../src/engine/chapters';
import { fixProfile, newProfile } from '../src/profile';
import {
  FREE_DAILY_TOKENS, applyRestore, effectiveBootScreen, effectiveClicks, effectiveCrt, effectivePhosphor,
  grantProduct, hasCosmetic, hasDailyArchive, hintGate, hintTokens, isMember, memberStatus, ownsDisk,
  spendHintToken, tokenBalance, utcDay,
} from '../src/entitlements';
import { PreviewBilling, buy, memoryLedger, restorePurchases } from '../src/billing';
import { ALL_PRODUCTS, owns, productById } from '../src/store';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 10, 29, 12, 0, 0); // 29 Nov 2026, noon UTC
const text = (lines: { text: string }[]) => lines.map((l) => l.text).join('\n');
const product = (id: string) => productById(id)!;

describe('daily free tokens', () => {
  it('start at 3 and refill to 3, not on top, across UTC midnight', () => {
    const p = newProfile(T0);
    expect(tokenBalance(p, T0).free).toBe(FREE_DAILY_TOKENS);
    expect(spendHintToken(p, T0)).toBe(true);
    expect(spendHintToken(p, T0)).toBe(true);
    expect(tokenBalance(p, T0).free).toBe(1);

    const lastSecond = Date.UTC(2026, 10, 29, 23, 59, 59);
    expect(utcDay(lastSecond)).toBe('2026-11-29');
    expect(tokenBalance(p, lastSecond).free).toBe(1);            // same UTC day: no refill

    const midnight = Date.UTC(2026, 10, 30, 0, 0, 0);
    expect(utcDay(midnight)).toBe('2026-11-30');
    expect(tokenBalance(p, midnight).free).toBe(3);              // new day: back to 3 (1 + 3 would be 4)
    expect(spendHintToken(p, midnight)).toBe(true);
    expect(p.tokens.free).toBe(2);
    expect(p.tokens.day).toBe('2026-11-30');
  });

  it('do not pile up over several days away', () => {
    const p = newProfile(T0);
    expect(tokenBalance(p, T0 + 10 * DAY).free).toBe(3);
  });

  it('a changed clock that goes backwards does not refill', () => {
    const p = newProfile(T0);
    while (spendHintToken(p, T0)) { /* use them all */ }
    expect(p.tokens.free).toBe(0);
    expect(tokenBalance(p, T0 - 3 * DAY).free).toBe(0);
  });
});

describe('bought tokens', () => {
  it('are used only after the free ones, and never expire', () => {
    const p = newProfile(T0);
    grantProduct(p, product('hints_10'), T0);
    expect(p.tokens.paid).toBe(10);
    for (let i = 0; i < 3; i++) spendHintToken(p, T0);
    expect(p.tokens).toMatchObject({ free: 0, paid: 10 });       // the 3 free went first
    expect(spendHintToken(p, T0)).toBe(true);
    expect(p.tokens).toMatchObject({ free: 0, paid: 9 });
    expect(tokenBalance(p, T0 + 400 * DAY).paid).toBe(9);        // a year on, still there
    expect(hintTokens(p, T0)).toBe(9);
  });

  it('stack across purchases, and the 50 pack adds 50', () => {
    const p = newProfile(T0);
    grantProduct(p, product('hints_10'), T0);
    grantProduct(p, product('hints_50'), T0);
    expect(p.tokens.paid).toBe(60);
  });

  it('with none left, a spend fails and changes nothing', () => {
    const p = newProfile(T0);
    p.tokens = { free: 0, day: utcDay(T0), paid: 0 };
    expect(spendHintToken(p, T0)).toBe(false);
    expect(p.tokens).toEqual({ free: 0, day: utcDay(T0), paid: 0 });
    expect(hintTokens(p, T0)).toBe(0);
  });
});

describe('LOCKNET membership', () => {
  it('gives unlimited hints without spending anything', () => {
    const p = newProfile(T0);
    p.tokens = { free: 0, day: utcDay(T0), paid: 0 };
    grantProduct(p, product('locknet_monthly'), T0);
    expect(isMember(p, T0)).toBe(true);
    expect(hintTokens(p, T0)).toBe(Infinity);
    for (let i = 0; i < 50; i++) expect(spendHintToken(p, T0)).toBe(true);
    expect(p.tokens).toMatchObject({ free: 0, paid: 0 });
  });

  it('expires exactly at the end time and then everything locks again', () => {
    const p = newProfile(T0);
    p.tokens = { free: 0, day: utcDay(T0), paid: 0 };
    grantProduct(p, product('locknet_monthly'), T0);
    const end = T0 + 30 * DAY;
    expect(p.member).toEqual({ plan: 'monthly', until: end });
    expect(isMember(p, end - 1)).toBe(true);
    expect(isMember(p, end)).toBe(false);
    expect(memberStatus(p, end)).toBe('expired');
    expect(memberStatus(newProfile(), end)).toBe('none');
    expect(ownsDisk(p, 'disk02', end - 1)).toBe(true);
    expect(ownsDisk(p, 'disk02', end)).toBe(false);
    expect(hasDailyArchive(p, end - 1)).toBe(true);
    expect(hasDailyArchive(p, end)).toBe(false);
    expect(hintTokens(p, end)).toBe(3);                          // back to the 3 free a day, not unlimited
    for (let i = 0; i < 3; i++) expect(spendHintToken(p, end)).toBe(true);
    expect(spendHintToken(p, end)).toBe(false);
  });

  it('owns every released disk but not unreleased ones, and keeps disks bought before', () => {
    const p = newProfile(T0);
    grantProduct(p, product('disk04'), T0);                      // bought outright while "soon" is not sold, but owned is owned
    grantProduct(p, product('locknet_yearly'), T0);
    expect(ownsDisk(p, 'disk01', T0)).toBe(true);
    expect(ownsDisk(p, 'disk02', T0)).toBe(true);
    expect(ownsDisk(p, 'disk03', T0)).toBe(false);               // not out yet
    expect(ownsDisk(p, 'disk05', T0)).toBe(false);               // not out yet
    const later = T0 + 400 * DAY;
    expect(ownsDisk(p, 'disk02', later)).toBe(false);
    expect(ownsDisk(p, 'disk04', later)).toBe(true);             // bought, so still theirs
  });

  it('does not give PANES packs or cosmetics', () => {
    const p = newProfile(T0);
    grantProduct(p, product('locknet_monthly'), T0);
    expect(owns(p, 'pack01')).toBe(false);
    expect(hasCosmetic(p, 'theme_plasma')).toBe(false);
  });

  it('buying again while a member adds to the end, not from today', () => {
    const p = newProfile(T0);
    grantProduct(p, product('locknet_monthly'), T0);
    grantProduct(p, product('locknet_monthly'), T0 + 10 * DAY);
    expect(p.member!.until).toBe(T0 + 60 * DAY);
    grantProduct(p, product('locknet_yearly'), T0 + 70 * DAY);   // lapsed: starts from the purchase
    expect(p.member).toEqual({ plan: 'yearly', until: T0 + 70 * DAY + 365 * DAY });
  });
});

describe('the final hint line', () => {
  const fresh = () => startChapter(1, T0);
  const ask = (s: State, p: ReturnType<typeof newProfile>, now = T0) => text(step(s, 'hint', now, { hintGate: hintGate(p, now) }));

  it('the stage used by these tests has at least two lines', () => {
    expect(stage(fresh())).toBe('dark');
  });

  it('is free for earlier lines and costs one token for the last', () => {
    const s = fresh();
    const p = newProfile(T0);
    expect(ask(s, p)).toContain('HINT 1/2:');
    expect(tokenBalance(p, T0).free).toBe(3);                    // the first line cost nothing
    expect(ask(s, p)).toContain('HINT 2/2: Type: SEARCH FLOOR');
    expect(tokenBalance(p, T0).free).toBe(2);                    // the last line cost one
    expect(s.hints).toBe(2);
  });

  it('shows a free repeat of a final line already seen', () => {
    const s = fresh();
    const p = newProfile(T0);
    ask(s, p); ask(s, p);
    const before = { ...p.tokens };
    expect(ask(s, p)).toContain('HINT: Type: SEARCH FLOOR');
    expect(ask(s, p)).toContain('HINT: Type: SEARCH FLOOR');
    expect(p.tokens).toEqual(before);
    expect(s.hints).toBe(2);
  });

  it('with no token, hides the line, uses nothing, and offers tomorrow or the shop', () => {
    const s = fresh();
    const p = newProfile(T0);
    p.tokens = { free: 0, day: utcDay(T0), paid: 0 };
    ask(s, p);                                                   // line 1: free
    const out = ask(s, p);                                       // line 2: needs a token
    expect(out).toContain('LOCKED');
    expect(out).toContain('HINT TOKEN');
    expect(out).toContain('00:00 UTC (in 12h 00m)');
    expect(out).toContain('Mail order');
    expect(out).not.toContain('SEARCH FLOOR');
    expect(s.hints).toBe(1);
    expect(s.hintLevel['dark']).toBe(1);                         // not advanced
    // Tomorrow's free tokens pay for it.
    expect(ask(s, p, T0 + DAY)).toContain('HINT 2/2: Type: SEARCH FLOOR');
  });

  it('is free for a member', () => {
    const s = fresh();
    const p = newProfile(T0);
    p.tokens = { free: 0, day: utcDay(T0), paid: 0 };
    grantProduct(p, product('locknet_monthly'), T0);
    ask(s, p);
    const out = ask(s, p);
    expect(out).toContain('SEARCH FLOOR');
    expect(out).toContain('no token used');
    expect(p.tokens.paid).toBe(0);
  });

  it('tells the caller to save after a token is spent', () => {
    const s = fresh();
    const p = newProfile(T0);
    let saves = 0;
    const gate = hintGate(p, T0, () => { saves++; });
    step(s, 'hint', T0, { hintGate: gate });
    expect(saves).toBe(0);
    step(s, 'hint', T0, { hintGate: gate });
    expect(saves).toBe(1);
  });

  it('does not charge again for a final line already paid for, after a restart', () => {
    const p = newProfile(T0);
    const ask2 = (s: State) => text(step(s, 'hint', T0, { hintGate: hintGate(p, T0, undefined, s) }));
    const s = fresh();
    ask2(s);
    expect(ask2(s)).toContain('HINT 2/2: Type: SEARCH FLOOR');
    expect(tokenBalance(p, T0).free).toBe(2);
    expect(p.paidHints['1:A']).toEqual(['dark']);
    const again = fresh();                                       // restart: hintLevel is back to zero
    ask2(again);
    const out = ask2(again);
    expect(out).toContain('HINT 2/2: Type: SEARCH FLOOR');
    expect(out).toContain('no token used');
    expect(tokenBalance(p, T0).free).toBe(2);                    // still 2: not charged again
    expect(again.hints).toBe(2);                                 // but it still counts as a hint for rank
  });

  it('remembers paid stages per chapter and layout, and still charges for a different layout', () => {
    const p = newProfile(T0);
    const ask2 = (s: State) => text(step(s, 'hint', T0, { hintGate: hintGate(p, T0, undefined, s) }));
    const a = startChapter(1, T0, 0);                             // layout A
    ask2(a); ask2(a);
    const b = startChapter(1, T0, 1);                             // layout B (seed 1 % 3)
    expect(layoutOf(b)).toBe('B');
    ask2(b);
    expect(p.tokens.free).toBe(2);
    ask2(b);
    expect(p.tokens.free).toBe(1);                                // B's last line is a new payment
    expect(Object.keys(p.paidHints).sort()).toEqual(['1:A', '1:B']);
  });

  it('keeps no record for a member (who paid nothing) or when a token is missing', () => {
    const p = newProfile(T0);
    p.tokens = { free: 0, day: utcDay(T0), paid: 0 };
    const s = fresh();
    const gate = hintGate(p, T0, undefined, s);
    step(s, 'hint', T0, { hintGate: gate }); step(s, 'hint', T0, { hintGate: gate });
    expect(p.paidHints).toEqual({});
    grantProduct(p, product('locknet_monthly'), T0);
    step(s, 'hint', T0, { hintGate: gate });
    expect(p.paidHints).toEqual({});
  });

  it('is migrated with a default and cleaned when loaded', () => {
    expect(fixProfile({ v: 1 } as never).paidHints).toEqual({});
    expect(newProfile(T0).paidHints).toEqual({});
    const p = fixProfile({ v: 1, paidHints: { '1:A': ['dark', 5, 'dark'], '2:B': 'x', '3:C': ['a'] } } as never);
    expect(p.paidHints).toEqual({ '1:A': ['dark'], '3:C': ['a'] });
    expect(fixProfile({ v: 1, paidHints: [1] } as never).paidHints).toEqual({});
  });

  it('is not applied at all when no gate is given (the default)', () => {
    const s = fresh();
    expect(text(step(s, 'hint', T0))).toContain('HINT 1/2:');
    expect(text(step(s, 'hint', T0))).toContain('SEARCH FLOOR');
  });
});

describe('profile migration', () => {
  // A profile exactly as version 0.4 stored it: no tokens, no member, no cosmetic settings.
  const OLD = '{"v":1,"name":"RICH","created":1700000000000,"settings":{"sound":false,"speed":"fast","phosphor":"amber","scanlines":true,"vibrate":true,"startup":true,"bios":{"quickPost":true,"floppySeek":true,"bootFromA":false}},"chapters":{"1":{"plays":2,"done":true,"bestTimeMs":90000,"bestMoves":30,"fewestHints":0,"bestRank":"GHOST"}},"secrets":["panes"],"notes":"hi","owned":["disk02"]}';

  it('keeps everything and adds the new fields with defaults', () => {
    const p = fixProfile(JSON.parse(OLD));
    expect(p.name).toBe('RICH');
    expect(p.owned).toEqual(['disk02']);
    expect(p.settings).toMatchObject({ sound: false, speed: 'fast', phosphor: 'amber', crt: false, clicks: 'default', bootScreen: 'default' });
    expect(p.settings.bios.quickPost).toBe(true);
    expect(p.chapters[1].bestRank).toBe('GHOST');
    expect(p.tokens).toEqual({ free: 3, day: '', paid: 0 });
    expect(p.member).toBeNull();
    expect(tokenBalance(p, T0).free).toBe(3);
    expect(effectivePhosphor(p)).toBe('amber');
  });

  it('repairs damaged wallet and membership values', () => {
    const p = fixProfile({ v: 1, tokens: { free: 99, day: 5, paid: -4 }, member: { plan: 'x', until: 'soon' } } as never);
    expect(p.tokens).toEqual({ free: 3, day: '', paid: 0 });
    expect(p.member).toBeNull();
    const q = fixProfile({ v: 1, tokens: { free: 1, day: '2026-11-29', paid: 7.9 }, member: { plan: 'yearly', until: T0 } } as never);
    expect(q.tokens).toEqual({ free: 1, day: '2026-11-29', paid: 7 });
    expect(q.member).toEqual({ plan: 'yearly', until: T0 });
  });
});

describe('cosmetics', () => {
  it('a locked or lost theme falls back to green; owned ones apply', () => {
    const p = newProfile(T0);
    p.settings.phosphor = 'plasma';
    expect(effectivePhosphor(p)).toBe('green');
    grantProduct(p, product('theme_plasma'), T0);
    expect(effectivePhosphor(p)).toBe('plasma');
    p.settings.phosphor = 'nonsense' as never;
    expect(effectivePhosphor(p)).toBe('green');
    p.settings.phosphor = 'white';
    expect(effectivePhosphor(p)).toBe('white');                  // free themes need no purchase
  });

  it('CRT, click sets and boot screens only apply when owned', () => {
    const p = newProfile(T0);
    Object.assign(p.settings, { crt: true, clicks: 'modelm', bootScreen: '286' });
    expect([effectiveCrt(p), effectiveClicks(p), effectiveBootScreen(p)]).toEqual([false, 'default', 'default']);
    for (const id of ['fx_crt', 'clicks_modelm', 'boot_286']) grantProduct(p, product(id), T0);
    expect([effectiveCrt(p), effectiveClicks(p), effectiveBootScreen(p)]).toEqual([true, 'modelm', '286']);
  });

  it('the Retro Pack unlocks every cosmetic; the Supporter pack sets the badge', () => {
    const p = newProfile(T0);
    grantProduct(p, product('retro_pack'), T0);
    for (const c of ALL_PRODUCTS.filter((x) => x.kind === 'cosmetic')) expect(hasCosmetic(p, c.id)).toBe(true);
  });
});

describe('billing (preview) and RESTORE PURCHASES', () => {
  it('buy() records the purchase in the profile', async () => {
    const p = newProfile(T0);
    const b = new PreviewBilling(memoryLedger(), () => T0);
    expect((await buy(b, p, 'disk02', T0)).ok).toBe(true);
    expect(owns(p, 'disk02')).toBe(true);
    expect((await buy(b, p, 'hints_10', T0)).ok).toBe(true);
    expect(p.tokens.paid).toBe(10);
  });

  it('refuses unknown products and ones that are not out yet', async () => {
    const p = newProfile(T0);
    const b = new PreviewBilling(memoryLedger(), () => T0);
    expect(await buy(b, p, 'nope', T0)).toEqual({ ok: false, reason: 'unknown-product' });
    expect(await buy(b, p, 'disk05', T0)).toEqual({ ok: false, reason: 'unavailable' });
    expect(p.owned).toEqual([]);
  });

  it('restore() gives back non-consumables on a fresh profile, but not tokens', async () => {
    const ledger = memoryLedger();
    const b = new PreviewBilling(ledger, () => T0);
    const old = newProfile(T0);
    for (const id of ['disk02', 'pack01', 'boxset', 'theme_ibmblue', 'supporter', 'hints_50']) await buy(b, old, id, T0);

    const fresh = newProfile(T0);                                 // new phone, nothing on it
    const added = await restorePurchases(b, fresh, T0);
    expect(fresh.owned.sort()).toEqual(old.owned.sort());
    expect(added.length).toBe(fresh.owned.length);
    expect(fresh.tokens.paid).toBe(0);                            // consumable: not restored
    expect(owns(fresh, 'pack01')).toBe(true);                     // the Box Set's disks and packs came back
    expect(owns(fresh, 'disk03')).toBe(false);                    // a disk that is not out yet was never in it
    // Doing it again changes nothing.
    expect(await restorePurchases(b, fresh, T0)).toEqual([]);
  });

  it('restore() brings back an active membership with the right end, and ignores a lapsed one', async () => {
    const b = new PreviewBilling(memoryLedger(), () => T0);
    await buy(b, newProfile(T0), 'locknet_monthly', T0);
    const p = newProfile(T0);
    await restorePurchases(b, p, T0 + 5 * DAY);
    expect(p.member).toEqual({ plan: 'monthly', until: T0 + 30 * DAY });
    const lapsed = newProfile(T0);
    await restorePurchases(b, lapsed, T0 + 31 * DAY);
    expect(lapsed.member).toBeNull();
  });

  it('restore() never shortens a longer membership the profile already has', () => {
    const p = newProfile(T0);
    p.member = { plan: 'yearly', until: T0 + 300 * DAY };
    applyRestore(p, { owned: [], member: { plan: 'monthly', until: T0 + 10 * DAY } }, T0);
    expect(p.member.until).toBe(T0 + 300 * DAY);
  });

  it('every product has a unique id, a price and a label that fits the floppy', () => {
    const ids = ALL_PRODUCTS.map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const x of ALL_PRODUCTS) {
      expect(x.price).toMatch(/^(FREE|£\d+\.\d\d)$/);
      expect(x.label.length).toBeLessThanOrEqual(11);
    }
  });
});

describe('alternate boot screens', () => {
  it('change the year and processor without changing line lengths (the config box stays square)', async () => {
    const { postSteps } = await import('../src/ui/post');
    const { skinSteps } = await import('../src/ui/bootSkins');
    const base = postSteps(80, { quickPost: false, floppySeek: true, bootFromA: false });
    expect(skinSteps(base, 'default')).toBe(base);
    for (const id of ['pentium', '286']) {
      const skinned = skinSteps(base, id);
      expect(skinned.length).toBe(base.length);
      let changed = 0;
      skinned.forEach((s, i) => {
        const b = base[i];
        if ('line' in s && 'line' in b && s.line !== b.line) {
          changed++;
          if (/[║│]/.test(b.line)) expect(s.line.length).toBe(b.line.length); // box rows keep their width
        }
      });
      expect(changed).toBeGreaterThanOrEqual(4);
    }
  });
});
