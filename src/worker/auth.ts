import { decodeProtectedHeader, importX509, jwtVerify } from 'jose';
import type { Context } from 'hono';
import { HttpError, isLocalSandbox, type Env } from './env';

export interface User {
  uid: string;
  email?: string;
  anonymous: boolean;
  admin: boolean;
}
export type AppContext = { Bindings: Env };

const CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let certs: { keys: Record<string, string>; expires: number } | null = null;

async function getCerts(force = false): Promise<Record<string, string>> {
  if (!force && certs && certs.expires > Date.now()) return certs.keys;
  const res = await fetch(CERTS_URL);
  if (!res.ok) throw new HttpError(503, 'auth_unavailable', 'Sign-in checks are unavailable right now. Try again shortly.');
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('Cache-Control') ?? '')?.[1] ?? 3600);
  certs = { keys: await res.json<Record<string, string>>(), expires: Date.now() + maxAge * 1000 };
  return certs.keys;
}

export function isAdminEmail(env: Pick<Env, 'ADMIN_EMAILS'>, email: string | undefined, verified: boolean): boolean {
  if (!email || !verified) return false;
  const allowed = (env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(email.toLowerCase());
}

export async function verifyToken(env: Env, token: string, requestUrl: string): Promise<User> {
  // Sandbox identities are refused anywhere except a Worker running on this computer.
  if (token.startsWith('mock:')) {
    const uid = token.slice(5);
    if (!isLocalSandbox(env, requestUrl) || !/^[A-Za-z0-9_-]{4,64}$/.test(uid)) throw new HttpError(401, 'invalid_token', 'Sign in again.');
    const admin = uid === 'sandbox-admin';
    return { uid, email: admin ? (env.ADMIN_EMAILS ?? 'admin@example.com').split(',')[0]!.trim() : undefined, anonymous: !admin, admin };
  }
  try {
    const { alg, kid } = decodeProtectedHeader(token);
    if (alg !== 'RS256' || !kid) throw new Error('header');
    const pem = (await getCerts())[kid] ?? (await getCerts(true))[kid];
    if (!pem) throw new Error('unknown key');
    const { payload } = await jwtVerify(token, await importX509(pem, 'RS256'), {
      algorithms: ['RS256'],
      audience: env.FIREBASE_PROJECT_ID,
      issuer: `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}`,
      requiredClaims: ['exp', 'iat', 'auth_time', 'sub'],
    });
    const authTime = Number(payload.auth_time);
    if (!payload.sub || !Number.isFinite(authTime) || authTime > Date.now() / 1000 + 60) throw new Error('claims');
    const email = typeof payload.email === 'string' ? payload.email : undefined;
    const provider = (payload.firebase as { sign_in_provider?: string } | undefined)?.sign_in_provider;
    return {
      uid: payload.sub,
      email,
      anonymous: provider === 'anonymous',
      admin: payload.admin === true || isAdminEmail(env, email, payload.email_verified === true),
    };
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(401, 'invalid_token', 'Your session has expired. Sign in again.');
  }
}

export async function optionalUser(c: Context<AppContext>): Promise<User | null> {
  const header = c.req.header('Authorization');
  if (!header?.startsWith('Bearer ')) return null;
  return verifyToken(c.env, header.slice(7), c.req.url);
}
export async function requireUser(c: Context<AppContext>): Promise<User> {
  const user = await optionalUser(c);
  if (!user) throw new HttpError(401, 'sign_in_required', 'Sign in to do that.');
  return user;
}
export async function requireAdmin(c: Context<AppContext>): Promise<User> {
  const user = await requireUser(c);
  if (!user.admin) throw new HttpError(403, 'admin_only', 'This account does not have studio access.');
  return user;
}
