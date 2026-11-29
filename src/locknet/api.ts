// A typed client for the LOCKNET service (server/ in this repository).
//
// LOCKNET is optional. The base address comes from VITE_LOCKNET_URL at build time; if it is not
// set, `locknetEnabled` is false, no menu item mentions LOCKNET, and the game works offline
// exactly as it always did. Nothing here runs unless the player opens a LOCKNET page.

/** The service's address with no trailing slash ("" when LOCKNET is not configured). */
export const LOCKNET_URL: string = ((import.meta.env.VITE_LOCKNET_URL as string | undefined) ?? '').trim().replace(/\/+$/, '');
export const locknetEnabled = LOCKNET_URL !== '';

// ── Shapes the service sends and takes ───────────────────────────────────

export interface Login { accountId: string; handle: string; token: string; expiresAt: number }

/** The cloud save: what the game keeps, with the revision it is at. The profile never carries owned, member or paid tokens. */
export interface CloudSave {
  revision: number;
  profile: Record<string, unknown>;
  run: Record<string, unknown> | null;
  daily: Record<string, unknown> | null;
  updatedAt: number;
}

export interface SaveUpload {
  /** The revision this device last saw (0 if it never saved). */
  revision: number;
  profile: unknown;
  run?: unknown;
  daily?: unknown;
}

export interface Entitlements {
  owned: string[];
  member: { plan: 'monthly' | 'yearly'; until: number } | null;
  /** Total hint tokens bought with this account (the service does not see them being spent). */
  tokens: number;
  /** Products this account bought and had refunded (and does not own through another purchase). */
  revoked: string[];
}

export interface Challenge { week: string; chapter: number; seed: number; startsAt: number; endsAt: number }

export interface ScoreUpload { week: string; timeMs: number; moves: number; hints: number; transcript: string[] }
export interface ScoreResult { week: string; improved: boolean; rank: number; best: { moves: number; hints: number; timeMs: number } }

export interface LeaderboardEntry { rank: number; handle: string; moves: number; hints: number; timeMs: number }
export interface Leaderboard { week: string; chapter: number; entries: LeaderboardEntry[] }

// ── Errors ───────────────────────────────────────────────────────────────

/** Something went wrong talking to LOCKNET. `status` is 0 when no answer came at all. */
export class LocknetError extends Error {
  constructor(public status: number, public code: string, public body?: Record<string, unknown>) {
    super(code);
    this.name = 'LocknetError';
  }
}

/** The cloud save has moved on since this device last saw it: the server's copy comes with it. */
export class ConflictError extends LocknetError {
  constructor(public save: CloudSave | null) {
    super(409, 'conflict');
    this.name = 'ConflictError';
  }
}

/** A line the menu can show for an error, in the game's voice. */
export function explain(e: unknown): string {
  if (!(e instanceof LocknetError)) return 'SOMETHING WENT WRONG.';
  const wait = typeof e.body?.retryAfter === 'number' ? Math.max(1, Math.ceil(e.body.retryAfter / 60)) : 0;
  switch (e.code) {
    case 'offline': case 'timeout': return "CAN'T REACH LOCKNET. CHECK YOUR CONNECTION.";
    case 'handle_taken': return 'THAT HANDLE IS TAKEN.';
    case 'bad_handle': return 'A HANDLE IS 3 TO 16 LETTERS, NUMBERS OR _.';
    case 'handle_not_allowed': return 'THAT HANDLE IS NOT ALLOWED.';
    case 'bad_password': return 'A PASSWORD IS 8 TO 128 CHARACTERS.';
    case 'bad_credentials': return 'WRONG HANDLE OR PASSWORD.';
    case 'rate_limited': return `TOO MANY TRIES. WAIT ${wait || 1} MINUTE${wait > 1 ? 'S' : ''}.`;
    case 'unauthorized': return 'YOU ARE NOT LOGGED IN (OR YOUR LOGIN HAS EXPIRED).';
    case 'too_large': return 'THE SAVE IS TOO BIG FOR LOCKNET (64 KB).';
    case 'wrong_week': return 'THAT WEEK IS OVER. A NEW CHALLENGE IS UP.';
    case 'not_a_win': case 'transcript_mismatch': case 'bad_transcript': return 'LOCKNET COULD NOT CHECK THAT RUN.';
    case 'implausible_time': return 'LOCKNET DID NOT BELIEVE THAT TIME.';
    default: return e.status >= 500 ? 'LOCKNET IS HAVING TROUBLE. TRY LATER.' : `LOCKNET SAID NO (${e.code.toUpperCase()}).`;
  }
}

// ── The client ───────────────────────────────────────────────────────────

export interface ClientOptions {
  base: string;
  /** The login token, if any. Read on every call, so logging in and out needs no new client. */
  token?: () => string | null;
  /** For tests. */
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export interface LocknetClient {
  signUp(handle: string, password: string): Promise<Login>;
  logIn(handle: string, password: string): Promise<Login>;
  logOut(): Promise<void>;
  deleteAccount(): Promise<void>;
  whoAmI(): Promise<{ accountId: string; handle: string }>;
  getSave(): Promise<CloudSave | null>;
  /** Throws ConflictError (with the server's copy) if another device saved since. */
  putSave(upload: SaveUpload): Promise<{ revision: number; updatedAt: number }>;
  getEntitlements(): Promise<Entitlements>;
  getChallenge(): Promise<Challenge>;
  postScore(score: ScoreUpload): Promise<ScoreResult>;
  getLeaderboard(week?: string): Promise<Leaderboard>;
}

/**
 * Passwords are typed on the game's own keyboards, which only make capital letters, so the game
 * sends every password in capitals: a password is the same on every device, as in the old BBS days.
 */
export const wirePassword = (password: string): string => password.toUpperCase();

export function createClient(opts: ClientOptions): LocknetClient {
  const base = opts.base.replace(/\/+$/, '');
  const doFetch = opts.fetch ?? ((input, init) => fetch(input, init));
  const timeoutMs = opts.timeoutMs ?? 12_000;

  async function call<T>(method: string, path: string, body?: unknown, auth = true): Promise<T> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const token = auth ? opts.token?.() : null;
    if (token) headers.Authorization = `Bearer ${token}`;
    // One time limit for the whole exchange, the body included: a server that answers its headers and then stalls must not hang the menu.
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    let res: Response;
    let data: Record<string, unknown> | null = null;
    try {
      res = await doFetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl.signal });
      try { data = (await res.json()) as Record<string, unknown>; } catch (e) { if ((e as Error)?.name === 'AbortError') throw e; /* no body */ }
    } catch (e) {
      throw new LocknetError(0, (e as Error)?.name === 'AbortError' ? 'timeout' : 'offline');
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 409 && data?.error === 'conflict') throw new ConflictError((data.save as CloudSave | null) ?? null);
    if (!res.ok || !data || data.ok !== true) {
      throw new LocknetError(res.status, typeof data?.error === 'string' ? data.error : 'bad_response', data ?? undefined);
    }
    return data as T;
  }

  return {
    signUp: (handle, password) => call<Login>('POST', '/v1/accounts', { handle, password: wirePassword(password) }, false),
    logIn: (handle, password) => call<Login>('POST', '/v1/sessions', { handle, password: wirePassword(password) }, false),
    logOut: async () => { await call('DELETE', '/v1/sessions'); },
    deleteAccount: async () => { await call('DELETE', '/v1/accounts/me'); },
    whoAmI: () => call('GET', '/v1/accounts/me'),
    getSave: async () => (await call<{ save: CloudSave | null }>('GET', '/v1/save')).save,
    putSave: (upload) => call('PUT', '/v1/save', upload),
    getEntitlements: () => call<Entitlements>('GET', '/v1/entitlements'),
    getChallenge: () => call<Challenge>('GET', '/v1/challenge/current', undefined, false),
    postScore: (score) => call<ScoreResult>('POST', '/v1/challenge/score', score),
    getLeaderboard: (week) => call<Leaderboard>('GET', `/v1/challenge/leaderboard${week ? `?week=${encodeURIComponent(week)}` : ''}`, undefined, false),
  };
}
