import { slugify } from '../../shared/sampleCatalog';
import type { Product } from '../../shared/schemas';
import { HttpError, type Env } from '../env';
import { bumpCatalog, sniffImage, type ImageType } from '../http';
import { tagGarment, writeProductCopy } from '../providers/ai';
import type { MockupResult } from '../providers/pod/types';
import { getStore } from '../rtdb';
import { parseProduct } from './catalog';

export interface StudioImage {
  color: string;
  view: string;
  bytes: Uint8Array<ArrayBuffer>;
  cutout?: boolean;
}

/** Converts to WebP with Cloudflare Images. If that is unavailable the original file is kept. */
async function toWebp(env: Env, bytes: Uint8Array<ArrayBuffer>): Promise<{ body: Uint8Array<ArrayBuffer>; type: ImageType }> {
  const type = sniffImage(bytes);
  if (!type) throw new HttpError(415, 'bad_image', 'A mockup was not a usable image.');
  if (type === 'image/webp' || !env.IMAGES) return { body: bytes, type };
  try {
    const out = await env.IMAGES.input(new Blob([bytes]).stream()).transform({ width: 1200 }).output({ format: 'image/webp', quality: 84 });
    return { body: new Uint8Array(await out.response().arrayBuffer()), type: 'image/webp' };
  } catch (e) {
    console.error('webp conversion failed, keeping original', e);
    return { body: bytes, type };
  }
}

/** Stores mockups under readable file names, then tags and describes the garment. */
export async function attachImages(env: Env, product: Product, images: StudioImage[], blankName: string): Promise<Product> {
  const urls: string[] = [];
  const alts: string[] = [];
  let cutoutUrl = product.cutoutUrl;
  let first: { bytes: Uint8Array; type: ImageType } | undefined;
  for (const img of images.slice(0, 16)) {
    const { body, type } = await toWebp(env, img.bytes);
    const ext = type === 'image/webp' ? 'webp' : type === 'image/png' ? 'png' : 'jpg';
    const file = `liyo-${product.slug}-${slugify(img.color)}-${img.cutout ? 'cutout' : slugify(img.view) || 'front'}.${ext}`.slice(0, 160);
    await env.MEDIA_BUCKET.put(`store/${product.id}/${file}`, body, { httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000, immutable' } });
    const url = `/media/store/${product.id}/${file}`;
    if (img.cutout) {
      cutoutUrl ||= url;
      continue;
    }
    first ??= { bytes: body, type };
    if (!urls.includes(url)) {
      urls.push(url);
      alts.push(`${product.title} in ${img.color.toLowerCase()}${product.tags.materialGuess ? ` ${product.tags.materialGuess.toLowerCase()}` : ''}, ${product.tags.fit} fit, ${img.view || 'front'} view`);
    }
  }
  let next: Product = { ...product, mockupUrls: urls, mockupAlts: alts, cutoutUrl, updatedAt: Date.now() };
  delete next.mockupTaskId;
  if (first) {
    const hexes = [product.variants[0]!.colorHex];
    const [tags, copy] = await Promise.all([
      tagGarment(env, first, { fileName: blankName, hexColors: hexes }).catch(() => product.tags),
      writeProductCopy(env, { name: product.title, blank: blankName, composition: product.fabricSpec.composition, gsm: product.fabricSpec.gsm }, first).catch(() => product),
    ]);
    next = { ...next, category: product.category, tags: { ...tags, category: product.category, title: product.title, hexColors: hexes, pattern: 'graphic' }, shortSummary: copy.shortSummary, description: copy.description, seoTitle: copy.seoTitle, seoDescription: copy.seoDescription };
  }
  await getStore(env).set(`products/${next.id}`, next);
  return next;
}

/** Downloads finished mockups from the print partner. Only its own file hosts are accepted. */
export async function ingestMockups(env: Env, product: Product, result: MockupResult): Promise<Product> {
  const images: StudioImage[] = [];
  for (const m of result.images.slice(0, 12)) {
    const host = new URL(m.url).hostname;
    if (!host.endsWith('.printful.com') && !host.endsWith('.amazonaws.com')) continue;
    const res = await fetch(m.url);
    if (!res.ok || Number(res.headers.get('Content-Length') ?? 0) > 12 * 1024 * 1024) continue;
    const color = product.variants.find((v) => v.externalVariantId === m.externalVariantId)?.color ?? product.variants[0]!.color;
    images.push({ color, view: m.view, bytes: new Uint8Array(await res.arrayBuffer()) });
  }
  if (!images.length) throw new HttpError(502, 'no_mockups', 'The print partner returned no usable mockups.');
  const next = await attachImages(env, product, images, product.tags.subCategory || product.title);
  if (next.cutoutUrl || !next.mockupUrls[0]) return next;
  const withCutout: Product = { ...next, cutoutUrl: next.mockupUrls[0] };
  await getStore(env).set(`products/${next.id}`, withCutout);
  return withCutout;
}

export async function updateStock(env: Env, changes: { catalog_variant_id: number; availability: string }[]): Promise<void> {
  const stock = new Map(changes.map((c) => [c.catalog_variant_id, ['in stock', 'on demand'].includes(c.availability)]));
  const known = new Set(changes.filter((c) => c.availability !== 'unknown').map((c) => c.catalog_variant_id));
  const store = getStore(env);
  const rows = await store.query<unknown>('products', { orderBy: 'status', equalTo: 'active' });
  let touched = false;
  for (const raw of Object.values(rows)) {
    const p = parseProduct(raw);
    if (!p?.variants.some((v) => known.has(v.externalVariantId) && v.inStock !== stock.get(v.externalVariantId))) continue;
    const variants = p.variants.map((v) => (known.has(v.externalVariantId) ? { ...v, inStock: stock.get(v.externalVariantId)! } : v));
    await store.set(`products/${p.id}`, { ...p, variants, updatedAt: Date.now() });
    touched = true;
  }
  if (touched) await bumpCatalog(env);
}
