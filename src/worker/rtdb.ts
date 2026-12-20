import { sampleProducts } from '../shared/sampleCatalog';
import { pemToDer, sha256Hex, toBase64 } from './crypto';
import { HttpError, isMock, need, type Env } from './env';

/**
 * Document store over Firebase Realtime Database.
 * Every path points at one document (or one field group), for example "orders/LY123".
 */
export interface Query {
  orderBy: string;
  equalTo?: string | number;
  endAt?: number;
  limitToFirst?: number;
  limitToLast?: number;
}
export interface Store {
  get<T>(path: string): Promise<T | null>;
  set(path: string, value: unknown): Promise<void>;
  remove(path: string): Promise<void>;
  /** All documents directly under a collection. */
  list<T>(path: string): Promise<Record<string, T>>;
  /** Only the keys under a collection, without loading the documents. */
  keys(path: string): Promise<string[]>;
  query<T>(path: string, q: Query): Promise<Record<string, T>>;
  getWithEtag<T>(path: string): Promise<{ value: T | null; etag: string }>;
  /** Writes only if nobody changed the document since the etag was read. */
  compareAndSet(path: string, value: unknown, etag: string): Promise<boolean>;
}

const SAFE_PATH = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_@:.-]+)*$/;
const check = (path: string) => {
  if (!SAFE_PATH.test(path) || path.includes('..')) throw new HttpError(400, 'bad_path', 'Invalid id.');
  return path;
};

let cachedToken: { value: string; expires: number; email: string } | null = null;

async function accessToken(env: Env): Promise<string> {
  const s = need(env, 'FIREBASE_SERVICE_ACCOUNT_EMAIL', 'FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY');
  const email = s.FIREBASE_SERVICE_ACCOUNT_EMAIL;
  if (cachedToken && cachedToken.email === email && cachedToken.expires > Date.now() + 60_000) return cachedToken.value;

  const b64url = (v: string | Uint8Array) =>
    toBase64(typeof v === 'string' ? new TextEncoder().encode(v) : v)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  const iat = Math.floor(Date.now() / 1000);
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(
    JSON.stringify({
      iss: email,
      scope: 'https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.database',
      aud: 'https://oauth2.googleapis.com/token',
      iat,
      exp: iat + 3600,
    }),
  )}`;
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(s.FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(sig)}` }),
  });
  if (!res.ok) throw new HttpError(502, 'database_auth_failed', 'Could not sign in to the database. Check the service account secrets.');
  const json = await res.json<{ access_token: string; expires_in: number }>();
  cachedToken = { value: json.access_token, expires: Date.now() + json.expires_in * 1000, email };
  return json.access_token;
}

class FirebaseStore implements Store {
  constructor(private env: Env) {}

  private async call(path: string, init: RequestInit = {}, params: Record<string, string> = {}): Promise<Response> {
    const url = new URL(`${this.env.FIREBASE_DATABASE_URL.replace(/\/$/, '')}/${check(path)}.json`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    url.searchParams.set('access_token', await accessToken(this.env));
    const res = await fetch(url, init);
    if (!res.ok && res.status !== 412) {
      await res.body?.cancel();
      throw new HttpError(502, 'database_error', `The database refused a request (${res.status}).`);
    }
    return res;
  }
  async get<T>(path: string) {
    return (await this.call(path)).json<T | null>();
  }
  async set(path: string, value: unknown) {
    const res = await this.call(path, { method: 'PUT', body: JSON.stringify(value) }, { print: 'silent' });
    await res.body?.cancel();
  }
  async remove(path: string) {
    const res = await this.call(path, { method: 'DELETE' });
    await res.body?.cancel();
  }
  async list<T>(path: string) {
    return (await this.get<Record<string, T>>(path)) ?? {};
  }
  async keys(path: string) {
    const res = await this.call(path, {}, { shallow: 'true' });
    return Object.keys((await res.json<Record<string, true> | null>()) ?? {});
  }
  async query<T>(path: string, q: Query) {
    const params: Record<string, string> = { orderBy: JSON.stringify(q.orderBy) };
    if (q.equalTo !== undefined) params.equalTo = JSON.stringify(q.equalTo);
    if (q.endAt !== undefined) params.endAt = JSON.stringify(q.endAt);
    if (q.limitToFirst) params.limitToFirst = String(q.limitToFirst);
    if (q.limitToLast) params.limitToLast = String(q.limitToLast);
    const res = await this.call(path, {}, params);
    return (await res.json<Record<string, T> | null>()) ?? {};
  }
  async getWithEtag<T>(path: string) {
    const res = await this.call(path, { headers: { 'X-Firebase-ETag': 'true' } });
    return { value: await res.json<T | null>(), etag: res.headers.get('ETag') ?? '' };
  }
  async compareAndSet(path: string, value: unknown, etag: string) {
    const res = await this.call(path, { method: 'PUT', body: JSON.stringify(value), headers: { 'if-match': etag } });
    await res.body?.cancel();
    return res.status !== 412;
  }
}

let built: Map<string, unknown> | null = null;
/** The built-in shop. Read from code, so a new site is complete from its first visit. */
const builtIn = () => (built ??= new Map(sampleProducts().flatMap((p): [string, unknown][] => [[`products/${p.id}`, p], [`productSlugs/${p.slug}`, p.id]])));

/**
 * Sandbox store in KV. The etag is a hash of the stored text, so it behaves like the real one
 * for a single developer. KV has no true compare-and-swap, which is why live mode never uses it.
 */
class KvStore implements Store {
  constructor(private kv: KVNamespace) {}
  private key = (p: string) => `rtdb:${check(p)}`;

  /** A saved document wins over a built-in one. A removed built-in piece is saved as null, so it stays gone. */
  private async read(path: string): Promise<unknown> {
    const text = await this.kv.get(this.key(path));
    return text === null ? (builtIn().get(path) ?? null) : JSON.parse(text);
  }
  async get<T>(path: string) {
    return (await this.read(path)) as T | null;
  }
  async set(path: string, value: unknown) {
    await this.kv.put(this.key(path), JSON.stringify(value));
  }
  async remove(path: string) {
    for (const k of await this.keys(path)) await this.kv.delete(`${this.key(path)}/${k}`);
    if (builtIn().has(path)) await this.kv.put(this.key(path), 'null');
    else await this.kv.delete(this.key(path));
  }
  async keys(path: string) {
    const prefix = `${this.key(path)}/`;
    const out = new Set([...builtIn().keys()].filter((k) => k.startsWith(`${path}/`)).map((k) => k.slice(path.length + 1)));
    let cursor: string | undefined;
    do {
      const page: KVNamespaceListResult<unknown> = await this.kv.list({ prefix, cursor });
      for (const k of page.keys) out.add(k.name.slice(prefix.length));
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    return [...out];
  }
  async list<T>(path: string) {
    const keys = await this.keys(path);
    const values = await Promise.all(keys.map((k) => this.get<T>(`${path}/${k}`)));
    return Object.fromEntries(keys.map((k, i) => [k, values[i]]).filter(([, v]) => v !== null)) as Record<string, T>;
  }
  async query<T>(path: string, q: Query) {
    const field = (v: T) => (v as Record<string, unknown>)[q.orderBy] as string | number | undefined;
    const rows = Object.entries(await this.list<T>(path))
      .filter(([, v]) => (q.equalTo === undefined || field(v) === q.equalTo) && (q.endAt === undefined || Number(field(v)) <= q.endAt))
      .sort(([, a], [, b]) => ((field(a) ?? 0) < (field(b) ?? 0) ? -1 : 1));
    return Object.fromEntries(q.limitToFirst ? rows.slice(0, q.limitToFirst) : q.limitToLast ? rows.slice(-q.limitToLast) : rows);
  }
  async getWithEtag<T>(path: string) {
    const value = await this.read(path);
    return { value: value as T | null, etag: await sha256Hex(JSON.stringify(value)) };
  }
  async compareAndSet(path: string, value: unknown, etag: string) {
    if ((await sha256Hex(JSON.stringify(await this.read(path)))) !== etag) return false;
    await this.set(path, value);
    return true;
  }
}

export function getStore(env: Env): Store {
  const configured = env.FIREBASE_SERVICE_ACCOUNT_EMAIL && env.FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY;
  return isMock(env) && !configured ? new KvStore(env.APP_KV) : new FirebaseStore(env);
}

/** Read, change, write, and retry if someone else got there first. Return undefined from `fn` to leave it alone. */
export async function transact<T>(store: Store, path: string, fn: (current: T | null) => T | undefined): Promise<{ committed: boolean; value: T | null }> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const { value, etag } = await store.getWithEtag<T>(path);
    const next = fn(value);
    if (next === undefined) return { committed: false, value };
    if (await store.compareAndSet(path, next, etag)) return { committed: true, value: next };
    await new Promise((r) => setTimeout(r, 20 * 2 ** attempt));
  }
  throw new HttpError(409, 'conflict', 'Someone else changed this at the same moment. Try again.');
}
