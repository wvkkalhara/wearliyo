import { Hono } from 'hono';
import { z } from 'zod';
import { colorName, neutralityOf } from '../../shared/colorHarmony';
import { guessFromName } from '../../shared/guessTags';
import { seasonsFor, slugify } from '../../shared/sampleCatalog';
import { GarmentTagsSchema, IdSchema, OrderSchema, ProductSchema, type Product } from '../../shared/schemas';
import { requireAdmin, type AppContext } from '../auth';
import { assetSecret, randomId, signDesignUrl } from '../crypto';
import { HttpError, isMock } from '../env';
import { bumpCatalog, pngInfo, readForm, readJson, readLimited } from '../http';
import { getCatalogPod } from '../providers/pod';
import { getStore } from '../rtdb';
import { parseProduct, publicOrigin } from '../services/catalog';
import { afterPaid, applyPodState, captureOrder, fulfill, loadOrder, recordPodFailure } from '../services/orders';
import { attachImages, ingestMockups, type StudioImage } from '../services/studio';

export const adminRoutes = new Hono<AppContext>();
adminRoutes.use('*', async (c, next) => {
  await requireAdmin(c);
  await next();
});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const MAX_DESIGN = 25 * 1024 * 1024;

adminRoutes.post('/designs/upload', async (c) => {
  const bytes = await readLimited(c.req.raw, MAX_DESIGN);
  const info = pngInfo(bytes);
  if (!info) throw new HttpError(415, 'not_png', 'Upload the artwork as a PNG.');
  const id = randomId('dsg-');
  await c.env.MEDIA_BUCKET.put(`designs/${id}/master.png`, bytes, { httpMetadata: { contentType: 'image/png' } });
  return c.json({ designId: id, ...info, bytes: bytes.length });
});

adminRoutes.get('/blanks', async (c) => c.json({ blanks: await getCatalogPod(c.env).listBlanks() }));
adminRoutes.get('/blanks/:id', async (c) => c.json({ blank: await getCatalogPod(c.env).getBlank(c.req.param('id')) }));

const GenerateBody = z.object({
  designId: IdSchema,
  name: z.string().trim().min(3).max(70),
  blankId: z.string().min(1).max(40),
  colors: z.array(z.string().max(40)).min(1).max(8),
  priceUsd: z.number().min(5).max(1000),
  /** Takes over the web address of an earlier version, which is retired when this one is published. */
  replaces: IdSchema.optional(),
});
adminRoutes.post('/products/generate', async (c) => {
  const form = await readForm(c, 16 * 1024 * 1024);
  const parsed = GenerateBody.safeParse(JSON.parse(String(form.get('data') ?? 'null')));
  if (!parsed.success) throw new HttpError(422, 'invalid_input', 'Some details need fixing.', parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  const body = parsed.data;
  if (!(await c.env.MEDIA_BUCKET.head(`designs/${body.designId}/master.png`))) throw new HttpError(404, 'design_missing', 'Upload the artwork first.');
  const pod = getCatalogPod(c.env);
  const blank = await pod.getBlank(body.blankId);
  const chosen = blank.variants.filter((v) => body.colors.includes(v.color));
  if (!chosen.length) throw new HttpError(422, 'no_variants', 'Choose at least one colour this blank comes in.');
  const cheapest = Math.min(...chosen.map((v) => v.costUsd));
  if (body.priceUsd <= cheapest) throw new HttpError(422, 'price_too_low', `That price is below the $${cheapest.toFixed(2)} production cost.`);

  const store = getStore(c.env);
  let slug = slugify(body.name) || randomId('piece-');
  const earlier = body.replaces ? parseProduct(await store.get(`products/${body.replaces}`)) : null;
  if (earlier) slug = earlier.slug;
  else if (await store.get(`productSlugs/${slug}`)) slug = `${slug}-${randomId().slice(0, 4)}`;
  // The garment's own name says the most. Its type label covers names that do not.
  const named = guessFromName(blank.name);
  const { guess } = named.matched ? named : guessFromName(blank.kind);
  const hex = chosen[0]!.colorHex;
  const printify = pod.name === 'printify' ? `PFY-${body.blankId.replace(':', '-')}-` : 'LY-';
  const draft: Product = ProductSchema.parse({
    id: randomId('prd-'),
    slug,
    title: body.name,
    status: 'draft',
    category: guess.category,
    designId: body.designId,
    provider: pod.name === 'printify' ? 'printify' : 'printful',
    externalProductId: body.blankId,
    technique: blank.technique,
    placement: blank.placement,
    priceUsd: body.priceUsd,
    // Larger sizes cost more to make, so their price rises by the same amount.
    variants: chosen.map((v) => ({
      ...v,
      id: `${slugify(v.color)}-${slugify(v.size)}`.slice(0, 60).padEnd(4, 'x'),
      sku: `${printify}${slug}-${slugify(v.color)}-${slugify(v.size)}`.toUpperCase().slice(0, 80),
      priceUsd: body.priceUsd + Math.max(0, Math.ceil(v.costUsd - cheapest)),
    })),
    tags: {
      title: body.name,
      category: guess.category,
      subCategory: guess.sub,
      hexColors: [hex],
      primaryColors: [colorName(hex)],
      neutrality: neutralityOf([hex]),
      pattern: 'graphic',
      formality: guess.formality,
      seasons: seasonsFor(guess.min, guess.max),
      tempRangeC: { min: guess.min, max: guess.max },
    },
    fabricSpec: { composition: blank.composition, gsm: blank.gsm, notes: '' },
    sizeChart: blank.sizeChart,
    careInstructions: ['Machine wash cold, inside out', 'Hang to dry', 'Iron on the reverse, never on the print'],
    faqs: [
      { q: 'When will it ship?', a: 'Each piece is printed after you order, usually within 2 to 5 business days. Checkout shows the delivery estimate for your address.' },
      { q: 'Can I return it?', a: 'If it arrives damaged, misprinted or wrong, we replace it or refund you within 30 days of delivery. Pieces are made to order, so we cannot usually take returns for size or change of mind. Your local consumer rights still apply.' },
    ],
    updatedAt: Date.now(),
  });
  await store.set(`products/${draft.id}`, draft);
  // Publishing points the address at this version, so the earlier one stays up until then.
  if (!earlier) await store.set(`productSlugs/${slug}`, draft.id);

  if (pod.name === 'mock') {
    const images: StudioImage[] = [];
    for (const [key, file] of form.entries()) {
      const m = /^(preview|cutout):(.+)$/.exec(key);
      if (m && file instanceof File) images.push({ color: m[2]!, view: 'front', cutout: m[1] === 'cutout', bytes: new Uint8Array(await file.arrayBuffer()) });
    }
    if (!images.some((i) => !i.cutout)) throw new HttpError(422, 'no_preview', 'The preview image was missing. Reload the studio and try again.');
    return c.json({ product: await attachImages(c.env, draft, images, blank.name), pending: false });
  }

  const oneEach = body.colors.flatMap((color) => chosen.find((v) => v.color === color)?.externalVariantId ?? []);
  const designUrl = await signDesignUrl(await assetSecret(c.env), publicOrigin(c.env), body.designId);
  const taskId = await pod.createMockups(body.blankId, oneEach, designUrl, blank.placement, blank.technique);
  const waiting = { ...draft, mockupTaskId: taskId };
  await store.set(`products/${draft.id}`, waiting);
  for (let i = 0; i < 8; i++) {
    await sleep(3000);
    const r = await pod.getMockups(taskId);
    if (r.status === 'failed') throw new HttpError(502, 'mockup_failed', r.error ?? 'The print partner could not make mockups from this artwork.');
    if (r.status === 'completed') return c.json({ product: await ingestMockups(c.env, waiting, r), pending: false });
  }
  // Slow tasks finish through the webhook, the cron job or the Refresh button.
  return c.json({ product: waiting, pending: true });
});

async function getProduct(c: { env: AppContext['Bindings'] }, id: string): Promise<Product> {
  const p = IdSchema.safeParse(id).success ? parseProduct(await getStore(c.env).get(`products/${id}`)) : null;
  if (!p) throw new HttpError(404, 'not_found', 'That product does not exist.');
  return p;
}
adminRoutes.get('/products', async (c) => {
  const rows = Object.values(await getStore(c.env).list<unknown>('products')).map(parseProduct);
  return c.json({ products: rows.filter((p): p is Product => p !== null).sort((a, b) => b.updatedAt - a.updatedAt) });
});
adminRoutes.post('/products/:productId/refresh-mockups', async (c) => {
  const p = await getProduct(c, c.req.param('productId'));
  if (!p.mockupTaskId) return c.json({ product: p, pending: false });
  const r = await getCatalogPod(c.env).getMockups(p.mockupTaskId);
  if (r.status === 'failed') throw new HttpError(502, 'mockup_failed', r.error ?? 'The mockups failed. Create the product again.');
  return r.status === 'pending' ? c.json({ product: p, pending: true }) : c.json({ product: await ingestMockups(c.env, p, r), pending: false });
});

const PatchBody = z
  .object({
    title: ProductSchema.shape.title,
    shortSummary: z.string().max(240),
    description: z.string().max(4000),
    status: ProductSchema.shape.status,
    suits: ProductSchema.shape.suits.unwrap(),
    priceUsd: z.number().min(5).max(1000),
    seoTitle: z.string().max(80),
    seoDescription: z.string().max(200),
    faqs: z.array(z.object({ q: z.string().min(1).max(200), a: z.string().min(1).max(800) })).max(12),
    tags: GarmentTagsSchema,
    careInstructions: z.array(z.string().max(160)).max(8),
    fabricSpec: z.object({ composition: z.string().max(160), gsm: z.number().min(0).max(1200), notes: z.string().max(300) }),
  })
  .partial();
adminRoutes.patch('/products/:productId', async (c) => {
  const prev = await getProduct(c, c.req.param('productId'));
  const patch = await readJson(c, PatchBody);
  const next: Product = { ...prev, ...patch, updatedAt: Date.now() };
  if (patch.priceUsd !== undefined) {
    const shift = patch.priceUsd - prev.priceUsd;
    next.variants = prev.variants.map((v) => ({ ...v, priceUsd: Math.round((v.priceUsd + shift) * 100) / 100 }));
    if (next.variants.some((v) => v.priceUsd <= v.costUsd)) throw new HttpError(422, 'price_too_low', 'That price is below production cost for at least one size.');
  }
  if (patch.tags) next.category = patch.tags.category;
  if (next.status === 'active' && !next.mockupUrls.length) throw new HttpError(409, 'no_mockups', 'Wait for the mockups before publishing.');
  if (next.status === 'active' && prev.status !== 'active') next.publishedAt = prev.publishedAt || Date.now();
  const saved = ProductSchema.parse(next);
  await getStore(c.env).set(`products/${saved.id}`, saved);
  // Only a piece on sale may hold the address. Archiving an old version must not take it back from the new one.
  if (saved.status === 'active') await getStore(c.env).set(`productSlugs/${saved.slug}`, saved.id);
  // Retires every cached catalogue page, feed, sitemap and llms.txt at once.
  await bumpCatalog(c.env);
  return c.json({ product: saved });
});

adminRoutes.get('/orders', async (c) => {
  const rows = await getStore(c.env).query<unknown>('orders', { orderBy: 'createdAt', limitToLast: 100 });
  const orders = Object.values(rows)
    .map((r) => OrderSchema.parse(r))
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(({ trackingTokenHash: _t, guestEmailHash: _g, requestHash: _r, idempotencyKey: _i, ...o }) => o);
  return c.json({ orders });
});
adminRoutes.post('/orders/:orderId/retry-pod', async (c) => {
  const order = await loadOrder(c.env, c.req.param('orderId'));
  if (!order) throw new HttpError(404, 'order_not_found', 'That order does not exist.');
  if (!['paid', 'fulfillment_failed'].includes(order.status)) throw new HttpError(409, 'not_retryable', 'Only paid orders that have not reached the print partner can be sent again.');
  const next = await fulfill(c.env, order.id);
  return c.json({ status: next.status, error: next.fulfillment.lastError });
});
adminRoutes.get('/logs', async (c) => {
  const rows = await getStore(c.env).query<{ at: number; kind: string; message: string }>('adminLogs', { orderBy: 'at', limitToLast: 60 });
  return c.json({ logs: Object.entries(rows).map(([id, v]) => ({ id, ...v })).sort((a, b) => b.at - a.at) });
});

const Simulate = z.object({ orderId: IdSchema, event: z.enum(['capture', 'in_production', 'shipment_sent', 'delivered', 'order_failed']) });
adminRoutes.post('/mock/simulate-webhook', async (c) => {
  if (!isMock(c.env)) throw new HttpError(404, 'not_found', 'Not found.');
  const { orderId, event } = await readJson(c, Simulate);
  const order = await loadOrder(c.env, orderId);
  if (!order) throw new HttpError(404, 'order_not_found', 'That order does not exist.');
  if (event === 'capture') {
    const r = await captureOrder(c.env, orderId, order.payment.externalOrderId);
    if (r.firstTime) await afterPaid(c.env, r.order);
  } else if (event === 'order_failed') {
    await recordPodFailure(c.env, orderId, 'Simulated failure from the sandbox panel');
  } else {
    const tracking = { carrier: 'Sandbox Post', trackingNumber: `SBX${orderId.slice(-8)}`, trackingUrl: '' };
    await applyPodState(c.env, orderId, event === 'shipment_sent' ? { status: 'shipped', ...tracking } : { status: event });
  }
  return c.json({ status: (await loadOrder(c.env, orderId))!.status });
});
