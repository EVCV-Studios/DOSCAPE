// slide: a sliding-tile picture (3 x 3 tiles, the bottom-right one is the gap).
// The picture is drawn in plain characters. The screen code (src/ui/slide.ts)
// shows it; when the player finishes, the chapter's `onSolved` actions run.
//
//   type: slide
//   title: " PICTURE PUZZLE "        title bar of the puzzle window
//   art: [...]                      the finished picture, one text row per entry
//   tile_w: 7                       how wide / tall one tile is; the art is 3 tiles wide and 3 tall
//   tile_h: 4
//   done_text: CLICK.               shown when it is solved
//   step_back: picture              "You step back from the picture." when the player gives up
//   if: "room:hall & !solved"       only counts as solved if this holds (optional)
//   onSolved: [actions]
//
// Start it from a rule with the action `puzzle: <this puzzle's id>`.

import { isInt, isStr, isList, strings, type Kind, type Check } from './kind.ts';
import { LIMITS } from '../limits.ts';
import type { Action, Ctx } from '../types';

export interface SlideCfg { title: string; art: string[]; tile_w: number; tile_h: number; done_text: string; step_back: string; onSolved: Action[] }

/** The line the screen code looks for: "open this puzzle". */
export const puzzleMarker = (id: string) => `\u0000PUZZLE:${id}`;

export const slide: Kind = {
  keys: ['title', 'art', 'tile_w', 'tile_h', 'done_text', 'step_back', 'if', 'onSolved'],
  actionKeys: ['onSolved'],
  condKeys: ['if'],
  check(cfg, path, c: Check) {
    if (!isStr(cfg.title)) c.error(`${path}.title`, 'must be text');
    if (!isInt(cfg.tile_w) || cfg.tile_w < 1 || cfg.tile_w > LIMITS.slideTileW) c.error(`${path}.tile_w`, `must be a whole number from 1 to ${LIMITS.slideTileW}`);
    if (!isInt(cfg.tile_h) || cfg.tile_h < 1 || cfg.tile_h > LIMITS.slideTileH) c.error(`${path}.tile_h`, `must be a whole number from 1 to ${LIMITS.slideTileH}`);
    const tw = cfg.tile_w, th = cfg.tile_h;
    const sized = isInt(tw) && tw >= 1 && tw <= LIMITS.slideTileW && isInt(th) && th >= 1 && th <= LIMITS.slideTileH;
    if (strings(cfg, 'art', path, c, 'a list of text rows', 3 * LIMITS.slideTileH, 3 * LIMITS.slideTileW) && sized) {
      const art = cfg.art as string[];
      if (art.length !== 3 * th) c.error(`${path}.art`, `needs ${3 * th} rows (3 tiles x tile_h), has ${art.length}`);
      art.forEach((row, i) => {
        if (typeof row === 'string' && [...row].length !== 3 * tw) c.error(`${path}.art[${i}]`, `must be ${3 * tw} characters wide (3 tiles x tile_w), is ${[...row].length}`);
      });
    }
    if (!isStr(cfg.done_text)) c.error(`${path}.done_text`, 'must be text');
    if (!isStr(cfg.step_back)) c.error(`${path}.step_back`, 'must be text (what the player steps back from)');
    if (cfg.if !== undefined) c.cond(cfg.if, `${path}.if`);
    if (!isList(cfg.onSolved)) c.error(`${path}.onSolved`, 'must be a list of actions');
    else c.actions(cfg.onSolved, `${path}.onSolved`);
  },
  act(ctx: Ctx, id: string) {
    ctx.out.lines.push({ text: puzzleMarker(id), kind: 'sys' });
  },
};
