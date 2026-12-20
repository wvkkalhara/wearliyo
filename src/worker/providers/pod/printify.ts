import { HttpError, need, type Env } from '../../env';
import type { PodOrderState, PodProvider } from './types';
import { cleanUrl } from './printful';

const BASE = 'https://api.printify.com/v1';

/**
 * Secondary print partner. Printify blanks are addressed as "blueprintId:printProviderId".
 * Set POD_PROVIDER to "printify" to use it.
 */
export function printify(env: Env): PodProvider {
  async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
    const { PRINTIFY_API_KEY } = need(env, 'PRINTIFY_API_KEY');
    const res = await fetch(BASE + path, {
      method,
      headers: { Authorization: `Bearer ${PRINTIFY_API_KEY}`, 'Content-Type': 'application/json', 'User-Agent': 'storefront-worker' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      await res.body?.cancel();
      throw new HttpError(res.status === 404 ? 404 : 502, 'printify_error', `Printify request failed (${res.status}).`);
    }
    return res.json<T>();
  }
  const shop = () => need(env, 'PRINTIFY_SHOP_ID').PRINTIFY_SHOP_ID;
  const split = (id: string) => {
    const [blueprint, provider] = id.split(':').map(Number);
    if (!blueprint || !provider) throw new HttpError(400, 'bad_blank', 'Printify blanks use the form blueprintId:printProviderId.');
    return { blueprint, provider };
  };
  const unsupported = (what: string) => new HttpError(501, 'not_supported', `Printify does not offer ${what} without creating a product first. Upload your own mockups instead.`);

  return {
    name: 'printify',
    async listBlanks() {
      const list = await api<{ id: number; title: string; brand: string; images: string[] }[]>('GET', '/catalog/blueprints.json');
      const out = [];
      for (const b of list.slice(0, 20)) {
        const providers = await api<{ id: number; title: string }[]>('GET', `/catalog/blueprints/${b.id}/print_providers.json`);
        if (providers[0]) out.push({ id: `${b.id}:${providers[0].id}`, name: b.title, brand: b.brand, kind: b.title, image: b.images[0] ?? '', colors: [] });
      }
      return out;
    },
    async getBlank(id) {
      const { blueprint, provider } = split(id);
      const b = await api<{ title: string; brand: string; images: string[]; description: string }>('GET', `/catalog/blueprints/${blueprint}.json`);
      const v = await api<{ variants: { id: number; options: { color?: string; size?: string }; placeholders: { position: string; width: number; height: number }[] }[] }>(
        'GET',
        `/catalog/blueprints/${blueprint}/print_providers/${provider}/variants.json`,
      );
      const area = v.variants[0]?.placeholders.find((p) => p.position === 'front');
      const colors = [...new Set(v.variants.map((x) => x.options.color ?? 'Default'))];
      return {
        id, name: b.title, brand: b.brand, kind: b.title, image: b.images[0] ?? '',
        colors: colors.map((name) => ({ name, hex: '#888888' })),
        technique: 'dtg', placement: 'front',
        printArea: { widthIn: (area?.width ?? 3600) / 300, heightIn: (area?.height ?? 4800) / 300 },
        composition: '', gsm: 0, sizeChart: [],
        variants: v.variants.map((x) => ({ externalVariantId: x.id, color: x.options.color ?? 'Default', colorHex: '#888888', size: x.options.size ?? 'One size', costUsd: 0, inStock: true })),
      };
    },
    async shippingRates() {
      throw unsupported('live shipping quotes');
    },
    async createMockups() {
      throw unsupported('mockups');
    },
    async getMockups() {
      throw unsupported('mockups');
    },
    async submitOrder(order, designUrls) {
      const [first, ...rest] = order.shippingAddress.name.split(' ');
      const a = order.shippingAddress;
      const res = await api<{ id: string }>('POST', `/shops/${shop()}/orders.json`, {
        external_id: order.id,
        line_items: order.items.map((i) => {
          const [blueprint, provider] = i.sku.startsWith('PFY-') ? i.sku.slice(4).split('-').map(Number) : [];
          return { blueprint_id: blueprint, print_provider_id: provider, variant_id: i.externalVariantId, quantity: i.quantity, print_areas: { front: designUrls.get(i.designId) } };
        }),
        shipping_method: 1,
        send_shipping_notification: false,
        address_to: { first_name: first, last_name: rest.join(' ') || first, email: order.email, phone: a.phone, country: a.countryCode, region: a.stateCode, address1: a.address1, address2: a.address2, city: a.city, zip: a.zip },
      });
      await api('POST', `/shops/${shop()}/orders/${res.id}/send_to_production.json`, {});
      return { externalId: res.id };
    },
    async getOrder(order): Promise<PodOrderState> {
      const o = await api<{ id: string; status: string; shipments?: { carrier: string; number: string; url: string; delivered_at?: string }[] }>('GET', `/shops/${shop()}/orders/${order.fulfillment.externalOrderId}.json`);
      const s = o.shipments?.[0];
      const status = s?.delivered_at ? 'delivered' : s ? 'shipped' : o.status === 'canceled' ? 'canceled' : o.status === 'in-production' ? 'in_production' : 'submitted';
      return { externalId: o.id, status, carrier: s?.carrier ?? '', trackingNumber: s?.number ?? '', trackingUrl: cleanUrl(s?.url), rawStatus: o.status };
    },
    async cancelOrder(order) {
      await api('POST', `/shops/${shop()}/orders/${order.fulfillment.externalOrderId}/cancel.json`, {});
    },
  };
}
