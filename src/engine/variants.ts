// Chapter variants ("layouts"): one chapter file can describe 2 to 4 versions of itself.
//
// In the file (see docs/CHAPTER-FORMAT.md, "Variants"):
//
//   variants:
//     A: { values: { safe_code: "915" } }                       # today's layout
//     B: { values: { safe_code: "357" }, flags: [keyInDrawer] } # another one
//
// Everywhere the chapter text says {safe_code}, each layout gets its own value. A layout can
// also switch on flags from the very first move, so rules can say "if: keyInDrawer".
//
// This file turns the data into one plain chapter per layout. It is pure data in, data out
// (no browser, no Node), so the checker, the loader and the tests all use it.

import { LIMITS } from './limits.ts';
import { isSafeName } from './conditions.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Data = Record<string, any>;

export const VARIANT_LETTERS = ['A', 'B', 'C', 'D'] as const;
export const MAX_VARIANTS = VARIANT_LETTERS.length;
/** The names a value cannot have: the game's own message placeholders. */
export const RESERVED_VALUES = ['obj', 'obj2', 'dir', 'digits'];

const VALUE_NAME = /^[a-z][a-z0-9_]*$/;
const WHOLE = /^\{([a-z][a-z0-9_]*)\}$/;
const INSIDE = /\{([a-z][a-z0-9_]*)\}/g;

const isObj = (v: unknown): v is Data => typeof v === 'object' && v !== null && !Array.isArray(v);
const own = (o: object, k: string) => Object.hasOwn(o, k);

/** Which layout a run uses. No seed (or 0) is always the first layout, "A": the classic one. */
export function variantIndex(seed: number | undefined, count: number): number {
  if (!seed || count <= 1 || !Number.isInteger(seed)) return 0;
  return Math.abs(seed) % count;
}

export const variantLetter = (index: number): string => VARIANT_LETTERS[index] ?? 'A';

/** How many layouts a chapter file describes (1 when it has no `variants:`). */
export function variantCount(d: Data): number {
  return isObj(d.variants) ? Math.max(1, Object.keys(d.variants).length) : 1;
}

// ── Checking the `variants:` section ─────────────────────────────────────

export interface VariantProblem { path: string; message: string }

/** Every `{name}` the chapter uses (outside the variants' own values). */
function usedNames(d: Data): Set<string> {
  const used = new Set<string>();
  const { variants, ...rest } = d;
  const scan = (v: unknown) => { for (const m of JSON.stringify(v).matchAll(INSIDE)) used.add(m[1]); };
  scan(rest);
  if (isObj(variants)) for (const v of Object.values(variants)) if (isObj(v) && own(v, 'solution')) scan(v.solution);
  return used;
}

export function variantProblems(d: Data): VariantProblem[] {
  const bad: VariantProblem[] = [];
  const err = (path: string, message: string) => bad.push({ path, message });
  const v = d.variants;
  if (!isObj(v)) { err('variants', 'must be a set of layouts named A, B, C ...'); return bad; }
  const names = Object.keys(v);
  if (names.length < 2 || names.length > MAX_VARIANTS) err('variants', `has ${names.length} layouts; a chapter has 2 to ${MAX_VARIANTS} (A, B, C, D)`);
  names.forEach((n, i) => {
    if (n !== VARIANT_LETTERS[i]) err(`variants.${n.slice(0, 40)}`, `layouts must be named ${VARIANT_LETTERS.slice(0, Math.max(2, names.length)).join(', ')} in that order (A is the classic layout)`);
  });

  const valueNames: string[][] = [];
  for (const [n, layout] of Object.entries(v)) {
    const p = `variants.${n.slice(0, 40)}`;
    if (!isObj(layout)) { err(p, 'must have values (and optionally flags and solution)'); valueNames.push([]); continue; }
    for (const k of Object.keys(layout)) if (!['values', 'flags', 'solution'].includes(k)) err(`${p}.${k}`, 'unknown key (use values, flags, solution)');
    const vals = layout.values;
    if (vals !== undefined && !isObj(vals)) err(`${p}.values`, 'must be a set of named values, like safe_code: "915"');
    const keys = isObj(vals) ? Object.keys(vals) : [];
    valueNames.push(keys);
    if (isObj(vals)) {
      if (keys.length > LIMITS.variantValues) err(`${p}.values`, `has ${keys.length} values; the limit is ${LIMITS.variantValues}`);
      for (const [k, val] of Object.entries(vals)) {
        const vp = `${p}.values.${k.slice(0, 40)}`;
        if (!VALUE_NAME.test(k) || k.length > LIMITS.id) err(vp, 'a value name uses lower case letters, digits and _ and starts with a letter');
        else if (RESERVED_VALUES.includes(k)) err(vp, `"${k}" is one of the game's own placeholders; pick another name`);
        const okItem = (x: unknown) => (typeof x === 'string' && x.length <= LIMITS.text) || (typeof x === 'number' && Number.isInteger(x));
        if (Array.isArray(val)) {
          if (val.length === 0 || val.length > LIMITS.list) err(vp, `a list value needs 1 to ${LIMITS.list} entries`);
          else if (!val.every(okItem)) err(vp, 'a list value can hold only text and whole numbers');
        } else if (!okItem(val)) err(vp, `must be text, a whole number or a list (and text is at most ${LIMITS.text} characters). Put codes in quotes, like "915"`);
      }
    }
    if (layout.flags !== undefined) {
      if (!Array.isArray(layout.flags)) err(`${p}.flags`, 'must be a list of flag names');
      else if (layout.flags.length > LIMITS.startFlags) err(`${p}.flags`, `has ${layout.flags.length} flags; the limit is ${LIMITS.startFlags}`);
      else layout.flags.forEach((f: unknown, i: number) => { if (typeof f !== 'string' || !isSafeName(f)) err(`${p}.flags[${i}]`, 'must be a flag name (letters, digits, _ and -)'); });
    }
    if (layout.solution !== undefined && !Array.isArray(layout.solution)) err(`${p}.solution`, 'must be a list of commands');
  }
  // Every layout must give every value, or some layout would show "{name}" to the player.
  const first = valueNames[0] ?? [];
  valueNames.forEach((keys, i) => {
    const n = names[i];
    for (const k of first) if (!keys.includes(k)) err(`variants.${n}.values`, `is missing "${k}" (every layout needs the same values as A)`);
    for (const k of keys) if (!first.includes(k)) err(`variants.${n}.values.${k.slice(0, 40)}`, 'is not in A: every layout needs the same values');
  });
  if (bad.length === 0) {
    const used = usedNames(d);
    for (const k of first) if (!used.has(k)) err(`variants.A.values.${k}`, `"${k}" is never used: write {${k}} where the text or a code should use it`);
  }
  return bad;
}

// ── Making one plain chapter per layout ───────────────────────────────────

function substitute(node: unknown, vals: Data, problems: VariantProblem[], path: string): unknown {
  if (typeof node === 'string') {
    const whole = WHOLE.exec(node);
    if (whole && own(vals, whole[1])) return structuredClone(vals[whole[1]]);
    return node.replace(INSIDE, (m, name: string) => {
      if (!own(vals, name)) return m; // not ours: left for the placeholder check
      const val = vals[name];
      if (Array.isArray(val)) { problems.push({ path, message: `{${name}} is a list, so it must be the whole text of its line, not part of a sentence` }); return m; }
      return String(val);
    });
  }
  if (Array.isArray(node)) {
    const out: unknown[] = [];
    node.forEach((el, i) => {
      const whole = typeof el === 'string' ? WHOLE.exec(el) : null;
      if (whole && own(vals, whole[1]) && Array.isArray(vals[whole[1]])) out.push(...(structuredClone(vals[whole[1]]) as unknown[]));
      else out.push(substitute(el, vals, problems, `${path}[${i}]`));
    });
    return out;
  }
  if (isObj(node)) {
    return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, substitute(v, vals, problems, path ? `${path}.${k}` : k)]));
  }
  return node;
}

/** The flags that any layout switches on (a rule may test them even where they start off). */
export function variantFlags(d: Data): string[] {
  if (!isObj(d.variants)) return [];
  const flags = new Set<string>();
  for (const v of Object.values(d.variants)) if (isObj(v) && Array.isArray(v.flags)) for (const f of v.flags) if (typeof f === 'string') flags.add(f);
  return [...flags];
}

/**
 * One plain chapter (no `variants:` left in it) for layout number `index`: the values filled in,
 * the layout's flags added to the starting flags, and its own `solution:` if it has one.
 * Only call this on data whose `variants:` passed variantProblems.
 */
export function resolveVariant(d: Data, index: number, problems: VariantProblem[] = []): Data {
  if (!isObj(d.variants)) return d;
  const { variants, ...rest } = d;
  const layout = (Object.values(variants)[index] ?? {}) as Data;
  const vals: Data = isObj(layout.values) ? layout.values : {};
  const out = substitute(rest, vals, problems, '') as Data;
  const flags: string[] = Array.isArray(layout.flags) ? layout.flags : [];
  if (flags.length && isObj(out.start)) out.start = { ...out.start, flags: [...(Array.isArray(out.start.flags) ? out.start.flags : []), ...flags] };
  if (Array.isArray(layout.solution)) out.solution = substitute(layout.solution, vals, problems, `variants.${variantLetter(index)}.solution`);
  return out;
}

/** Every layout of a chapter, as plain chapter data. [0] is layout A. */
export function allVariants(d: Data): Data[] {
  return Array.from({ length: variantCount(d) }, (_, i) => resolveVariant(d, i));
}

/**
 * For the released game: take out every layout's `solution:` and the values only those solutions used
 * (a list of commands to fetch an item, say), so the shipped files do not hold a walkthrough. Changes `d` in place.
 */
export function stripSolutions(d: Data): void {
  delete d.solution;
  // A glyph's steps and where they go are answers too. What the player finds (mark, letter, found) ships.
  if (isObj(d.glyph)) { delete d.glyph.steps; delete d.glyph.after; }
  if (!isObj(d.variants)) return;
  for (const layout of Object.values(d.variants)) if (isObj(layout)) delete layout.solution;
  const used = usedNames(d);
  for (const layout of Object.values(d.variants)) {
    if (!isObj(layout) || !isObj(layout.values)) continue;
    for (const k of Object.keys(layout.values)) if (!used.has(k)) delete layout.values[k];
  }
}
