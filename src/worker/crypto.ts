import { HttpError, isMock, type Env } from './env';

const enc = new TextEncoder();

export const toHex = (buf: ArrayBuffer | Uint8Array): string =>
  [...(buf instanceof Uint8Array ? buf : new Uint8Array(buf))].map((b) => b.toString(16).padStart(2, '0')).join('');

export function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  if (!/^(?:[0-9a-fA-F]{2})+$/.test(hex)) throw new Error('Value is not valid hex');
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
export function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64.replace(/\s+/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Constant time for equal lengths. Length itself is public for every signature we compare. */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

export async function sha256Hex(data: string | Uint8Array<ArrayBuffer>): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? enc.encode(data) : data));
}
export async function hmacSha256(key: string | Uint8Array<ArrayBuffer>, data: string | Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', typeof key === 'string' ? enc.encode(key) : key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, typeof data === 'string' ? enc.encode(data) : data));
}

const SANDBOX_SECRET = 'sandbox-asset-secret';
/** Signs private links. A sandbox makes its own random value once and keeps it in KV, so the product importer and the site always agree. */
export async function assetSecret(env: Env): Promise<string> {
  if (isMock(env)) {
    const saved = await env.APP_KV.get(SANDBOX_SECRET);
    if (saved) return saved;
    const made = toHex(crypto.getRandomValues(new Uint8Array(32)));
    await env.APP_KV.put(SANDBOX_SECRET, made);
    return made;
  }
  if (env.ASSET_HMAC_SECRET) return env.ASSET_HMAC_SECRET;
  throw new HttpError(503, 'missing_secret', 'The server is missing configuration: ASSET_HMAC_SECRET.', { missing: ['ASSET_HMAC_SECRET'] });
}
/** Values a design link may be signed with. The importer runs in sandbox mode even after the site has gone live. */
export async function designSecrets(env: Env): Promise<string[]> {
  return [env.ASSET_HMAC_SECRET, await env.APP_KV.get(SANDBOX_SECRET)].filter((v): v is string => Boolean(v));
}

/** Short-lived link that lets the print partner fetch one private design file. */
export async function signDesignUrl(secret: string, origin: string, designId: string, ttlSeconds = 900, now = Date.now()): Promise<string> {
  const exp = Math.floor(now / 1000) + ttlSeconds;
  const sig = toHex(await hmacSha256(secret, `design:${designId}:${exp}`));
  return `${origin}/api/internal/design-asset/${designId}?exp=${exp}&sig=${sig}`;
}
export async function verifyDesignSig(secret: string, designId: string, exp: string, sig: string, now = Date.now()): Promise<boolean> {
  if (!/^\d{1,12}$/.test(exp) || !/^[0-9a-f]{64}$/.test(sig)) return false;
  if (Number(exp) * 1000 < now) return false;
  return timingSafeEqual(await hmacSha256(secret, `design:${designId}:${exp}`), fromHex(sig));
}

/** Printful returns its webhook secret as hex. The HMAC key is the decoded bytes, not the hex text. */
export async function verifyPrintfulSignature(rawBody: Uint8Array<ArrayBuffer>, signature: string | null, secretHex: string): Promise<boolean> {
  if (!signature || !/^[0-9a-fA-F]{64}$/.test(signature)) return false;
  return timingSafeEqual(await hmacSha256(fromHex(secretHex), rawBody), fromHex(signature));
}
/** Printify signs with the secret as plain text and prefixes the digest with "sha256=". */
export async function verifyPrintifySignature(rawBody: Uint8Array<ArrayBuffer>, signature: string | null, secret: string): Promise<boolean> {
  const hex = signature?.startsWith('sha256=') ? signature.slice(7) : '';
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) return false;
  return timingSafeEqual(await hmacSha256(secret, rawBody), fromHex(hex));
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
/** Unsigned CRC-32, as PayPal uses in its webhook signature string. */
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export function paypalSignedMessage(transmissionId: string, transmissionTime: string, webhookId: string, rawBody: Uint8Array): string {
  return `${transmissionId}|${transmissionTime}|${webhookId}|${crc32(rawBody)}`;
}
export function isPaypalCertUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.port && (u.hostname === 'paypal.com' || u.hostname.endsWith('.paypal.com'));
  } catch {
    return false;
  }
}

export function pemToDer(pem: string): Uint8Array<ArrayBuffer> {
  return fromBase64(pem.replace(/-----[^-]+-----/g, '').replace(/\\n/g, ''));
}

export function randomId(prefix = ''): string {
  return prefix + toHex(crypto.getRandomValues(new Uint8Array(8)));
}
