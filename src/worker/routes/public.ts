import { Hono } from 'hono';
import { brand } from '../../config/brand.config';
import { toPublicProduct } from '../../shared/sampleCatalog';
import { CheckoutCaptureRequest, CheckoutCreateRequest, IdSchema, ShippingQuoteRequest } from '../../shared/schemas';
import { optionalUser, requireUser, type AppContext } from '../auth';
import { designSecrets, verifyDesignSig } from '../crypto';
import { HttpError, isLocalSandbox, isMock } from '../env';
import { edgeCached, rateLimit, readJson } from '../http';
import { getStore } from '../rtdb';
import { activeProducts, priceLines, productBySlug, publicOrigin, shippingRates } from '../services/catalog';
import { findPlaces, getFx, getWeather } from '../services/misc';
import { afterPaid, captureOrder, createOrder, loadOrder, toPublicOrder, tokenOpens } from '../services/orders';
import { OrderSchema } from '../../shared/schemas';

export const publicRoutes = new Hono<AppContext>();

publicRoutes.get('/bootstrap', async (c) => {
  const country = (c.req.raw.cf?.country as string | undefined) ?? 'US';
  return c.json({
    country,
    mockMode: isMock(c.env),
    /** Sandbox accounts exist only when the site runs on your own computer. */
    sandboxSignIn: isLocalSandbox(c.env, c.req.url),
    fx: await getFx(c.env),
    flags: { vton: c.env.VTON_ENABLED === 'true' },
    shipsHere: brand.shippingCountries.includes(country),
  });
});

publicRoutes.get('/health', async (c) => {
  const live = !isMock(c.env);
  const has = (...k: (keyof typeof c.env)[]) => k.every((x) => Boolean(c.env[x]));
  // Reports whether each part is configured. Never says which value is missing or what it is.
  const ready = {
    database: !live || has('FIREBASE_SERVICE_ACCOUNT_EMAIL', 'FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY'),
    ai: !live || has('GEMINI_API_KEY'),
    print: !live || has('PRINTFUL_API_KEY', 'PRINTFUL_WEBHOOK_SECRET'),
    payments: !live || has('PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'PAYPAL_WEBHOOK_ID') || has('STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'),
    email: !live || has('RESEND_API_KEY'),
    signing: !live || has('ASSET_HMAC_SECRET'),
    admin: has('ADMIN_EMAILS'),
  };
  const ok = Object.entries(ready).every(([k, v]) => v || k === 'admin');
  return c.json({ ok, mode: live ? 'live' : 'sandbox', ready }, ok ? 200 : 503);
});

publicRoutes.get('/weather', async (c) => {
  const q = c.req.query('q')?.trim();
  if (q) {
    if (q.length < 2 || q.length > 60) throw new HttpError(422, 'invalid_input', 'Type at least two letters.');
    await rateLimit(c, 'geo', 60);
    return c.json({ places: await findPlaces(c.env, q) });
  }
  const cf = c.req.raw.cf as { latitude?: string; longitude?: string; city?: string } | undefined;
  const asked = c.req.query('lat') !== undefined;
  const lat = Number(c.req.query('lat') ?? cf?.latitude ?? Number.NaN);
  const lon = Number(c.req.query('lon') ?? cf?.longitude ?? Number.NaN);
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) throw new HttpError(422, 'no_location', 'Choose a place to see its weather.');
  return c.json({ place: asked ? '' : (cf?.city ?? ''), weather: await getWeather(c.env, lat, lon) });
});

publicRoutes.get('/store/products', (c) =>
  edgeCached(c, 'products', 600, async () => Response.json({ products: (await activeProducts(c.env)).map(toPublicProduct) })),
);
publicRoutes.get('/store/products/:slug', (c) =>
  edgeCached(c, `product:${c.req.param('slug')}`, 600, async () => {
    const p = await productBySlug(c.env, c.req.param('slug'));
    if (!p) throw new HttpError(404, 'not_found', 'That product is not available.');
    return Response.json({ product: toPublicProduct(p) });
  }),
);
publicRoutes.post('/store/shipping-quote', async (c) => {
  await rateLimit(c, 'ship', 30);
  const body = await readJson(c, ShippingQuoteRequest);
  const priced = await priceLines(c.env, body.items);
  return c.json({ subtotalUsd: priced.subtotalUsd, rates: await shippingRates(c.env, body, priced.items) });
});

publicRoutes.post('/checkout/create', async (c) => {
  await rateLimit(c, 'checkout', 10);
  const body = await readJson(c, CheckoutCreateRequest);
  const user = await optionalUser(c);
  // Payment returns to the page the shopper came from, which on a local sandbox is the dev server.
  const from = c.req.header('Origin');
  const origin = isLocalSandbox(c.env, c.req.url) && from ? from : publicOrigin(c.env);
  return c.json(await createOrder(c.env, body, user?.uid, origin));
});
publicRoutes.post('/checkout/capture', async (c) => {
  await rateLimit(c, 'capture', 20);
  const body = await readJson(c, CheckoutCaptureRequest);
  const { order, firstTime } = await captureOrder(c.env, body.orderId, body.externalOrderId);
  if (firstTime) c.executionCtx.waitUntil(afterPaid(c.env, order));
  return c.json({ order: toPublicOrder(order) });
});

publicRoutes.get('/orders', async (c) => {
  const user = await requireUser(c);
  const rows = await getStore(c.env).query<unknown>('orders', { orderBy: 'uid', equalTo: user.uid });
  const orders = Object.values(rows)
    .map((r) => OrderSchema.parse(r))
    .filter((o) => o.status !== 'pending')
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(toPublicOrder);
  return c.json({ orders });
});
publicRoutes.get('/orders/:orderId', async (c) => {
  await rateLimit(c, 'order', 60);
  const id = IdSchema.safeParse(c.req.param('orderId'));
  const order = id.success ? await loadOrder(c.env, id.data) : null;
  const user = await optionalUser(c).catch(() => null);
  const allowed = order && ((user && order.uid === user.uid) || (await tokenOpens(order, c.req.header('X-Order-Token'))));
  // The same answer for "missing" and "not yours", so order numbers cannot be probed.
  if (!order || !allowed) throw new HttpError(404, 'order_not_found', 'We could not find that order. Open it from the link in your email, or sign in.');
  return c.json({ order: toPublicOrder(order) });
});

/** The only way a print file leaves storage: a signed link that expires after 15 minutes. */
publicRoutes.get('/internal/design-asset/:designId', async (c) => {
  const id = c.req.param('designId');
  const checks = IdSchema.safeParse(id).success ? (await designSecrets(c.env)).map((secret) => verifyDesignSig(secret, id, c.req.query('exp') ?? '', c.req.query('sig') ?? '')) : [];
  if (!(await Promise.all(checks)).includes(true)) {
    throw new HttpError(403, 'bad_signature', 'This link is invalid or has expired.');
  }
  const file = await c.env.MEDIA_BUCKET.get(`designs/${id}/master.png`);
  if (!file) throw new HttpError(404, 'not_found', 'Design file not found.');
  return new Response(file.body, { headers: { 'Content-Type': 'image/png', 'Content-Length': String(file.size), 'Cache-Control': 'private, no-store' } });
});
