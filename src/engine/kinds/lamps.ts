// lamps: a code lock that lights one lamp under each digit you try
// (like Wordle). The player types ENTER and the digits.
//
//   type: lamps
//   code: "135"                     in quotes, so it stays text
//   symbols: { right: "■", near: "○", none: "·" }   optional; shown under each digit
//   bad_length: The lock has three digits.          said if they type the wrong number of digits
//   right: [actions]                what happens when the code is right
//   wrong: [actions]                what happens otherwise

import { digitsOf } from '../text.ts';
import { isStr, isObj, type Kind, type Check } from './kind.ts';
import { LIMITS } from '../limits.ts';
import type { Action, Ctx } from '../types';

interface LampsCfg { code: string; symbols?: { right: string; near: string; none: string }; bad_length: string; right: Action[]; wrong: Action[] }

const SYMBOLS = { right: '■', near: '○', none: '·' };

/** One lamp per digit: right number in the right place, right number in the wrong place, or not in the code. */
export function lampFeedback(guess: string, code: string, sym = SYMBOLS): string[] {
  return [...guess].map((d, i) => (code[i] === d ? sym.right : code.includes(d) ? sym.near : sym.none));
}

export const lamps: Kind = {
  keys: ['code', 'symbols', 'bad_length', 'right', 'wrong'],
  actionKeys: ['right', 'wrong'],
  condKeys: [],
  check(cfg, path, c: Check) {
    if (typeof cfg.code === 'number') c.error(`${path}.code`, 'put the code in quotes (like "135") so it stays text');
    else if (!isStr(cfg.code) || !/^\d+$/.test(cfg.code)) c.error(`${path}.code`, 'must be text made of digits, like "135"');
    else if (cfg.code.length > LIMITS.code) c.error(`${path}.code`, `has ${cfg.code.length} digits; the limit is ${LIMITS.code}`);
    if (cfg.symbols !== undefined) {
      if (!isObj(cfg.symbols)) c.error(`${path}.symbols`, 'must have right, near and none');
      else {
        for (const k of ['right', 'near', 'none']) if (!isStr(cfg.symbols[k])) c.error(`${path}.symbols.${k}`, 'must be a single symbol');
        for (const k of Object.keys(cfg.symbols)) if (!['right', 'near', 'none'].includes(k)) c.error(`${path}.symbols.${k}`, 'unknown key (use right, near, none)');
      }
    }
    c.text(cfg.bad_length, `${path}.bad_length`);
    c.actions(cfg.right, `${path}.right`);
    c.actions(cfg.wrong, `${path}.wrong`);
  },
  act(ctx: Ctx, _id: string, cfg: LampsCfg) {
    const digits = digitsOf(ctx.cmd.obj);
    if (digits.length !== cfg.code.length) { ctx.out.say(cfg.bad_length); return; }
    ctx.out.say(`   ${digits.split('').join('   ')}`, 'title');
    ctx.out.say(`   ${lampFeedback(digits, cfg.code, cfg.symbols).join('   ')}`, 'title');
    ctx.run(digits === cfg.code ? cfg.right : cfg.wrong);
  },
};
