import type { Context } from 'hono';
import { z } from 'zod';
import { brand } from '../config/brand.config';
import { namedColorHex, suggestPairings } from '../shared/colorHarmony';
import { money } from '../shared/pricing';
import { CATEGORIES, type Product } from '../shared/schemas';
import type { AppContext } from './auth';
import { HttpError, isMock } from './env';
import { productMd } from './feeds';
import { rateLimit, readLimited } from './http';
import { activeProducts, productBySlug, publicOrigin, shippingRates } from './services/catalog';

export function searchProducts(products: Product[], q: string, category?: string, maxPrice?: number): Product[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return products.filter((p) => {
    if (category && p.category !== category) return false;
    if (maxPrice !== undefined && p.priceUsd > maxPrice) return false;
    const text = [p.title, p.shortSummary, p.description, p.tags.subCategory, p.fabricSpec.composition, p.tags.fit, ...p.tags.styleVibes, ...p.variants.map((v) => v.color)].join(' ').toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

const Args = {
  search_catalog: z.object({ query: z.string().max(120).default(''), category: z.enum(CATEGORIES).optional(), max_price_usd: z.number().positive().optional() }),
  get_product_details: z.object({ slug: z.string().max(100) }),
  estimate_shipping: z.object({ slug: z.string().max(100), country_code: z.string().regex(/^[A-Z]{2}$/), state_code: z.string().max(10).default(''), zip: z.string().max(20).default(''), quantity: z.number().int().min(1).max(10).default(1) }),
  suggest_color_pairings: z.object({ color: z.string().max(30).describe('A colour name such as navy, or #rrggbb') }),
};
type ToolName = keyof typeof Args;
const DESCRIPTIONS: Record<ToolName, string> = {
  search_catalog: `Search published ${brand.name} garments by words, category and price in USD.`,
  get_product_details: 'Full details for one product: price, variants, fabric, measurements, care, shipping and returns.',
  estimate_shipping: 'Shipping price and delivery estimate for one product to a country.',
  suggest_color_pairings: 'Garment colours that pair well with a given colour, with the reason.',
};

async function run(c: Context<AppContext>, name: ToolName, raw: unknown): Promise<string> {
  const o = publicOrigin(c.env);
  if (name === 'search_catalog') {
    const a = Args.search_catalog.parse(raw);
    const hits = searchProducts(await activeProducts(c.env), a.query, a.category, a.max_price_usd).slice(0, 20);
    return hits.length ? hits.map((p) => `${p.title} (${p.slug}): $${money(p.priceUsd)} USD. ${p.shortSummary} ${o}/shop/${p.slug}`).join('\n') : 'No products match.';
  }
  if (name === 'get_product_details') {
    const p = await productBySlug(c.env, Args.get_product_details.parse(raw).slug);
    if (!p) throw new HttpError(404, 'not_found', 'No published product has that slug.');
    return productMd(o, p);
  }
  if (name === 'estimate_shipping') {
    const a = Args.estimate_shipping.parse(raw);
    const p = await productBySlug(c.env, a.slug);
    const v = p?.variants.find((x) => x.inStock);
    if (!v) throw new HttpError(404, 'not_found', 'That product is not available.');
    const rates = await shippingRates(c.env, { countryCode: a.country_code, stateCode: a.state_code, zip: a.zip }, [{ externalVariantId: v.externalVariantId, quantity: a.quantity }]);
    return rates.map((r) => `${r.name}: $${money(r.rateUsd)} USD, about ${r.minDays} to ${r.maxDays} days after printing`).join('\n');
  }
  const { color } = Args.suggest_color_pairings.parse(raw);
  const hex = /^#[0-9a-f]{6}$/i.test(color) ? color : namedColorHex(color);
  if (!hex) throw new HttpError(422, 'unknown_color', 'Use #rrggbb or a common colour name such as navy, olive or rust.');
  return suggestPairings(hex).map((s) => `${s.name} (${s.hex}): ${s.harmony}. ${s.reason}`).join('\n');
}

/** Stateless Model Context Protocol endpoint. Every tool is read-only: buying always needs a person in a browser. */
export async function handleMcp(c: Context<AppContext>): Promise<Response> {
  await rateLimit(c, 'mcp', 60);
  let msg: { jsonrpc?: string; id?: string | number | null; method?: string; params?: { name?: string; arguments?: unknown; protocolVersion?: string } };
  try {
    msg = JSON.parse(new TextDecoder().decode(await readLimited(c.req.raw, 16 * 1024)));
  } catch (e) {
    if (e instanceof HttpError) throw e;
    return c.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400);
  }
  const id = msg?.id ?? null;
  const ok = (result: unknown) => c.json({ jsonrpc: '2.0', id, result });
  const fail = (code: number, message: string) => c.json({ jsonrpc: '2.0', id, error: { code, message } });
  if (!msg || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(-32600, 'Invalid request');
  if (msg.method.startsWith('notifications/')) return c.body(null, 202);
  switch (msg.method) {
    case 'initialize': {
      const known = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'];
      const asked = msg.params?.protocolVersion ?? '';
      return ok({
        protocolVersion: known.includes(asked) ? asked : '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: `${brand.name.toLowerCase()}-catalog`, version: '1.0.0' },
        instructions: isMock(c.env) ? 'Preview site: products are samples and cannot be bought.' : 'Read-only catalogue tools. To buy, send the person to the product page.',
      });
    }
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({
        tools: (Object.keys(Args) as ToolName[]).map((name) => {
          const { $schema: _s, ...inputSchema } = z.toJSONSchema(Args[name], { io: 'input' }) as Record<string, unknown>;
          return { name, description: DESCRIPTIONS[name], inputSchema, annotations: { readOnlyHint: true, destructiveHint: false } };
        }),
      });
    case 'tools/call': {
      const name = msg.params?.name as ToolName;
      if (!Object.hasOwn(Args, name ?? '')) return fail(-32602, 'Unknown tool');
      try {
        return ok({ content: [{ type: 'text', text: await run(c, name, msg.params?.arguments ?? {}) }] });
      } catch (e) {
        const text = e instanceof z.ZodError ? `Invalid arguments: ${e.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}` : e instanceof HttpError ? e.message : 'The tool failed.';
        if (!(e instanceof z.ZodError) && !(e instanceof HttpError)) console.error('mcp tool', name, e);
        return ok({ isError: true, content: [{ type: 'text', text }] });
      }
    }
    default:
      return fail(-32601, 'Method not found');
  }
}
