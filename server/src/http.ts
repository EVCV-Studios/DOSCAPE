// Small HTTP helpers: JSON replies, errors with a code, a body reader with a size limit, CORS.

import type { Env } from './env';

/** A failure the caller should see: an HTTP status and a short machine-readable code. */
export class HttpError extends Error {
  constructor(public status: number, public code: string, public extra: Record<string, unknown> = {}) {
    super(code);
  }
}

export const SECURITY_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS, ...headers },
  });
}

export const ok = (body: Record<string, unknown> = {}, status = 200, headers: Record<string, string> = {}) =>
  json({ ok: true, ...body }, status, headers);

export const fail = (status: number, error: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
  json({ ok: false, error, ...extra }, status, headers);

export const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Read at most `limit` bytes of the body. Rejects with 413 as soon as it is clear the body is bigger. */
export async function readBytes(req: Request, limit: number): Promise<Uint8Array> {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > limit) throw new HttpError(413, 'too_large');
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => {});
      throw new HttpError(413, 'too_large');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out;
}

export async function readText(req: Request, limit: number): Promise<string> {
  return new TextDecoder().decode(await readBytes(req, limit));
}

/** The body as a JSON object. */
export async function readJson(req: Request, limit = 16 * 1024): Promise<Record<string, unknown>> {
  const text = await readText(req, limit);
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new HttpError(400, 'bad_json'); }
  if (!isPlainObject(data)) throw new HttpError(400, 'bad_json');
  return data;
}

// ── CORS ──────────────────────────────────────────────────────────────────

export const allowedOrigins = (env: Env): string[] =>
  (env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);

/** CORS headers for this request: only for the game's own origins. Other origins get none, so the browser blocks them. */
export function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin');
  if (!origin || !allowedOrigins(env).includes(origin)) return { Vary: 'Origin' };
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
