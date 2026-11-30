// Checks on what players type: handles and passwords.

export const HANDLE_RE = /^[A-Z0-9_]{3,16}$/;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

/** Names nobody may take: the service's own, and the ones that sound official. */
const RESERVED = new Set([
  'ADMIN', 'ADMINISTRATOR', 'SYSOP', 'ROOT', 'SYSTEM', 'MODERATOR', 'MOD', 'SUPPORT', 'STAFF', 'GUEST',
  'LOCKNET', 'LOCKSYSTEMS', 'DOSCAPE', 'EVCV', 'EVCVSTUDIOS', 'NULL', 'UNDEFINED', 'ANONYMOUS',
]);

/** A short list of words that are never wanted in a name. Matched inside the name, with 0 1 3 4 5 7 read as O I E A S T. */
const BLOCKED = [
  'FUCK', 'SHIT', 'CUNT', 'NIGGER', 'NIGGA', 'FAGGOT', 'RETARD', 'WHORE', 'SLUT', 'BITCH', 'BASTARD',
  'RAPE', 'RAPIST', 'PAEDO', 'PEDO', 'NAZI', 'HITLER', 'KKK', 'PORN', 'DICKHEAD', 'TWAT', 'WANKER',
];
const LEET: Record<string, string> = { '0': 'O', '1': 'I', '3': 'E', '4': 'A', '5': 'S', '7': 'T' };

export function isBlockedHandle(handle: string): boolean {
  if (RESERVED.has(handle)) return true;
  const plain = handle.replace(/_/g, '').replace(/[013457]/g, (d) => LEET[d]);
  return BLOCKED.some((w) => plain.includes(w));
}

/** The handle as stored (upper case), or null if it is not 3 to 16 of A-Z, 0-9 and _. */
export function normaliseHandle(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const h = raw.trim().toUpperCase();
  return HANDLE_RE.test(h) ? h : null;
}

export const validPassword = (p: unknown): p is string =>
  typeof p === 'string' && p.length >= PASSWORD_MIN && p.length <= PASSWORD_MAX;
