// patrol: a searchlight (or guard) that moves one step every time the player
// does something in the patrolled area. If it lands on the spot the player is
// standing in, they are spotted. Uses state.beam.
//
//   type: patrol
//   cycle: [left, middle, right, wall, wall]   where it points, step by step (repeats)
//   start: 4                    where it points when the area is entered (a number in the cycle; the first step is 0)
//   says: { left: "...", ... }  one line shown for each place it points
//   area: [hall_door, ...]      rooms where it keeps moving. Walking out of them stops the clock.
//   watch: { hall_left: left, ... }   room -> the place that is dangerous for it
//   spotted: [actions]          what happens when it lands on you
//
// `reset: id` puts it back at `start`; `show: id` prints where it points now (without moving it).
//
// It moves after every command that the area's room understood, if you are
// still in the area afterwards and the chapter is not finished.

import { isInt, isObj, isList, isStr, strings, cap, type Kind, type Check } from './kind.ts';
import { LIMITS } from '../limits.ts';
import type { Action, Ctx } from '../types';

export interface PatrolCfg { cycle: string[]; start: number; says: Record<string, string>; area: string[]; watch: Record<string, string>; spotted: Action[] }

export const patrol: Kind = {
  keys: ['cycle', 'start', 'says', 'area', 'watch', 'spotted'],
  actionKeys: ['spotted'],
  condKeys: [],
  check(cfg, path, c: Check) {
    const cycleOk = strings(cfg, 'cycle', path, c, 'a list of places', LIMITS.patrolCycle);
    if (!isInt(cfg.start) || (cycleOk && (cfg.start < 0 || cfg.start >= (cfg.cycle as unknown[]).length))) {
      c.error(`${path}.start`, 'must be a whole number that is a position in the cycle (the first is 0)');
    }
    if (!isObj(cfg.says)) c.error(`${path}.says`, 'must say one line for each place in the cycle');
    else if (cap(c, Object.keys(cfg.says), LIMITS.patrolCycle, `${path}.says`, 'places')) {
      if (cycleOk) for (const place of new Set(cfg.cycle as string[])) if (!isStr(cfg.says[place])) c.error(`${path}.says.${place}`, 'missing: what the player sees when it points here');
      for (const [k, v] of Object.entries(cfg.says)) c.text(v, `${path}.says.${k}`);
    }
    if (!isList(cfg.area) || cfg.area.length === 0) c.error(`${path}.area`, 'must be a list of rooms');
    else if (cap(c, cfg.area, LIMITS.patrolRooms, `${path}.area`, 'rooms')) cfg.area.forEach((r, i) => c.room(r, `${path}.area[${i}]`));
    if (!isObj(cfg.watch)) c.error(`${path}.watch`, 'must map each dangerous room to the place it is dangerous from');
    else if (cap(c, Object.keys(cfg.watch), LIMITS.patrolRooms, `${path}.watch`, 'rooms')) {
      for (const [room, place] of Object.entries(cfg.watch)) {
        c.room(room, `${path}.watch.${room}`);
        if (isList(cfg.area) && !cfg.area.includes(room)) c.error(`${path}.watch.${room}`, 'is not in `area`');
        if (cycleOk && !(cfg.cycle as unknown[]).includes(place)) c.error(`${path}.watch.${room}`, `"${String(place)}" is not in the cycle`);
      }
    }
    c.actions(cfg.spotted, `${path}.spotted`);
  },
  reset(ctx: Ctx, _id: string, cfg: PatrolCfg) { ctx.s.beam = cfg.start; },
  /** `show: id` prints the line for where it points right now, without moving it. */
  show(ctx: Ctx, _id: string, cfg: PatrolCfg) {
    const at = cfg.cycle[(ctx.s.beam ?? 0) % cfg.cycle.length];
    ctx.out.dim(cfg.says[at]);
  },
};

/** Called after the player's command was understood in `from`. Moves the light on. */
export function patrolTick(ctx: Ctx, cfg: PatrolCfg, from: string) {
  const { s, out } = ctx;
  if (ctx.frozen || !cfg.area.includes(from) || s.mode === 'won' || !cfg.area.includes(s.room)) return;
  s.beam = ((s.beam ?? 0) + 1) % cfg.cycle.length;
  const at = cfg.cycle[s.beam];
  out.dim(cfg.says[at]);
  if (cfg.watch[s.room] === at) ctx.run(cfg.spotted);
}
