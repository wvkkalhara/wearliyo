import { Hono } from 'hono';
import { z } from 'zod';
import { matchOutfits, suggestStorePiece, type Matchable } from '../../shared/matching';
import { buildPackingList } from '../../shared/packing';
import { productToMatchable, toPublicProduct } from '../../shared/sampleCatalog';
import {
  IdSchema,
  LookbookSchema,
  MatchRequestSchema,
  OccasionSchema,
  PackingListSchema,
  PreferencesSchema,
  SyncMutationSchema,
  WardrobeItemSchema,
  type SyncMutation,
  type WardrobeItem,
} from '../../shared/schemas';
import { requireUser, verifyToken, type AppContext } from '../auth';
import { fromBase64 } from '../crypto';
import { HttpError, type Env } from '../env';
import { rateLimit, readForm, readJson, sniffImage } from '../http';
import { mockTags, stylistChat, tagGarment } from '../providers/ai';
import { getStore, transact } from '../rtdb';
import { activeProducts } from '../services/catalog';
import { getWeather, useQuota } from '../services/misc';

export const userRoutes = new Hono<AppContext>();
const MAX_PHOTO = 5 * 1024 * 1024;
const photoKey = (uid: string, id: string) => `wardrobe/${uid}/${id}.webp`;
const itemId = (v: string) => {
  const r = IdSchema.safeParse(v);
  if (!r.success) throw new HttpError(400, 'bad_id', 'Invalid item id.');
  return r.data;
};
const tagHints = z.object({ fileName: z.string().max(200).optional(), hexColors: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).max(5).optional() });

async function tagOrGuess(env: Env, bytes: Uint8Array, type: NonNullable<ReturnType<typeof sniffImage>>, hints: z.infer<typeof tagHints>) {
  try {
    return { tags: await tagGarment(env, { bytes, type }, hints), tagged: true };
  } catch (e) {
    // Missing setup is a mistake to surface. A busy model should not cost someone their upload.
    if (e instanceof HttpError && e.code === 'missing_secret') throw e;
    return { tags: mockTags(hints), tagged: false };
  }
}

/** Cuts the garment out with BiRefNet, which Cloudflare hosts. Nothing is stored here, so it works before sign-in too. */
userRoutes.post('/wardrobe/cutout', async (c) => {
  if (c.req.header('Sec-Fetch-Site') !== 'same-origin') throw new HttpError(403, 'wrong_origin', 'Add photos from the app itself.');
  await rateLimit(c, 'cutout', 60, 86400);
  if (Number(c.req.header('Content-Length') ?? 0) > MAX_PHOTO) throw new HttpError(413, 'too_large', 'Photos can be up to 5 MB.');
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.byteLength > MAX_PHOTO) throw new HttpError(413, 'too_large', 'Photos can be up to 5 MB.');
  if (!sniffImage(bytes)) throw new HttpError(415, 'bad_image', 'Use a JPEG, PNG or WebP photo.');
  if (!c.env.IMAGES) throw new HttpError(503, 'cutout_unavailable', 'Background removal is not available right now.');
  try {
    const out = await c.env.IMAGES.input(new Blob([bytes]).stream()).transform({ width: 1400, height: 1400, fit: 'scale-down', segment: 'foreground' }).output({ format: 'image/webp', quality: 92 });
    return new Response(out.response().body, { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'no-store' } });
  } catch (e) {
    console.error('cutout failed', e);
    throw new HttpError(502, 'cutout_failed', 'The background could not be removed. Try again in a minute.');
  }
});

userRoutes.post('/wardrobe/upload', async (c) => {
  const user = await requireUser(c);
  await rateLimit(c, 'upload', 30, 60, user.uid);
  const form = await readForm(c, MAX_PHOTO + 32 * 1024);
  const file = form.get('photo');
  if (!(file instanceof File)) throw new HttpError(400, 'no_photo', 'Choose a photo to upload.');
  if (file.size > MAX_PHOTO) throw new HttpError(413, 'too_large', 'Photos can be up to 5 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImage(bytes);
  if (!type) throw new HttpError(415, 'bad_image', 'Use a JPEG, PNG or WebP photo.');
  const parsed = WardrobeItemSchema.safeParse(JSON.parse(String(form.get('item') ?? 'null')));
  if (!parsed.success) throw new HttpError(422, 'invalid_input', 'The item details were not valid.');
  const draft = parsed.data;
  const hints = tagHints.catch({}).parse(JSON.parse(String(form.get('hints') ?? '{}')));
  await useQuota(c.env, user.uid, 'uploads');

  const keep = form.get('keepTags') === '1';
  const { tags, tagged } = keep ? { tags: draft, tagged: true } : await tagOrGuess(c.env, bytes, type, hints);
  const key = photoKey(user.uid, draft.id);
  await c.env.MEDIA_BUCKET.put(key, bytes, { httpMetadata: { contentType: type } });
  const item: WardrobeItem = { ...draft, ...tags, id: draft.id, imageKey: key, updatedAt: Date.now() };
  await getStore(c.env).set(`wardrobe/${user.uid}/${item.id}`, item);
  return c.json({ item, tagged });
});

userRoutes.get('/media/wardrobe/:uid/:itemId', async (c) => {
  const user = await requireUser(c);
  if (c.req.param('uid') !== user.uid) throw new HttpError(403, 'not_yours', 'That photo belongs to another account.');
  const file = await c.env.MEDIA_BUCKET.get(photoKey(user.uid, itemId(c.req.param('itemId'))));
  if (!file) throw new HttpError(404, 'not_found', 'Photo not found.');
  return new Response(file.body, {
    headers: { 'Content-Type': file.httpMetadata?.contentType ?? 'image/webp', 'Cache-Control': 'private, max-age=3600', Vary: 'Authorization' },
  });
});

userRoutes.post('/wardrobe/:itemId/retag', async (c) => {
  const user = await requireUser(c);
  const id = itemId(c.req.param('itemId'));
  await useQuota(c.env, user.uid, 'uploads');
  const raw = await getStore(c.env).get(`wardrobe/${user.uid}/${id}`);
  const file = await c.env.MEDIA_BUCKET.get(photoKey(user.uid, id));
  if (!raw || !file) throw new HttpError(404, 'not_found', 'That piece has no stored photo to read.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const prev = WardrobeItemSchema.parse(raw);
  const tags = await tagGarment(c.env, { bytes, type: sniffImage(bytes) ?? 'image/webp' }, { fileName: prev.subCategory, hexColors: prev.hexColors });
  const item = { ...prev, ...tags, updatedAt: Date.now() };
  await getStore(c.env).set(`wardrobe/${user.uid}/${id}`, item);
  return c.json({ item });
});
async function deleteItem(env: Env, uid: string, id: string) {
  await Promise.all([env.MEDIA_BUCKET.delete(photoKey(uid, id)), getStore(env).remove(`wardrobe/${uid}/${id}`)]);
}
userRoutes.delete('/wardrobe/:itemId', async (c) => {
  const user = await requireUser(c);
  await deleteItem(c.env, user.uid, itemId(c.req.param('itemId')));
  return c.json({ ok: true });
});

async function loadCloset(env: Env, uid: string): Promise<WardrobeItem[]> {
  return Object.values(await getStore(env).list<unknown>(`wardrobe/${uid}`)).flatMap((r) => {
    const p = WardrobeItemSchema.safeParse(r);
    return p.success ? [p.data] : [];
  });
}
const asMatchable = (i: WardrobeItem): Matchable => ({ ...i, source: 'closet' });

// ---- Sync: the device is the first copy, this is the shared one. Newest edit wins.
userRoutes.get('/sync/pull', async (c) => {
  const { uid } = await requireUser(c);
  const store = getStore(c.env);
  const [items, looks, packs, prefs] = await Promise.all([
    loadCloset(c.env, uid),
    store.list<unknown>(`lookbooks/${uid}`),
    store.list<unknown>(`packingLists/${uid}`),
    store.get(`users/${uid}/preferences`),
  ]);
  const read = <T>(schema: z.ZodType<T>, rows: Record<string, unknown>) =>
    Object.values(rows).flatMap((r) => {
      const p = schema.safeParse(r);
      return p.success ? [p.data] : [];
    });
  return c.json({ items, lookbooks: read(LookbookSchema, looks), packingLists: read(PackingListSchema, packs), preferences: prefs ? PreferencesSchema.parse(prefs) : null });
});

async function applyMutation(env: Env, uid: string, m: SyncMutation): Promise<void> {
  const store = getStore(env);
  const putNewest = <T extends { updatedAt: number }>(path: string, value: T) =>
    transact<T>(store, path, (cur) => (cur && (cur.updatedAt ?? 0) > value.updatedAt ? undefined : value));
  switch (m.kind) {
    case 'item.put': {
      // The photo key is ours to decide. A client cannot point an item at someone else's file.
      const imageKey = m.value.imageKey ? photoKey(uid, m.value.id) : '';
      await putNewest(`wardrobe/${uid}/${m.value.id}`, { ...m.value, imageKey });
      return;
    }
    case 'item.delete':
      return deleteItem(env, uid, m.id);
    case 'look.put':
      await putNewest(`lookbooks/${uid}/${m.value.id}`, m.value);
      return;
    case 'look.delete':
      return store.remove(`lookbooks/${uid}/${m.id}`);
    case 'pack.put':
      await putNewest(`packingLists/${uid}/${m.value.id}`, m.value);
      return;
    case 'pack.delete':
      return store.remove(`packingLists/${uid}/${m.id}`);
    case 'prefs.put':
      return store.set(`users/${uid}/preferences`, m.value);
  }
}
userRoutes.post('/sync/push', async (c) => {
  const user = await requireUser(c);
  await rateLimit(c, 'sync', 60, 60, user.uid);
  const { mutations } = await readJson(c, z.object({ mutations: z.array(SyncMutationSchema).max(50) }), 512 * 1024);
  for (const m of mutations) await applyMutation(c.env, user.uid, m);
  return c.json({ ok: true, applied: mutations.length });
});

// ---- Matching, stylist, packing
userRoutes.post('/match', async (c) => {
  const user = await requireUser(c);
  const body = await readJson(c, MatchRequestSchema);
  await useQuota(c.env, user.uid, 'matches');
  const closet = (await loadCloset(c.env, user.uid)).map(asMatchable);
  const ctx = { occasion: body.occasion, tempC: body.tempC, wet: body.wet, lockedIds: body.lockedIds, seed: body.seed };
  const outfits = matchOutfits(closet, ctx);
  const best = outfits[0];
  if (!best) throw new HttpError(422, 'closet_empty', 'Add a top and a bottom to get an outfit.');
  let storePick = null;
  if (body.mixStore) {
    const products = await activeProducts(c.env);
    const pick = suggestStorePiece(best, products.map(productToMatchable), ctx);
    const product = pick && products.find((p) => p.id === pick.piece.id);
    if (pick && product) storePick = { product: toPublicProduct(product), reason: pick.reason };
  }
  let stylist = null;
  if (body.useStylist) {
    await useQuota(c.env, user.uid, 'aiChat');
    stylist = await stylistChat(c.env, {
      message: 'Is this outfit right for today? Suggest small changes.',
      wardrobe: Object.values(best.pieces).map((p) => `- ${p.title} (${p.category})`).join('\n'),
      context: `${body.occasion}, ${body.tempC}°C${body.wet ? ', rain' : ''}`,
    });
  }
  return c.json({ outfits, storePick, stylist });
});

const ChatBody = z.object({
  message: z.string().trim().min(1).max(600),
  pieces: z.array(z.string().max(120)).max(60).default([]),
  tempC: z.number().min(-40).max(50).optional(),
  occasion: OccasionSchema.optional(),
  /** Base64 photo. Read once by the model and never stored. */
  imageBase64: z.string().max(2_800_000).optional(),
});
userRoutes.post('/stylist/chat', async (c) => {
  const user = await requireUser(c);
  await rateLimit(c, 'chat', 10, 60, user.uid);
  const body = await readJson(c, ChatBody, 3 * 1024 * 1024);
  let image;
  if (body.imageBase64) {
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      bytes = fromBase64(body.imageBase64);
    } catch {
      throw new HttpError(415, 'bad_image', 'That photo could not be read.');
    }
    const type = sniffImage(bytes);
    if (!type) throw new HttpError(415, 'bad_image', 'Use a JPEG, PNG or WebP photo.');
    image = { bytes, type };
  }
  await useQuota(c.env, user.uid, 'aiChat');
  const context = [body.occasion, body.tempC !== undefined ? `${Math.round(body.tempC)}°C` : ''].filter(Boolean).join(', ') || 'No extra context';
  return c.json(await stylistChat(c.env, { message: body.message, wardrobe: body.pieces.map((p) => `- ${p}`).join('\n'), context, image }));
});

const PackBody = z.object({
  destination: z.string().trim().min(1).max(120),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
});
userRoutes.post('/packing-list/generate', async (c) => {
  const user = await requireUser(c);
  await rateLimit(c, 'pack', 20, 60, user.uid);
  const b = await readJson(c, PackBody);
  if (b.endDate < b.startDate) throw new HttpError(422, 'bad_dates', 'The return date is before you leave.');
  const days = (await getWeather(c.env, b.lat, b.lon)).daily.filter((d) => d.date >= b.startDate && d.date <= b.endDate);
  const closet = (await loadCloset(c.env, user.uid)).map(asMatchable);
  if (!closet.length) throw new HttpError(422, 'closet_empty', 'Add some clothes to your wardrobe first, then we can pack from them.');
  const plan = buildPackingList(closet, days);
  return c.json({ ...plan, itemIds: plan.items.map((i) => i.id), days });
});

// ---- Account
userRoutes.get('/account/me', async (c) => {
  const user = await requireUser(c);
  if (!user.anonymous) {
    const path = `users/${user.uid}/profile`;
    const prev = await getStore(c.env).get<{ createdAt?: number }>(path);
    if (!prev) await getStore(c.env).set(path, { email: user.email ?? '', displayName: '', createdAt: Date.now(), role: user.admin ? 'admin' : 'customer' });
  }
  return c.json({ uid: user.uid, email: user.email ?? null, anonymous: user.anonymous, admin: user.admin });
});

userRoutes.post('/account/migrate-guest', async (c) => {
  const user = await requireUser(c);
  const { guestToken } = await readJson(c, z.object({ guestToken: z.string().min(10).max(4096) }));
  const guest = await verifyToken(c.env, guestToken, c.req.url);
  if (!guest.anonymous || guest.uid === user.uid) throw new HttpError(400, 'not_guest', 'Only guest wardrobes can be moved.');
  const store = getStore(c.env);
  let moved = 0;
  for (const [id, raw] of Object.entries(await store.list<Record<string, unknown>>(`wardrobe/${guest.uid}`))) {
    const photo = await c.env.MEDIA_BUCKET.get(photoKey(guest.uid, id));
    if (photo) await c.env.MEDIA_BUCKET.put(photoKey(user.uid, id), photo.body, { httpMetadata: photo.httpMetadata });
    await store.set(`wardrobe/${user.uid}/${id}`, { ...raw, imageKey: photo ? photoKey(user.uid, id) : '' });
    moved++;
  }
  for (const root of ['lookbooks', 'packingLists']) {
    for (const [id, v] of Object.entries(await store.list<unknown>(`${root}/${guest.uid}`))) {
      await store.set(`${root}/${user.uid}/${id}`, v);
      moved++;
    }
  }
  await wipe(c.env, guest.uid);
  return c.json({ moved });
});

async function wipe(env: Env, uid: string) {
  let cursor: string | undefined;
  do {
    const page: R2Objects = await env.MEDIA_BUCKET.list({ prefix: `wardrobe/${uid}/`, cursor });
    if (page.objects.length) await env.MEDIA_BUCKET.delete(page.objects.map((o) => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  const store = getStore(env);
  for (const path of [`wardrobe/${uid}`, `lookbooks/${uid}`, `packingLists/${uid}`, `users/${uid}`]) await store.remove(path);
}
userRoutes.delete('/account', async (c) => {
  const user = await requireUser(c);
  await wipe(c.env, user.uid);
  return c.json({ ok: true, kept: 'Order records are kept for tax purposes.' });
});
