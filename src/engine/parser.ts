// Turns what the player typed into { verb, obj, obj2 }.
// Verbs are normalised through synonyms; objects stay as plain text and each
// room decides what they mean (see aliases in world.ts).

export interface Command {
  raw: string;
  verb: string;
  obj: string;
  obj2: string;
  /** The verb word(s) as the player typed them, lower case ("put out", "dance"). Used for replies like "I don't know how to dance." */
  said?: string;
  /** Other verbs this command may also be taken as. A rule matches when its `verbs` hold the verb OR any of these. */
  alts?: string[];
}

const DIRS: Record<string, string> = {
  n: 'north', north: 'north', s: 'south', south: 'south',
  e: 'east', east: 'east', w: 'west', west: 'west',
  u: 'up', up: 'up', d: 'down', down: 'down',
  back: 'back', out: 'back',
};

// Multi-word phrases first, so "look at" wins over "look".
const VERB_PHRASES: [string, string][] = [
  ['look around', 'look'], ['look at', 'examine'], ['look in', 'examine'], ['look under', 'search'],
  ['look inside', 'search'], ['look behind', 'search'], ['look beneath', 'search'], ['switch on', 'use'],
  ['pick up', 'take'], ['feel around', 'search'], ['turn on', 'use'], ['log on', 'use'], ['log in', 'use'],
  ['climb into', 'go'], ['climb in', 'go'], ['crawl into', 'go'], ['go into', 'go'], ['get in', 'go'],
  ['type in', 'enter'], ['punch in', 'enter'],
];

// Two-word verbs that become a verb the game itself does not define (chapters catch them with `extra_verbs`).
// [phrase, verb, other verbs a rule may also use for it]. The "other verbs" keep every chapter that already
// caught the old reading working: "put out" has always reached a rule on `put`, and still does.
const LOOSE_PHRASES: [string, string, string[]][] = [
  ['put out', 'extinguish', ['put']], ['blow out', 'extinguish', ['blow']], ['snuff out', 'extinguish', ['snuff']],
  ['turn off', 'extinguish', ['turn']], ['switch off', 'extinguish', []],
  // "put on" also reaches `put` (as it always did), never `use`: "put on winch" must not work a machine.
  ['put on', 'wear', ['put']],
];

// "look inside/behind/beneath" mean SEARCH only with a thing named; on their own they stay LOOK.
const NEEDS_OBJECT = new Set(['look inside', 'look behind', 'look beneath']);

const VERBS: Record<string, string> = {
  l: 'look', look: 'look',
  x: 'examine', examine: 'examine', inspect: 'examine', check: 'examine', read: 'examine', study: 'examine', view: 'examine',
  take: 'take', get: 'take', grab: 'take', pickup: 'take', collect: 'take',
  search: 'search', feel: 'search', grope: 'search', rummage: 'search', lift: 'search',
  light: 'light', ignite: 'light', strike: 'light', burn: 'light',
  use: 'use', operate: 'use', activate: 'use', boot: 'use',
  open: 'open', unscrew: 'open', remove: 'open', pry: 'open', unlock: 'open',
  i: 'inventory', inv: 'inventory', inventory: 'inventory',
  go: 'go', walk: 'go', crawl: 'go', climb: 'go', move: 'go', head: 'go', enter_room: 'go',
  answer: 'answer', say: 'answer', speak: 'answer', solve: 'answer', guess: 'answer', shout: 'answer', whisper: 'answer', yell: 'answer',
  enter: 'enter', type: 'enter', input: 'enter', punch: 'enter', press: 'enter', dial: 'enter', code: 'enter',
  help: 'help', '?': 'help', commands: 'help',
  hint: 'hint', clue: 'hint',
  restart: 'restart', reset: 'restart', newgame: 'restart',
  quit: 'quit', exit: 'quit',
  sound: 'sound', mute: 'sound',
  wait: 'wait', z: 'wait', sleep: 'wait', rest: 'wait',
  xyzzy: 'xyzzy', plugh: 'xyzzy',
  cls: 'cls', clear: 'cls',
  credits: 'credits', about: 'credits', ver: 'credits', version: 'credits',
  dir: 'dir', ls: 'dir',
};

const FILLER = new Set(['the', 'a', 'an', 'some', 'my', 'please', 'with', 'at', 'to', 'into', 'in', 'on', 'onto', 'using', 'of']);

export function normalise(input: string): string {
  return input.toLowerCase().replace(/[^a-z0-9?\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function parse(input: string): Command {
  const raw = input.trim();
  let text = normalise(input);
  if (!text) return { raw, verb: '', obj: '', obj2: '' };

  // A bare direction is a move. (Own-property lookups: a typed word like "constructor" must not find something inherited.)
  if (Object.hasOwn(DIRS, text)) return { raw, verb: 'go', obj: DIRS[text], obj2: '', said: text };
  // A bare number is a code typed on whatever keypad is nearby.
  if (/^\d+$/.test(text)) return { raw, verb: 'enter', obj: text, obj2: '' };

  let verb = '';
  let said = '';
  let alts: string[] | undefined;
  for (const [phrase, v] of VERB_PHRASES) {
    if (text === phrase || text.startsWith(phrase + ' ')) {
      verb = text === phrase && NEEDS_OBJECT.has(phrase) ? 'look' : v;
      said = phrase;
      text = text.slice(phrase.length).trim();
      break;
    }
  }
  if (!verb) {
    for (const [phrase, v, other] of LOOSE_PHRASES) {
      if (text === phrase || text.startsWith(phrase + ' ')) {
        verb = v;
        said = phrase;
        alts = other.length ? other : undefined;
        text = text.slice(phrase.length).trim();
        break;
      }
    }
  }
  if (!verb) {
    const [first, ...rest] = text.split(' ');
    verb = Object.hasOwn(VERBS, first) ? VERBS[first] : first;
    said = first;
    text = rest.join(' ');
  }
  const done = (c: Command): Command => (alts ? { ...c, said, alts } : { ...c, said });

  // Answers and codes keep every word: "say foot steps" must stay intact.
  if (verb === 'answer' || verb === 'enter') {
    return done({ raw, verb, obj: text.replace(/^(is|it s|its|it is)\s+/, '').trim(), obj2: '' });
  }

  // "use key on door" -> obj "key", obj2 "door"
  let obj = text;
  let obj2 = '';
  const split = text.match(/^(.*?)\s+(?:on|with|into|in|at|to|using)\s+(.*)$/);
  if (split) {
    obj = split[1];
    obj2 = split[2];
  }
  const strip = (s: string) => s.split(' ').filter((w) => !FILLER.has(w)).join(' ').trim();
  obj = strip(obj);
  obj2 = strip(obj2);
  if (verb === 'go' && Object.hasOwn(DIRS, obj)) obj = DIRS[obj];
  return done({ raw, verb, obj, obj2 });
}

/** True when the player's words match any alias (whole-word, order-free for multi-word aliases). */
export function matches(text: string, aliases: string[]): boolean {
  if (!text) return false;
  const words = text.split(' ');
  return aliases.some((a) => {
    const parts = a.split(' ');
    return parts.every((p) => words.includes(p));
  });
}

/** The words that mean "move". Rules and exits are written with these. */
export const DIRECTIONS = ['north', 'south', 'east', 'west', 'up', 'down', 'back'];

/** If the parser turns this word into a different verb, which one? (So the validator can warn that a rule on it would never fire.) */
export function verbSynonym(word: string): string | undefined {
  const v = Object.hasOwn(VERBS, word) ? VERBS[word] : undefined;
  return v && v !== word ? v : undefined;
}

/** Every verb the parser itself produces. Anything else a player types as the first word passes through as typed. */
export const KNOWN_VERBS: readonly string[] = [...new Set([...Object.values(VERBS), ...VERB_PHRASES.map(([, v]) => v), 'go', 'enter'])];

/** Verbs the game handles itself, before any room sees them. A rule on one of these never fires. */
export const GLOBAL_VERBS: readonly string[] = ['help', 'hint', 'inventory', 'quit', 'xyzzy', 'dir', 'restart', 'sound', 'cls', 'credits'];
