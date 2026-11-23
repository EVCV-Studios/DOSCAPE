// maze: a string of exact moves (a crawl-space). The right direction moves you one
// step on; any wrong direction throws you back to the start. Uses state.mazeStep.
//
//   type: maze
//   route: [north, east, ...]        the right directions, in order
//   junctions: [...]                 one description per step (the first is used if there are fewer)
//   step: You crawl {dir}.           said after a right turn
//   lost: [..., ...]                 said after a wrong turn
//   done: [actions]                  what happens at the end of the route

import { fill } from '../text.ts';
import { isStr, isList, strings, type Kind, type Check } from './kind.ts';
import { LIMITS } from '../limits.ts';
import type { Action, Ctx } from '../types';

interface MazeCfg { route: string[]; junctions: string[]; step: string; lost: string[]; done: Action[] }

const COMPASS = ['north', 'south', 'east', 'west'];

export const maze: Kind = {
  keys: ['route', 'junctions', 'step', 'lost', 'done'],
  actionKeys: ['done'],
  condKeys: [],
  check(cfg, path, c: Check) {
    if (strings(cfg, 'route', path, c, 'a list of directions', LIMITS.mazeRoute)) {
      (cfg.route as unknown[]).forEach((d, i) => {
        if (isStr(d) && !COMPASS.includes(d)) c.error(`${path}.route[${i}]`, `"${d}" is not north, south, east or west`);
      });
    }
    if (strings(cfg, 'junctions', path, c, 'a list of descriptions', LIMITS.mazeRoute, LIMITS.text) && isList(cfg.junctions)) cfg.junctions.forEach((t, i) => c.text(t, `${path}.junctions[${i}]`));
    c.text(cfg.step, `${path}.step`);
    if (strings(cfg, 'lost', path, c, 'a list of lines', LIMITS.mazeLost, LIMITS.text)) (cfg.lost as unknown[]).forEach((t, i) => c.text(t, `${path}.lost[${i}]`));
    c.actions(cfg.done, `${path}.done`);
  },
  act(ctx: Ctx, _id: string, cfg: MazeCfg) {
    const { s, out, cmd } = ctx;
    if (cmd.obj === cfg.route[s.mazeStep]) {
      s.mazeStep++;
      if (s.mazeStep >= cfg.route.length) { ctx.run(cfg.done); return; }
      out.say(fill(cfg.step, cmd));
      out.gap();
      ctx.look();
    } else {
      s.mazeStep = 0;
      for (const line of cfg.lost) out.say(fill(line, cmd));
      out.gap();
      ctx.look();
    }
  },
  show(ctx: Ctx, _id: string, cfg: MazeCfg) {
    ctx.out.say(cfg.junctions[ctx.s.mazeStep] ?? cfg.junctions[0]);
  },
  reset(ctx: Ctx) { ctx.s.mazeStep = 0; },
};
