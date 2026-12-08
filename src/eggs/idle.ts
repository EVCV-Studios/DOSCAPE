// Idle timer for the screensaver, and a small "every N ms" gate for hint
// lines. Pure: the caller passes the time in (Date.now() or a test value) and
// feeds it events, so nothing here uses a real clock or timer.

export interface IdleTracker {
  /** Something happened (key, tap, command): restart the countdown. */
  touch(now: number): void;
  /** Has the player been idle for the whole period? */
  isIdle(now: number): boolean;
  /**
   * True once each time the period runs out, then false until the next touch.
   * Poll this from a setInterval; start the saver when it returns true.
   */
  fire(now: number): boolean;
  /** Milliseconds since the last event. */
  idleFor(now: number): number;
}

/** `ms` of no events counts as idle (2 minutes in the game: 120_000). */
export function idleTracker(ms: number, start = 0): IdleTracker {
  let last = start;
  let fired = false;
  return {
    touch(now) { last = now; fired = false; },
    isIdle: (now) => now - last >= ms,
    fire(now) {
      if (fired || now - last < ms) return false;
      fired = true;
      return true;
    },
    idleFor: (now) => now - last,
  };
}

/** Time since the player was last active before the saver should start. */
export const SAVER_IDLE_MS = 120_000;
/** How often the saver may show one hint line. */
export const SAVER_HINT_EVERY_MS = 20_000;
/** How long a hint line stays up. */
export const SAVER_HINT_SHOW_MS = 5_000;

/** A gate that opens once every `every` ms. */
export function intervalGate(every: number, start = 0) {
  let next = start + every;
  return (now: number): boolean => {
    if (now < next) return false;
    next = now + every;
    return true;
  };
}
