// The LOCKNET login: the session token and which cloud-save revision this device last saw.
// Kept through src/storage.ts, so on a phone it lives in the app's Preferences (UserDefaults /
// SharedPreferences) and not in the web view's easily cleared storage. Nothing here talks to the network.

import { getItem, removeItem, setItem } from '../storage';

/** Never rename: a player would be logged out. */
export const SESSION_KEY = 'doscape.locknet.session.v1';

export interface LocknetSession {
  token: string;
  handle: string;
  accountId: string;
  /** When the login ends (ms). The service keeps it 90 days. */
  expiresAt: number;
  /** The cloud-save revision this device last uploaded or downloaded (0: none). */
  rev: number;
}

let current: LocknetSession | null = null;

export const session = (): LocknetSession | null => current;
export const loggedIn = (now = Date.now()): boolean => !!current && current.expiresAt > now;
/** For the Authorization header of other calls to the service (the shop's, for example). */
export const sessionToken = (): string | null => (loggedIn() ? current!.token : null);

const valid = (s: unknown): s is LocknetSession => {
  const x = s as Partial<LocknetSession> | null;
  return !!x && typeof x.token === 'string' && typeof x.handle === 'string' && typeof x.accountId === 'string'
    && typeof x.expiresAt === 'number' && typeof x.rev === 'number';
};

export async function loadSession(): Promise<void> {
  try {
    const s = JSON.parse((await getItem(SESSION_KEY)) ?? 'null');
    current = valid(s) ? s : null;
  } catch { current = null; }
}

export function setSession(s: LocknetSession | null): void {
  current = s;
  if (s) setItem(SESSION_KEY, JSON.stringify(s)); else removeItem(SESSION_KEY);
}

/** Forget the login on this device (it is not logged out on the service). */
export const clearSession = (): void => setSession(null);

export function setRevision(rev: number): void {
  if (current) setSession({ ...current, rev });
}
