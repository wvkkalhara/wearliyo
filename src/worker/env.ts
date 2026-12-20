export interface Env {
  ASSETS: Fetcher;
  MEDIA_BUCKET: R2Bucket;
  APP_KV: KVNamespace;
  IMAGES?: ImagesBinding;
  AI?: Ai;

  MOCK_MODE: string;
  PAYPAL_ENV: string;
  FIREBASE_PROJECT_ID: string;
  FIREBASE_DATABASE_URL: string;
  VISION_MODEL: string;
  GEMINI_MODEL: string;
  GEMINI_STYLIST_MODEL: string;
  POD_PROVIDER: string;
  PAYMENT_PROVIDER: string;
  EMAIL_FROM: string;
  VTON_ENABLED: string;
  PUBLIC_ORIGIN?: string;

  ADMIN_EMAILS?: string;
  ASSET_HMAC_SECRET?: string;
  GEMINI_API_KEY?: string;
  PRINTFUL_API_KEY?: string;
  PRINTFUL_STORE_ID?: string;
  PRINTFUL_WEBHOOK_SECRET?: string;
  PRINTIFY_API_KEY?: string;
  PRINTIFY_SHOP_ID?: string;
  PRINTIFY_WEBHOOK_SECRET?: string;
  PAYPAL_CLIENT_ID?: string;
  PAYPAL_CLIENT_SECRET?: string;
  PAYPAL_WEBHOOK_ID?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  RESEND_API_KEY?: string;
  VTON_ENDPOINT?: string;
  VTON_API_KEY?: string;
  FIREBASE_SERVICE_ACCOUNT_EMAIL?: string;
  FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY?: string;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

/** Anything other than the exact string "false" keeps the sandbox on, so a typo can't start live orders. */
export const isMock = (env: Env): boolean => env.MOCK_MODE !== 'false';

type SecretKey = {
  [K in keyof Env]-?: Env[K] extends string | undefined ? K : never;
}[keyof Env];

/** Reads required secrets or fails loudly with the names (never the values) of what is missing. */
export function need<K extends SecretKey>(env: Env, ...keys: K[]): Record<K, string> {
  const missing = keys.filter((k) => !env[k]);
  if (missing.length) {
    throw new HttpError(503, 'missing_secret', `The server is missing configuration: ${missing.join(', ')}. Set it with "npx wrangler secret put".`, { missing });
  }
  return Object.fromEntries(keys.map((k) => [k, env[k] as string])) as Record<K, string>;
}

/** Sandbox sign-in only works when the Worker itself is being served from this computer. */
export function isLocalSandbox(env: Env, url: string): boolean {
  const host = new URL(url).hostname;
  return isMock(env) && (host === 'localhost' || host === '127.0.0.1');
}
