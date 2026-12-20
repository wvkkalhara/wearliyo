import { brand } from '@/config/brand.config';
import { productImage } from '@/shared/sampleCatalog';
import { OCCASIONS, SLOTS, type Occasion } from '@/shared/schemas';
import { getMatch, setOccasion, shuffle } from './match';
import { addToBag, getState, selectCloset } from './store';

interface Tool {
  name: string;
  description: string;
  inputSchema: object;
  annotations?: { readOnlyHint?: boolean };
  execute(input: Record<string, unknown>): Promise<{ content: { type: 'text'; text: string }[] }>;
}
interface ModelContext {
  registerTool(tool: Tool, options?: { signal?: AbortSignal }): unknown;
}
const reply = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data) }] });

/** Lets a browser assistant use the site with the person watching. Nothing here can place an order or pay. */
export function registerWebMcp(go: (path: string) => void): void {
  const ctx = (document as Document & { modelContext?: ModelContext }).modelContext ?? (navigator as Navigator & { modelContext?: ModelContext }).modelContext;
  if (!ctx?.registerTool) return;
  const currentOutfit = () => {
    const byId = new Map(selectCloset(getState()).map((p) => [p.id, p.title]));
    return Object.fromEntries(SLOTS.map((s) => [s, byId.get(getMatch().picks[s] ?? '') ?? null]));
  };
  const tools: Tool[] = [
    {
      name: 'search_products',
      description: `Search ${brand.name} garments on sale. Prices are in US dollars.`,
      inputSchema: { type: 'object', properties: { query: { type: 'string' } } },
      annotations: { readOnlyHint: true },
      async execute({ query }) {
        const words = String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
        const hits = getState().products.filter((p) => words.every((w) => `${p.title} ${p.category} ${p.shortSummary} ${p.variants.map((v) => v.color).join(' ')}`.toLowerCase().includes(w)));
        return reply(hits.slice(0, 10).map((p) => ({ slug: p.slug, title: p.title, priceUsd: p.priceUsd, summary: p.shortSummary, options: p.variants.map((v) => ({ color: v.color, size: v.size, inStock: v.inStock })) })));
      },
    },
    {
      name: 'match_outfit',
      description: 'Match an outfit from the closet on this device for an occasion, using local weather, and show it.',
      inputSchema: { type: 'object', properties: { occasion: { type: 'string', enum: [...OCCASIONS] } } },
      async execute({ occasion }) {
        if (OCCASIONS.includes(occasion as Occasion)) setOccasion(occasion as Occasion);
        else shuffle();
        go('/match');
        return reply(currentOutfit());
      },
    },
    {
      name: 'add_to_bag',
      description: 'Put a product in the bag and open it. The person reviews and pays themselves.',
      inputSchema: { type: 'object', properties: { slug: { type: 'string' }, color: { type: 'string' }, size: { type: 'string' } }, required: ['slug', 'color', 'size'] },
      async execute({ slug, color, size }) {
        const same = (a: string, b: unknown) => a.toLowerCase() === String(b ?? '').toLowerCase();
        const p = getState().products.find((x) => x.slug === slug);
        const v = p?.variants.find((x) => same(x.color, color) && same(x.size, size));
        if (!p || !v) return reply({ error: 'No product matches that slug, colour and size.' });
        if (!v.inStock) return reply({ error: 'That size is out of stock.' });
        addToBag({ productId: p.id, variantId: v.id, quantity: 1, slug: p.slug, title: p.title, color: v.color, size: v.size, imageUrl: productImage(p, v.color), priceUsd: v.priceUsd });
        go('/bag');
        return reply({ added: p.title, next: 'The person can review the bag and check out.' });
      },
    },
  ];
  for (const t of tools) {
    try {
      ctx.registerTool(t);
    } catch (e) {
      console.warn('WebMCP tool not registered', t.name, e);
    }
  }
}
