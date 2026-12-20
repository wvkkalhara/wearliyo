import type { Context } from 'hono';
import type { z } from 'zod';
import type { AppContext } from './auth';
import { HttpError, type Env } from './env';

/** Reads a body while enforcing a hard byte limit, so an oversized upload never fills Worker memory. */
export async function readLimited(req: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  const tooBig = () => new HttpError(413, 'too_large', `That is larger than the ${Math.round(maxBytes / 1024)} KB limit.`);
  if (Number(req.headers.get('Content-Length') ?? 0) > maxBytes) throw tooBig();
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw tooBig();
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

export async function readJson<S extends z.ZodType>(c: Context<AppContext>, schema: S, maxBytes = 64 * 1024): Promise<z.output<S>> {
  let data: unknown;
  try {
    data = JSON.parse(new TextDecoder().decode(await readLimited(c.req.raw, maxBytes)));
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, 'bad_json', 'The request was not valid JSON.');
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new HttpError(
      422,
      'invalid_input',
      'Some details need fixing.',
      parsed.error.issues.slice(0, 10).map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return parsed.data;
}

/** Parses multipart form data after checking the size of the raw body. */
export async function readForm(c: Context<AppContext>, maxBytes: number): Promise<FormData> {
  const bytes = await readLimited(c.req.raw, maxBytes);
  try {
    return await new Response(bytes, { headers: { 'Content-Type': c.req.header('Content-Type') ?? '' } }).formData();
  } catch {
    throw new HttpError(400, 'bad_form', 'The upload could not be read. Try again.');
  }
}

export type ImageType = 'image/webp' | 'image/png' | 'image/jpeg';
/** Trusts the bytes, not the file name or declared type. SVG never matches. */
export function sniffImage(b: Uint8Array): ImageType | null {
  const is = (at: number, ...sig: number[]) => sig.every((v, i) => b[at + i] === v);
  if (is(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (is(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (is(0, 0x52, 0x49, 0x46, 0x46) && is(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  return null;
}
/** Width, height and alpha from the PNG header. */
export function pngInfo(b: Uint8Array): { width: number; height: number; alpha: boolean } | null {
  if (b.length < 33 || sniffImage(b) !== 'image/png') return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return { width: v.getUint32(16), height: v.getUint32(20), alpha: b[25] === 4 || b[25] === 6 };
}

/**
 * Approximate per-window limiter in KV. KV is eventually consistent, so treat it as abuse
 * protection. Hard daily AI limits use atomic counters in the database instead.
 */
export async function rateLimit(c: Context<AppContext>, bucket: string, limit: number, windowSec = 60, id?: string): Promise<void> {
  const who = id ?? c.req.header('CF-Connecting-IP') ?? 'local';
  const slot = Math.floor(Date.now() / 1000 / windowSec);
  const key = `rl:${bucket}:${who}:${slot}`;
  const used = Number((await c.env.APP_KV.get(key)) ?? 0);
  const reset = (slot + 1) * windowSec;
  c.header('X-RateLimit-Limit', String(limit));
  c.header('X-RateLimit-Remaining', String(Math.max(0, limit - used - 1)));
  c.header('X-RateLimit-Reset', String(reset));
  if (used >= limit) {
    c.header('Retry-After', String(Math.max(1, reset - Math.floor(Date.now() / 1000))));
    throw new HttpError(429, 'slow_down', 'Too many requests. Wait a minute and try again.');
  }
  await c.env.APP_KV.put(key, String(used + 1), { expirationTtl: Math.max(60, windowSec * 2) }).catch(() => undefined);
}

export async function cachedJson<T>(env: Env, key: string, ttlSec: number, load: () => Promise<T>): Promise<T> {
  const hit = await env.APP_KV.get<T>(`cache:${key}`, 'json');
  if (hit !== null) return hit;
  const fresh = await load();
  await env.APP_KV.put(`cache:${key}`, JSON.stringify(fresh), { expirationTtl: Math.max(60, ttlSec) });
  return fresh;
}

/** Raise this when product fields change, so a deploy never serves the old shape from cache. */
const CATALOG_SHAPE = 2;
export const catalogVersion = async (env: Env): Promise<string> => `${CATALOG_SHAPE}.${(await env.APP_KV.get('catalog-version')) ?? '1'}`;
export const bumpCatalog = (env: Env): Promise<void> => env.APP_KV.put('catalog-version', String(Date.now()));

/** Edge cache for public catalogue responses. Publishing a product changes the version, which retires every old entry. */
export async function edgeCached(c: Context<AppContext>, key: string, ttlSec: number, make: () => Promise<Response>): Promise<Response> {
  const cache = caches.default;
  const url = new URL(c.req.url);
  const cacheKey = new Request(`${url.origin}/__edge/${await catalogVersion(c.env)}/${encodeURIComponent(key)}`);
  const hit = await cache.match(cacheKey);
  if (hit) {
    const res = new Response(hit.body, hit);
    res.headers.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=600');
    res.headers.set('X-Edge-Cache', 'HIT');
    return res;
  }
  const res = await make();
  if (res.status !== 200) return res;
  const stored = new Response(res.clone().body, res);
  stored.headers.set('Cache-Control', `public, max-age=${ttlSec}`);
  c.executionCtx.waitUntil(cache.put(cacheKey, stored));
  const out = new Response(res.body, res);
  out.headers.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=600');
  return out;
}
