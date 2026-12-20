import { describe, expect, it } from 'vitest';
import { marginUsd, orderTotal, priceCart, PricingError } from '../src/shared/pricing';
import { sampleProducts } from '../src/shared/sampleCatalog';
import { CheckoutCreateRequest } from '../src/shared/schemas';

const products = sampleProducts();
const map = () => new Map(products.map((p) => [p.id, structuredClone(p)]));
const p = products[0]!;
const v = p.variants[0]!;

describe('server pricing', () => {
  it('ignores any price the client sends', () => {
    const tampered = { productId: p.id, variantId: v.id, quantity: 2, priceUsd: 0.01, unitPriceUsd: 0.01 };
    const r = priceCart([tampered], map());
    expect(r.subtotalUsd).toBeCloseTo(v.priceUsd * 2, 2);
    expect(r.items[0]!.unitPriceUsd).toBe(v.priceUsd);
  });
  it('merges repeated lines and still enforces the limit', () => {
    const line = { productId: p.id, variantId: v.id, quantity: 6 };
    expect(() => priceCart([line, line], map())).toThrow(PricingError);
    expect(priceCart([{ ...line, quantity: 2 }, { ...line, quantity: 3 }], map()).items[0]!.quantity).toBe(5);
  });
  it('refuses pieces that are retired, unknown or out of stock', () => {
    const line = [{ productId: p.id, variantId: v.id, quantity: 1 }];
    const retired = map();
    retired.get(p.id)!.status = 'archived';
    expect(() => priceCart(line, retired)).toThrow(PricingError);
    const empty = map();
    empty.get(p.id)!.variants[0]!.inStock = false;
    expect(() => priceCart(line, empty)).toThrow(/out of stock/);
    expect(() => priceCart([{ ...line[0]!, variantId: 'nope' }], map())).toThrow(PricingError);
  });
  it('adds money in cents', () => {
    expect(orderTotal(0.1, 0.2)).toBe(0.3);
    expect(orderTotal(10, 5, 20)).toBe(0);
    expect(marginUsd(30, 30).profit).toBeLessThan(0);
  });
});

describe('checkout request', () => {
  const ok = { items: [{ productId: p.id, variantId: v.id, quantity: 1 }], email: 'a@example.com', idempotencyKey: crypto.randomUUID(), shippingAddress: { name: 'Test Person', address1: '1 Test Street', city: 'London', countryCode: 'GB', zip: 'SW1A 1AA' } };
  it('accepts a complete request and rejects broken ones', () => {
    expect(CheckoutCreateRequest.safeParse(ok).success).toBe(true);
    for (const bad of [{ ...ok, items: [] }, { ...ok, email: 'x' }, { ...ok, idempotencyKey: '1' }, { ...ok, items: [{ ...ok.items[0], quantity: -1 }] }, { ...ok, items: [{ ...ok.items[0], quantity: 1.5 }] }, { ...ok, shippingAddress: { ...ok.shippingAddress, countryCode: 'gb' } }])
      expect(CheckoutCreateRequest.safeParse(bad).success).toBe(false);
  });
});
