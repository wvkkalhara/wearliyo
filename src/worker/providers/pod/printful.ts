import { brand } from '../../../config/brand.config';
import { money } from '../../../shared/pricing';
import { HttpError, need, type Env } from '../../env';
import type { Blank, BlankDetail, PodOrderState, PodProvider } from './types';

const BASE = 'https://api.printful.com/v2';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface PfOrder {
  id: number;
  external_id: string;
  status: string;
  costs?: { calculation_status: string };
}
interface PfShipment {
  carrier?: string;
  shipment_status?: string;
  delivery_status?: string;
  tracking_number?: string;
  tracking_url?: string;
}
interface PfProduct {
  id: number;
  type: string;
  name: string;
  brand: string | null;
  image: string;
  description: string;
  is_discontinued: boolean;
  colors: { name: string; value: string }[] | null;
  techniques: { key: string; is_default?: boolean }[];
  placements?: { placement: string; technique: string; print_area_width: number; print_area_height: number }[];
}
interface PfVariant {
  id: number;
  size: string;
  color: string | null;
  color_code: string | null;
}

/** Documented Printful order states, mapped to the ones customers see. */
export function mapPrintfulStatus(status: string): PodOrderState['status'] {
  switch (status) {
    case 'draft':
      return 'draft';
    case 'inprocess':
    case 'partial':
      return 'in_production';
    case 'fulfilled':
      return 'shipped';
    case 'canceled':
      return 'canceled';
    case 'failed':
      return 'failed';
    default: // pending, inreview, onhold
      return 'submitted';
  }
}

export function printful(env: Env): PodProvider {
  async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
    const { PRINTFUL_API_KEY } = need(env, 'PRINTFUL_API_KEY');
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(BASE + path, {
        method,
        headers: {
          Authorization: `Bearer ${PRINTFUL_API_KEY}`,
          'Content-Type': 'application/json',
          ...(env.PRINTFUL_STORE_ID ? { 'X-PF-Store-Id': env.PRINTFUL_STORE_ID } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (res.ok) return res.status === 204 ? (undefined as T) : res.json<T>();
      // Leaky bucket: wait for the time Printful gives us, or back off.
      const retryable = res.status === 429 || (res.status >= 500 && method === 'GET');
      if (retryable && attempt < 3) {
        const wait = Number(res.headers.get('Retry-After') ?? res.headers.get('X-Ratelimit-Reset') ?? 0);
        await res.body?.cancel();
        await sleep(Math.min(8000, Math.max(wait * 1000, 400 * 2 ** attempt)));
        continue;
      }
      const err = await res.json<{ detail?: string; title?: string; error?: { message?: string } }>().catch(() => null);
      throw new HttpError(res.status === 404 ? 404 : 502, 'printful_error', `Printful: ${err?.detail ?? err?.error?.message ?? err?.title ?? `request failed (${res.status})`}`, { status: res.status });
    }
  }
  const layer = (url: string) => [{ type: 'file', url }];

  return {
    name: 'printful',
    async listBlanks() {
      const all: PfProduct[] = [];
      for (let offset = 0; offset < 600; offset += 100) {
        const page = await api<{ data: PfProduct[]; paging?: { total: number } }>('GET', `/catalog-products?limit=100&offset=${offset}&techniques=dtg`);
        all.push(...page.data);
        if (all.length >= (page.paging?.total ?? 0)) break;
      }
      return all.filter((p) => !p.is_discontinued).map(toBlank);
    },
    async getBlank(id): Promise<BlankDetail> {
      const pid = encodeURIComponent(id);
      const { data: p } = await api<{ data: PfProduct }>('GET', `/catalog-products/${pid}`);
      const variants: PfVariant[] = [];
      for (let offset = 0; offset < 400; offset += 100) {
        const page = await api<{ data: PfVariant[]; paging: { total: number } }>('GET', `/catalog-products/${pid}/catalog-variants?limit=100&offset=${offset}`);
        variants.push(...page.data);
        if (variants.length >= page.paging.total) break;
      }
      const technique = p.techniques.find((t) => t.is_default)?.key ?? p.techniques[0]?.key ?? 'dtg';
      const area = p.placements?.find((x) => x.technique === technique && x.placement.startsWith('front')) ?? p.placements?.find((x) => x.technique === technique);
      const prices = new Map<number, number>();
      for (let offset = 0; offset < 400; offset += 100) {
        const page = await api<{ data: { variants: { id: number; techniques: { technique_key: string; price: string }[] }[] }; paging?: { total: number } }>(
          'GET',
          `/catalog-products/${pid}/prices?currency=USD&limit=100&offset=${offset}`,
        );
        for (const v of page.data.variants) prices.set(v.id, Number((v.techniques.find((t) => t.technique_key === technique) ?? v.techniques[0])?.price ?? 0));
        if (offset + 100 >= (page.paging?.total ?? 0)) break;
      }
      const sizes = await api<{ data: { size_tables: SizeTable[] } }>('GET', `/catalog-products/${pid}/sizes?unit=cm`).catch(() => null);
      return {
        ...toBlank(p),
        technique,
        placement: area?.placement ?? 'front',
        printArea: { widthIn: area?.print_area_width ?? 12, heightIn: area?.print_area_height ?? 16 },
        composition: /(\d{1,3}% [^\n•<.]+)/.exec(p.description)?.[1]?.trim().slice(0, 150) ?? '',
        gsm: Number(/\((\d{2,4}(?:\.\d+)?)\s*g\/m/.exec(p.description)?.[1] ?? 0),
        // A size with no price for this print method cannot be made with it.
        variants: variants.filter((v) => (prices.get(v.id) ?? 0) > 0).map((v) => ({
          externalVariantId: v.id,
          color: v.color ?? 'Default',
          colorHex: /^#[0-9a-f]{6}$/i.test(v.color_code ?? '') ? v.color_code! : '#888888',
          size: v.size,
          costUsd: prices.get(v.id) ?? 0,
          inStock: true,
        })),
        sizeChart: toSizeChart(sizes?.data.size_tables ?? []),
      };
    },
    async shippingRates(to, items) {
      const { data } = await api<{ data: { shipping: string; shipping_method_name: string; rate: string; currency: string; min_delivery_days?: number; max_delivery_days?: number }[] }>('POST', '/shipping-rates', {
        recipient: { country_code: to.countryCode, ...(to.stateCode ? { state_code: to.stateCode } : {}), ...(to.zip ? { zip: to.zip } : {}) },
        order_items: items.map((i) => ({ source: 'catalog', quantity: i.quantity, catalog_variant_id: i.externalVariantId })),
        currency: 'USD',
      });
      return data
        .filter((r) => r.currency === 'USD')
        .map((r) => ({
          id: r.shipping,
          name: r.shipping_method_name.replace(/\s*\(.*\)\s*$/, '').trim() || 'Standard',
          rateUsd: Number(r.rate),
          minDays: r.min_delivery_days ?? 0,
          maxDays: r.max_delivery_days ?? 0,
        }))
        .sort((a, b) => a.rateUsd - b.rateUsd);
    },
    async createMockups(blankId, variantIds, designUrl, placement, technique) {
      const { data } = await api<{ data: { id: number }[] }>('POST', '/mockup-tasks', {
        // Transparent, so the garment sits on either background and can be used in outfits.
        format: 'png',
        mockup_width_px: 1200,
        products: [{ source: 'catalog', catalog_product_id: Number(blankId), catalog_variant_ids: variantIds, placements: [{ placement, technique, layers: layer(designUrl) }] }],
      });
      const id = data[0]?.id;
      if (!id) throw new HttpError(502, 'printful_error', 'Printful did not start the mockups.');
      return String(id);
    },
    async getMockups(taskId) {
      const { data } = await api<{ data: PfMockupTask[] }>('GET', `/mockup-tasks?id=${encodeURIComponent(taskId)}`);
      return parseMockupTask(data[0]);
    },
    async submitOrder(order, designUrls) {
      // Look the order up by our own id first, so a retry never prints it twice.
      const ref = `/orders/@${order.id}`;
      let existing: PfOrder | null = await api<{ data: PfOrder }>('GET', ref)
        .then((r) => r.data)
        .catch((e) => {
          if (e instanceof HttpError && e.status === 404) return null;
          throw e;
        });
      if (!existing) {
        const a = order.shippingAddress;
        existing = (
          await api<{ data: PfOrder }>('POST', '/orders', {
            external_id: order.id,
            shipping: order.shippingMethod,
            recipient: {
              name: a.name,
              address1: a.address1,
              ...(a.address2 ? { address2: a.address2 } : {}),
              city: a.city,
              ...(a.stateCode ? { state_code: a.stateCode } : {}),
              country_code: a.countryCode,
              zip: a.zip,
              ...(a.phone ? { phone: a.phone } : {}),
              email: order.email,
            },
            order_items: order.items.map((i, n) => ({
              source: 'catalog',
              catalog_variant_id: i.externalVariantId,
              external_id: `${order.id}-${n + 1}`,
              quantity: i.quantity,
              retail_price: money(i.unitPriceUsd),
              name: `${i.title}, ${i.color}, ${i.size}`.slice(0, 120),
              placements: [{ placement: i.placement, technique: i.technique, layers: layer(designUrls.get(i.designId)!) }],
            })),
            customization: { packing_slip: { email: brand.supportEmail, store_name: brand.name, custom_order_id: order.id, message: `Thank you for choosing ${brand.name}.` } },
            retail_costs: { currency: 'USD', shipping: money(order.shippingUsd), discount: money(order.discountUsd) },
          })
        ).data;
      }
      // Test money must never start a real, billed print run. The order waits in Printful as a draft.
      const testMoney = env.PAYMENT_PROVIDER === 'paypal' && env.PAYPAL_ENV !== 'live';
      if (!testMoney && (existing.status === 'draft' || existing.status === 'failed')) {
        // Costs are calculated in the background and an order cannot be confirmed until that is done.
        for (let i = 0; i < 6 && existing.costs?.calculation_status === 'calculating'; i++) {
          await sleep(1500);
          existing = (await api<{ data: PfOrder }>('GET', ref)).data;
        }
        existing = (await api<{ data: PfOrder }>('POST', `${ref}/confirmation`)).data;
      }
      return { externalId: String(existing.id) };
    },
    async getOrder(order) {
      const ref = `/orders/@${order.id}`;
      const { data: o } = await api<{ data: PfOrder }>('GET', ref);
      const { data: ships } = await api<{ data: PfShipment[] }>('GET', `${ref}/shipments`);
      const s = ships.find((x) => x.tracking_number) ?? ships[0];
      return {
        externalId: String(o.id),
        status: s?.delivery_status === 'delivered' ? 'delivered' : s?.shipment_status === 'shipped' ? 'shipped' : mapPrintfulStatus(o.status),
        carrier: s?.carrier ?? '',
        trackingNumber: s?.tracking_number ?? '',
        trackingUrl: cleanUrl(s?.tracking_url),
        rawStatus: o.status,
      };
    },
    async cancelOrder(order) {
      await api('DELETE', `/orders/@${order.id}`);
    },
  };
}

export interface PfMockupTask {
  id: number;
  status: string;
  catalog_variant_mockups?: { catalog_variant_id: number; mockups: { placement: string; display_name: string; mockup_url: string }[] }[];
  failure_reasons?: { detail?: string }[];
}
export function parseMockupTask(task: PfMockupTask | undefined) {
  const status = task?.status === 'completed' ? ('completed' as const) : task?.status === 'failed' ? ('failed' as const) : ('pending' as const);
  return {
    status,
    images: (task?.catalog_variant_mockups ?? []).flatMap((v) => v.mockups.map((m) => ({ externalVariantId: v.catalog_variant_id, url: m.mockup_url, view: m.placement || 'front' }))),
    error: task?.failure_reasons?.[0]?.detail,
  };
}
export const cleanUrl = (u?: string): string => {
  const url = (u ?? '').replace(/[\u200b\s]/g, '');
  return /^https:\/\//.test(url) ? url : '';
};
const toBlank = (p: PfProduct): Blank => ({
  id: String(p.id),
  name: p.name,
  brand: p.brand ?? '',
  kind: p.type,
  image: p.image,
  colors: (p.colors ?? []).map((c) => ({ name: c.name, hex: /^#[0-9a-f]{6}$/i.test(c.value) ? c.value : '#888888' })),
});

interface SizeTable {
  type: string;
  unit: string;
  measurements: { type_label: string; values: { size: string; value?: string; min_value?: string; max_value?: string }[] }[];
}
function toSizeChart(tables: SizeTable[]): BlankDetail['sizeChart'] {
  const t = tables.find((x) => x.type === 'product_measure') ?? tables.find((x) => x.type === 'measure_yourself');
  const factor = t?.unit === 'inches' ? 2.54 : 1;
  const col = (re: RegExp) => t?.measurements.find((m) => re.test(m.type_label))?.values ?? [];
  const num = (v?: { value?: string; max_value?: string }) => Math.round(Number(v?.value ?? v?.max_value ?? 0) * factor);
  const widths = col(/width|chest/i);
  const isFlat = /width/i.test(t?.measurements.find((m) => /width|chest/i.test(m.type_label))?.type_label ?? '');
  const lengths = col(/length/i);
  return widths
    .map((w) => ({ size: w.size, chestCm: num(w) * (isFlat ? 2 : 1), lengthCm: num(lengths.find((l) => l.size === w.size)) }))
    .filter((r) => r.chestCm > 0 && r.lengthCm > 0);
}
