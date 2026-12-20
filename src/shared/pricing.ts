import type { CartLine, Order, Product } from './schemas';

export const toCents = (usd: number) => Math.round(usd * 100);
export const fromCents = (cents: number) => Math.round(cents) / 100;
export const money = (usd: number) => (toCents(usd) / 100).toFixed(2);

export class PricingError extends Error {}

/** Prices come only from the stored product. Anything the client says about money is ignored. */
export function priceCart(lines: CartLine[], products: Map<string, Product>): { items: Order['items']; subtotalUsd: number } {
  const merged = new Map<string, CartLine>();
  for (const line of lines) {
    const key = `${line.productId}:${line.variantId}`;
    const seen = merged.get(key);
    merged.set(key, seen ? { ...seen, quantity: seen.quantity + line.quantity } : line);
  }
  let cents = 0;
  const items = [...merged.values()].map((line) => {
    const product = products.get(line.productId);
    if (!product || product.status !== 'active') throw new PricingError('A piece in your bag is no longer for sale.');
    const variant = product.variants.find((v) => v.id === line.variantId);
    if (!variant) throw new PricingError(`That size or colour of ${product.title} no longer exists.`);
    if (!variant.inStock) throw new PricingError(`${product.title} in ${variant.color}, ${variant.size} is out of stock.`);
    if (line.quantity > 10) throw new PricingError(`You can order up to 10 of ${product.title}.`);
    cents += toCents(variant.priceUsd) * line.quantity;
    return {
      productId: product.id,
      variantId: variant.id,
      slug: product.slug,
      title: product.title,
      color: variant.color,
      size: variant.size,
      sku: variant.sku,
      quantity: line.quantity,
      unitPriceUsd: variant.priceUsd,
      externalVariantId: variant.externalVariantId,
      designId: product.designId,
      placement: product.placement,
      technique: product.technique,
      imageUrl: product.mockupUrls[0] ?? '',
    };
  });
  return { items, subtotalUsd: fromCents(cents) };
}
export function orderTotal(subtotalUsd: number, shippingUsd: number, discountUsd = 0): number {
  return fromCents(Math.max(0, toCents(subtotalUsd) + toCents(shippingUsd) - toCents(discountUsd)));
}
/** Uses a 4.49% + $0.49 payment fee estimate. Check it against your own PayPal rate. */
export function marginUsd(price: number, cost: number): { profit: number; percent: number } {
  const profit = fromCents(toCents(price) - toCents(cost) - Math.round(toCents(price) * 0.0449) - 49);
  return { profit, percent: price > 0 ? Math.round((profit / price) * 100) : 0 };
}
