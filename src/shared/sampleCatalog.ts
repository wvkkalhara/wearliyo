import { colorName, neutralityOf } from './colorHarmony';
import type { Matchable } from './matching';
import { GarmentTagsSchema, ProductSchema, type Product, type PublicProduct, type Suits, type Variant } from './schemas';
import data from './samples.json';

type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export function seasonsFor(min: number, max: number): Season[] {
  const ranges: [Season, number, number][] = [
    ['winter', -5, 9],
    ['spring', 9, 20],
    ['summer', 20, 34],
    ['autumn', 8, 19],
  ];
  return ranges.filter(([, lo, hi]) => min < hi - 2 && max > lo + 2).map(([s]) => s);
}

/** The wearer's own kind first, then pieces for anyone, then the rest. Order inside each group is kept. */
export function suitedFirst<T>(list: readonly T[], wearer: Suits, suits: (x: T) => Suits): T[] {
  if (wearer === 'any') return [...list];
  const place = (x: T) => (suits(x) === wearer ? 0 : suits(x) === 'any' ? 1 : 2);
  return [...list].sort((a, b) => place(a) - place(b));
}

export const starterImage = (id: string) => `/samples/starter/${id}.webp`;
export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Built-in pieces so a first visit can try matching before uploading anything. */
export const starterPieces: Matchable[] = data.starter.map((s) => ({
  ...GarmentTagsSchema.parse({
    title: s.title,
    category: s.category,
    subCategory: s.sub,
    hexColors: [s.hex, ...('hex2' in s && s.hex2 ? [s.hex2] : [])],
    primaryColors: [colorName(s.hex)],
    neutrality: neutralityOf([s.hex]),
    pattern: ('pattern' in s && s.pattern) || 'solid',
    fit: s.fit,
    materialGuess: s.material,
    formality: s.formality,
    seasons: seasonsFor(s.min, s.max),
    tempRangeC: { min: s.min, max: s.max },
    styleVibes: s.vibes,
    confidence: 1,
  }),
  id: s.id,
  source: 'sample',
}));

const starterSuits = new Map(data.starter.map((s) => [s.id, ('suits' in s ? s.suits : 'any') as Suits]));
const suitsOf = (p: Matchable): Suits => starterSuits.get(p.id) ?? 'any';
/** Starter clothes for one wearer, theirs first. */
export const startersFor = (wearer: Suits): Matchable[] =>
  suitedFirst(starterPieces, wearer, suitsOf)
    .filter((p) => wearer === 'any' || suitsOf(p) === 'any' || suitsOf(p) === wearer)
    .map((p) => (wearer !== 'any' && suitsOf(p) === wearer ? { ...p, favoured: true } : p));

export const SIZES = ['S', 'M', 'L', 'XL', '2XL'];
const CHEST = [104, 112, 120, 128, 136];
const LENGTH = [68, 71, 74, 77, 80];

/** Sandbox-only catalogue. Live mode starts empty and fills from the studio. */
export function sampleProducts(): Product[] {
  return data.store.map((s, index) => {
    const oneSize = s.category === 'accessory';
    const sizes = oneSize ? ['One size'] : SIZES;
    const base = s.slug;
    const variants: Variant[] = s.colors.flatMap(([color, hex], ci) =>
      sizes.map((size, si) => ({
        id: `${slugify(color!)}-${slugify(size)}`.padEnd(4, 'x'),
        sku: `LY-${s.id.slice(4).toUpperCase()}-${slugify(color!).toUpperCase()}-${slugify(size).toUpperCase()}`,
        externalVariantId: 900000 + index * 100 + ci * 10 + si,
        color: color!,
        colorHex: hex!,
        size,
        priceUsd: s.price + (size === '2XL' ? 3 : 0),
        costUsd: s.cost,
        inStock: true,
      })),
    );
    const published = Date.UTC(2026, 10, 2 + index * 4);
    return ProductSchema.parse({
      id: s.id,
      slug: s.slug,
      title: s.title,
      shortSummary: s.short,
      description: s.desc,
      status: 'active',
      category: s.category,
      designId: `dsg-${s.motif}`,
      provider: 'printful',
      externalProductId: `sample-${s.draw}`,
      technique: s.draw === 'cap' ? 'embroidery' : 'dtg',
      priceUsd: s.price,
      variants,
      mockupUrls: s.colors.map(([color]) => `/samples/store/liyo-${base}-${slugify(color!)}-front.webp`),
      mockupAlts: s.colors.map(([color]) => `${s.title} in ${color!.toLowerCase()} ${s.material.toLowerCase()}, ${s.fit} fit, front view`),
      cutoutUrl: `/samples/store/liyo-${base}-${slugify(s.colors[0]![0]!)}-cutout.webp`,
      suits: s.suits,
      tags: {
        title: s.title,
        category: s.category,
        subCategory: s.sub,
        hexColors: [s.colors[0]![1]!],
        primaryColors: [colorName(s.colors[0]![1]!)],
        neutrality: neutralityOf([s.colors[0]![1]!]),
        pattern: 'graphic',
        fit: s.fit,
        materialGuess: s.material,
        formality: s.formality,
        seasons: seasonsFor(s.min, s.max),
        tempRangeC: { min: s.min, max: s.max },
        styleVibes: s.vibes,
        confidence: 1,
      },
      fabricSpec: { composition: s.composition, gsm: s.gsm, notes: '' },
      sizeChart: oneSize ? [] : SIZES.map((size, i) => ({ size, chestCm: CHEST[i]!, lengthCm: LENGTH[i]! })),
      careInstructions:
        s.category === 'accessory'
          ? ['Spot clean with cold water', 'Do not tumble dry']
          : ['Machine wash cold, inside out', 'Hang to dry', 'Iron on the reverse, never on the print'],
      seoTitle: s.seoTitle,
      seoDescription: s.seoDescription,
      faqs: [
        { q: 'When will it ship?', a: 'Each piece is printed after you order. Production usually takes 2 to 5 business days, then shipping time depends on your country. Checkout shows the delivery estimate for your address.' },
        ...(oneSize ? [] : [{ q: 'How does it fit?', a: `It has a ${s.fit} fit. Compare the chest and length in the size chart with a piece you already own, laid flat.` }]),
        { q: 'Can I return it?', a: 'If it arrives damaged, misprinted or wrong, we replace it or refund you within 30 days of delivery. Pieces are made to order, so we cannot usually take returns for size or change of mind. Your local consumer rights still apply.' },
      ],
      publishedAt: published,
      updatedAt: published,
    });
  });
}

export function toPublicProduct(p: Product): PublicProduct {
  const { designId: _d, externalProductId: _e, mockupTaskId: _m, variants, ...rest } = p;
  return { ...rest, variants: variants.map(({ costUsd: _c, externalVariantId: _x, ...v }) => v) };
}
export const productToMatchable = (p: Pick<PublicProduct, 'id' | 'tags'>): Matchable => ({ ...p.tags, id: p.id, source: 'store' });

/** Picks the image for a colour. Transparent cutouts are used where they exist, so the pad shows through. */
export function productImage(p: Pick<PublicProduct, 'mockupUrls' | 'cutoutUrl'>, color?: string, cutout = true): string {
  const url = (color && p.mockupUrls.find((u) => u.includes(`-${slugify(color)}-`))) || p.mockupUrls[0] || p.cutoutUrl;
  return cutout && p.cutoutUrl.includes('-cutout.') && url.endsWith('-front.webp') ? url.replace(/-front\.webp$/, '-cutout.webp') : url;
}
