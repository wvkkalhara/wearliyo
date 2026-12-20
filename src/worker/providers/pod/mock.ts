import { HttpError } from '../../env';
import { SIZES } from '../../../shared/sampleCatalog';
import type { Blank, BlankDetail, PodProvider } from './types';

const C: Record<string, string> = { Black: '#1a1a1d', White: '#f2f1ed', Navy: '#202b45', Stone: '#b7ab97', Charcoal: '#37373c', Olive: '#555a3e', Natural: '#ddd2bb', Orchid: '#cbb7e2', Blossom: '#f3cbd6', 'Light Pink': '#f5d2dc' };
const blanks: (Blank & { gsm: number; composition: string; cost: number; area: [number, number] })[] = [
  ['tee', 'Heavyweight tee', 'T-shirt', ['Black', 'White', 'Navy', 'Orchid', 'Blossom'], 220, '100% cotton', 15.4, [12, 16]],
  ['hoodie', 'Heavy fleece hoodie', 'Hoodie', ['Black', 'Stone', 'Navy'], 350, '80% cotton, 20% polyester', 33.5, [12, 12]],
  ['sweat', 'Brushed crewneck', 'Sweatshirt', ['Charcoal', 'Olive', 'Light Pink'], 300, '80% cotton, 20% polyester', 27.9, [12, 16]],
  ['tote', 'Canvas tote', 'Tote bag', ['Natural', 'Black'], 400, '100% cotton canvas', 11.9, [10, 10]],
].map(([id, name, kind, colors, gsm, composition, cost, area]) => ({
  id: id as string,
  name: name as string,
  brand: 'Sandbox blanks',
  kind: kind as string,
  image: `/samples/blanks/${id}-${(colors as string[])[0]!.toLowerCase()}.webp`,
  colors: (colors as string[]).map((n) => ({ name: n, hex: C[n]! })),
  gsm: gsm as number,
  composition: composition as string,
  cost: cost as number,
  area: area as [number, number],
}));

/** Sandbox print partner. Deterministic, free, and never leaves the Worker. */
export const mockPod: PodProvider = {
  name: 'mock',
  async listBlanks() {
    return blanks.map(({ gsm: _g, composition: _c, cost: _o, area: _a, ...b }) => b);
  },
  async getBlank(id): Promise<BlankDetail> {
    const i = blanks.findIndex((b) => b.id === id);
    const b = blanks[i];
    if (!b) throw new HttpError(404, 'blank_not_found', 'That blank is not in the sandbox.');
    const sizes = id === 'tote' ? ['One size'] : SIZES;
    return {
      ...b,
      technique: 'dtg',
      placement: 'front',
      printArea: { widthIn: b.area[0], heightIn: b.area[1] },
      variants: b.colors.flatMap((c, ci) =>
        sizes.map((size, si) => ({ externalVariantId: 990000 + i * 100 + ci * 10 + si, color: c.name, colorHex: c.hex, size, costUsd: b.cost, inStock: true })),
      ),
      sizeChart: id === 'tote' ? [] : SIZES.map((size, n) => ({ size, chestCm: 104 + n * 8, lengthCm: 68 + n * 3 })),
    };
  },
  async shippingRates(to, items) {
    const n = items.reduce((s, i) => s + i.quantity, 0);
    const near = ['US', 'CA', 'GB', 'DE', 'FR', 'ES', 'IT', 'NL'].includes(to.countryCode);
    const rateUsd = Math.round((near ? 4.95 : 8.95) * 100 + (n - 1) * (near ? 150 : 250)) / 100;
    return [{ id: 'STANDARD', name: 'Standard', rateUsd, minDays: near ? 3 : 8, maxDays: near ? 7 : 20 }];
  },
  async createMockups(blankId) {
    return `mock-${blankId}`;
  },
  async getMockups() {
    return { status: 'completed', images: [] };
  },
  async submitOrder(order) {
    return { externalId: `MOCKPF-${order.id}` };
  },
  async getOrder(order) {
    const map = { in_production: 'in_production', shipped: 'shipped', delivered: 'delivered', canceled: 'canceled' } as const;
    return {
      externalId: order.fulfillment.externalOrderId,
      status: map[order.status as keyof typeof map] ?? 'submitted',
      carrier: order.fulfillment.carrier,
      trackingNumber: order.fulfillment.trackingNumber,
      trackingUrl: order.fulfillment.trackingUrl,
      rawStatus: order.status,
    };
  },
  async cancelOrder() {},
};
