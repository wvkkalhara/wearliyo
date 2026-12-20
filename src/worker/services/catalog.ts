import { brand, siteOrigin } from '../../config/brand.config';
import { priceCart, PricingError } from '../../shared/pricing';
import { ProductSchema, type Address, type CartLine, type Order, type Product, type ShippingRate } from '../../shared/schemas';
import { sha256Hex } from '../crypto';
import { HttpError, type Env } from '../env';
import { cachedJson, catalogVersion } from '../http';
import { getPod } from '../providers/pod';
import { getStore } from '../rtdb';

/** Public address of the site. Set PUBLIC_ORIGIN while the site lives on a workers.dev address. */
export const publicOrigin = (env: Env): string => (env.PUBLIC_ORIGIN || siteOrigin).replace(/\/$/, '');

/** Realtime Database drops empty lists, so everything is read back through the schema. */
export function parseProduct(raw: unknown): Product | null {
  const p = ProductSchema.safeParse(raw);
  if (!p.success) console.error('unreadable product', p.error.issues.slice(0, 3));
  return p.success ? p.data : null;
}
export async function activeProducts(env: Env): Promise<Product[]> {
  return cachedJson(env, `products:${await catalogVersion(env)}`, 900, async () => {
    const rows = await getStore(env).query<unknown>('products', { orderBy: 'status', equalTo: 'active' });
    return Object.values(rows)
      .map(parseProduct)
      .filter((p): p is Product => p !== null)
      .sort((a, b) => b.publishedAt - a.publishedAt);
  });
}
export async function productBySlug(env: Env, slug: string): Promise<Product | null> {
  if (!/^[a-z0-9-]{1,100}$/.test(slug)) return null;
  const store = getStore(env);
  const id = await store.get<string>(`productSlugs/${slug}`);
  const product = id ? parseProduct(await store.get(`products/${id}`)) : null;
  if (product?.status === 'active') return product;
  // The address can point at a retired version, so check what is on sale before saying it is gone.
  return (await activeProducts(env)).find((p) => p.slug === slug) ?? null;
}

export async function priceLines(env: Env, lines: CartLine[]): Promise<{ items: Order['items']; subtotalUsd: number }> {
  const store = getStore(env);
  const ids = [...new Set(lines.map((l) => l.productId))];
  const rows = await Promise.all(ids.map((id) => store.get(`products/${id}`)));
  const map = new Map<string, Product>();
  rows.forEach((r, i) => {
    const p = r ? parseProduct(r) : null;
    if (p) map.set(ids[i]!, p);
  });
  try {
    return priceCart(lines, map);
  } catch (e) {
    if (e instanceof PricingError) throw new HttpError(409, 'bag_changed', e.message);
    throw e;
  }
}

const NEEDS_STATE = ['US', 'CA', 'AU'];
const NO_POSTCODE = ['AE', 'HK', 'IE'];
export async function shippingRates(
  env: Env,
  to: Pick<Address, 'countryCode' | 'stateCode' | 'zip'>,
  items: { externalVariantId: number; quantity: number }[],
): Promise<ShippingRate[]> {
  if (!brand.shippingCountries.includes(to.countryCode)) throw new HttpError(422, 'no_shipping', 'We do not ship to that country yet.');
  const pod = getPod(env, to.countryCode);
  const key = await sha256Hex(JSON.stringify([pod.name, to.countryCode, to.stateCode, to.zip, items.map((i) => [i.externalVariantId, i.quantity]).sort()]));
  const rates = await cachedJson(env, `ship:${key}`, 900, () => pod.shippingRates(to, items));
  if (!rates.length) throw new HttpError(422, 'no_shipping', 'No shipping option is available for that address.');
  return rates;
}
export function checkAddress(a: Address): void {
  if (NEEDS_STATE.includes(a.countryCode) && !/^[A-Z]{2,3}$/.test(a.stateCode)) {
    throw new HttpError(422, 'invalid_input', 'Add your state or province as a short code, for example CA.', [{ path: 'shippingAddress.stateCode', message: 'Use the short code' }]);
  }
  if (!a.zip && !NO_POSTCODE.includes(a.countryCode)) {
    throw new HttpError(422, 'invalid_input', 'Add a postcode.', [{ path: 'shippingAddress.zip', message: 'Add a postcode' }]);
  }
}
