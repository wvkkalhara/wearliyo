import { Hono } from 'hono';
import { brand } from '../config/brand.config';
import { securityHeaders } from '../shared/securityHeaders';
import type { AppContext } from './auth';
import { runCron } from './cron';
import { HttpError, isLocalSandbox, isMock, type Env } from './env';
import { jsonFeed, llms, manifest, merchantFeed, robots, securityTxt, sitemap } from './feeds';
import { edgeCached } from './http';
import { handleMcp } from './mcp';
import { adminRoutes } from './routes/admin';
import { publicRoutes } from './routes/public';
import { userRoutes } from './routes/user';
import { webhookRoutes } from './routes/webhooks';
import { renderPage } from './seoEdge';
import { withMedia } from './media';
import { activeProducts, publicOrigin } from './services/catalog';

const app = new Hono<AppContext>();

app.use('*', async (c, next) => {
  await next();
  const res = new Response(c.res.body, c.res);
  for (const [k, v] of Object.entries(securityHeaders)) res.headers.set(k, v);
  // A public preview holds sample products, so it stays out of search results until live mode is on.
  if (isMock(c.env) && !isLocalSandbox(c.env, c.req.url)) res.headers.set('X-Robots-Tag', 'noindex');
  c.res = undefined;
  c.res = res;
});

/** Same-site only. Print and payment partners call webhooks from servers, where this check does not apply. */
app.use('/api/*', async (c, next) => {
  const origin = c.req.header('Origin');
  const own = new URL(c.req.url).origin;
  const open = c.req.path === '/api/mcp' || c.req.path.startsWith('/api/store/');
  const allowed = !origin || origin === own || origin === `https://${brand.domain}` || origin === `https://www.${brand.domain}` || origin === publicOrigin(c.env) || (isLocalSandbox(c.env, c.req.url) && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin));
  if (!allowed && !open) throw new HttpError(403, 'origin_not_allowed', 'This site is not allowed to call the API.');
  if (c.req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: { 'Access-Control-Allow-Origin': open ? '*' : (origin ?? own), 'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Order-Token, MCP-Protocol-Version', 'Access-Control-Max-Age': '86400' },
    });
  }
  await next();
  if (open) c.res.headers.set('Access-Control-Allow-Origin', '*');
  else if (origin) {
    c.res.headers.set('Access-Control-Allow-Origin', origin);
    c.res.headers.append('Vary', 'Origin');
  }
  if (!c.res.headers.has('Cache-Control')) c.res.headers.set('Cache-Control', 'no-store');
});

app.post('/api/mcp', handleMcp);
app.get('/api/mcp', (c) => c.json({ error: { code: 'use_post', message: 'Send JSON-RPC requests with POST.' } }, 405, { Allow: 'POST' }));
app.route('/api/webhooks', webhookRoutes);
app.route('/api/admin', adminRoutes);
app.route('/api', publicRoutes);
app.route('/api', userRoutes);
app.all('/api/*', () => {
  throw new HttpError(404, 'not_found', 'There is nothing at this address.');
});

app.get('/media/store/:productId/:file', async (c) => {
  const { productId, file } = c.req.param();
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(productId) || !/^[a-z0-9-]{1,160}\.(webp|png|jpg)$/.test(file)) throw new HttpError(404, 'not_found', 'Image not found.');
  const cached = await caches.default.match(c.req.raw);
  if (cached) return cached;
  const obj = await c.env.MEDIA_BUCKET.get(`store/${productId}/${file}`);
  if (!obj) throw new HttpError(404, 'not_found', 'Image not found.');
  const res = new Response(obj.body, {
    headers: { 'Content-Type': obj.httpMetadata?.contentType ?? 'image/webp', 'Content-Length': String(obj.size), ETag: obj.httpEtag, 'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*' },
  });
  c.executionCtx.waitUntil(caches.default.put(c.req.raw, res.clone()));
  return res;
});

const text = (body: string, type: string) => new Response(body, { headers: { 'Content-Type': `${type}; charset=utf-8` } });
app.get('/sitemap.xml', (c) => edgeCached(c, 'sitemap', 3600, async () => text(sitemap(publicOrigin(c.env), await activeProducts(c.env)), 'application/xml')));
app.get('/robots.txt', (c) => text(robots(publicOrigin(c.env)), 'text/plain'));
app.get('/llms.txt', (c) => edgeCached(c, 'llms', 3600, async () => text(llms(publicOrigin(c.env), await activeProducts(c.env), false, isMock(c.env)), 'text/plain')));
app.get('/llms-full.txt', (c) => edgeCached(c, 'llms-full', 3600, async () => text(llms(publicOrigin(c.env), await activeProducts(c.env), true, isMock(c.env)), 'text/plain')));
app.get('/feeds/google-merchant.xml', (c) => edgeCached(c, 'merchant', 3600, async () => text(merchantFeed(publicOrigin(c.env), await activeProducts(c.env)), 'application/xml')));
app.get('/feeds/products.json', (c) => edgeCached(c, 'feed', 3600, async () => Response.json(jsonFeed(publicOrigin(c.env), await activeProducts(c.env), isMock(c.env)))));
app.get('/.well-known/security.txt', (c) => text(securityTxt(publicOrigin(c.env)), 'text/plain'));
app.get('/manifest.webmanifest', () => text(JSON.stringify(manifest()), 'application/manifest+json'));

for (const path of ['/', '/shop', '/shop/:slug', '/guides', '/guides/:slug', '/legal/:slug']) app.get(path, renderPage);

app.notFound((c) => renderPage(c));
app.onError((e, c) => {
  if (e instanceof HttpError) return c.json({ error: { code: e.code, message: e.message, ...(e.details ? { details: e.details } : {}) } }, e.status as 400);
  if (e instanceof SyntaxError) return c.json({ error: { code: 'bad_json', message: 'The request was not valid.' } }, 400);
  console.error('unhandled', c.req.method, c.req.path, e);
  return c.json({ error: { code: 'server_error', message: 'Something went wrong on our side. Try again in a moment.' } }, 500);
});

export default {
  fetch: (req: Request, env: Env, ctx: ExecutionContext) => app.fetch(req, withMedia(env), ctx),
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runCron(withMedia(env)));
  },
} satisfies ExportedHandler<Env>;
