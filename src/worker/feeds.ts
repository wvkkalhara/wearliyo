import { brand } from '../config/brand.config';
import { guides, type Section } from '../config/guides';
import { legalPages } from '../config/legal';
import { money } from '../shared/pricing';
import { productImage, slugify } from '../shared/sampleCatalog';
import type { Product } from '../shared/schemas';

export const xml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const abs = (origin: string, url: string) => (url.startsWith('/') ? origin + url : url);
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const uniq = <T>(a: T[]) => [...new Set(a)];
const priceRange = (p: Product) => {
  const all = p.variants.map((v) => v.priceUsd);
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  return lo === hi ? `$${money(lo)}` : `$${money(lo)} to $${money(hi)}`;
};

export function sitemap(origin: string, products: Product[]): string {
  const newest = products.length ? day(Math.max(...products.map((p) => p.updatedAt))) : guides[0]!.updated;
  const rows: { loc: string; lastmod: string; image?: string }[] = [
    { loc: '/', lastmod: newest },
    { loc: '/shop', lastmod: newest },
    ...uniq(products.map((p) => p.category)).map((c) => ({ loc: `/shop?category=${c}`, lastmod: newest })),
    ...products.map((p) => ({ loc: `/shop/${p.slug}`, lastmod: day(p.updatedAt), image: p.mockupUrls[0] })),
    { loc: '/guides', lastmod: guides.map((g) => g.updated).sort().at(-1)! },
    ...guides.map((g) => ({ loc: `/guides/${g.slug}`, lastmod: g.updated })),
    ...legalPages.map((l) => ({ loc: `/legal/${l.slug}`, lastmod: l.updated })),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${rows.map((r) => `<url><loc>${xml(origin + r.loc)}</loc><lastmod>${r.lastmod}</lastmod>${r.image ? `<image:image><image:loc>${xml(abs(origin, r.image))}</image:loc></image:image>` : ''}</url>`).join('\n')}
</urlset>`;
}

export function robots(origin: string): string {
  const rules = `Allow: /
Disallow: /api/
Disallow: /admin
Disallow: /account
Disallow: /bag
Disallow: /checkout
Disallow: /wardrobe
Disallow: /orders`;
  const bots = ['*', 'Googlebot', 'Bingbot', 'OAI-SearchBot', 'GPTBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended', 'Applebot'];
  return `${bots.map((b) => `User-agent: ${b}`).join('\n')}\n${rules}\n\nSitemap: ${origin}/sitemap.xml\n`;
}

const countries = () => {
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  return brand.shippingCountries.map((c) => names.of(c) ?? c).join(', ');
};
const sectionMd = (s: Section) => `## ${s.heading}\n\n${s.body.join('\n\n')}${s.list ? `\n\n${s.list.map((l) => `- ${l}`).join('\n')}` : ''}`;
export const articleMd = (a: { title: string; description: string; updated: string; sections: Section[] }) => `# ${a.title}\n\n${a.description}\n\nUpdated ${a.updated}\n\n${a.sections.map(sectionMd).join('\n\n')}\n`;

export function productMd(origin: string, p: Product): string {
  const colors = uniq(p.variants.map((v) => v.color));
  const sizes = uniq(p.variants.map((v) => v.size));
  const inStock = p.variants.filter((v) => v.inStock).length;
  return `# ${p.title}

${p.shortSummary}

- Price: ${priceRange(p)} USD
- Buy: ${origin}/shop/${p.slug}
- Availability: ${inStock ? `${inStock} of ${p.variants.length} variants available, made to order` : 'Out of stock'}
- Colours: ${colors.join(', ')}
- Sizes: ${sizes.join(', ')}
- Fabric: ${[p.fabricSpec.composition, p.fabricSpec.gsm ? `${p.fabricSpec.gsm} gsm` : ''].filter(Boolean).join(', ') || 'See product page'}
- Fit: ${p.tags.fit}
- Comfortable range: ${p.tags.tempRangeC.min} to ${p.tags.tempRangeC.max}°C
- Image: ${abs(origin, p.mockupUrls[0] ?? '')}

${p.description}

${p.sizeChart.length ? `## Measurements\n\n| Size | Chest (cm) | Length (cm) |\n| --- | --- | --- |\n${p.sizeChart.map((r) => `| ${r.size} | ${r.chestCm} | ${r.lengthCm} |`).join('\n')}\n\n` : ''}## Care

${p.careInstructions.map((c) => `- ${c}`).join('\n')}

## Shipping and returns

Printed after you order, usually in ${brand.handlingDays.min} to ${brand.handlingDays.max} business days. Ships to ${countries()}. Shipping is calculated for the address at checkout.
Damaged, misprinted or wrong items are replaced or refunded within ${brand.returnPolicyDays} days of delivery. Made to order, so size and change-of-mind returns are not usually accepted. Local consumer rights still apply.

${p.faqs.length ? `## Questions\n\n${p.faqs.map((f) => `### ${f.q}\n\n${f.a}`).join('\n\n')}\n` : ''}`;
}
export function shopMd(origin: string, products: Product[]): string {
  return `# ${brand.name} store\n\nOriginal designs, printed to order. Prices in USD.\n\n${products.map((p) => `- [${p.title}](${origin}/shop/${p.slug}.md): ${priceRange(p)}. ${p.shortSummary}`).join('\n') || 'No products are published yet.'}\n`;
}
export const guidesMd = (origin: string) => `# ${brand.name} guides\n\n${guides.map((g) => `- [${g.title}](${origin}/guides/${g.slug}.md): ${g.description}`).join('\n')}\n`;

export function llms(origin: string, products: Product[], full: boolean, sandbox: boolean): string {
  const head = `# ${brand.name}

> ${brand.description}
${sandbox ? '\nThis is a preview site. The products listed are samples and cannot be bought yet.\n' : ''}
- Every garment is printed to order by a print partner. There is no warehouse stock.
- Prices are charged in USD.
- Ships to: ${countries()}
- Returns: damaged, misprinted or wrong items are replaced or refunded within ${brand.returnPolicyDays} days. Size and change-of-mind returns are not usually accepted, subject to local law.
- The wardrobe and outfit matcher are free and work offline after the first visit.

## Machine-readable data

- [Product feed, JSON](${origin}/feeds/products.json)
- [Google Merchant feed, XML](${origin}/feeds/google-merchant.xml)
- [MCP endpoint](${origin}/api/mcp): read-only tools for catalogue search, product details, shipping estimates and colour pairing
- Add .md to any product or guide address for a Markdown version
`;
  if (!full) {
    return `${head}
## Products

${products.map((p) => `- [${p.title}](${origin}/shop/${p.slug}.md): ${priceRange(p)}, ${p.fabricSpec.composition}${p.fabricSpec.gsm ? `, ${p.fabricSpec.gsm} gsm` : ''}, sizes ${uniq(p.variants.map((v) => v.size)).join(' ')}`).join('\n')}

## Guides

${guides.map((g) => `- [${g.title}](${origin}/guides/${g.slug}.md): ${g.description}`).join('\n')}

## Policies

${legalPages.map((l) => `- [${l.title}](${origin}/legal/${l.slug}): ${l.description}`).join('\n')}
`;
  }
  const down = (md: string) => md.replace(/^(#+) /gm, '#$1 ');
  return `${head}\n# Products\n\n${products.map((p) => down(productMd(origin, p))).join('\n\n')}\n\n# Guides\n\n${guides.map((g) => down(articleMd(g))).join('\n\n')}\n\n# Policies\n\n${legalPages.map((l) => down(articleMd(l))).join('\n\n')}`;
}

const GOOGLE_CATEGORY: Record<Product['category'], string> = {
  top: '212',
  bottom: '204',
  onepiece: '2271',
  outerwear: '203',
  shoes: '187',
  accessory: '167',
};
export function merchantFeed(origin: string, products: Product[]): string {
  const items = products.flatMap((p) =>
    p.variants.map((v) => {
      const t = (k: string, val: string) => `<g:${k}>${xml(val)}</g:${k}>`;
      return `<item>
${t('id', v.sku)}${t('item_group_id', p.id)}${t('title', `${p.title}, ${v.color}, ${v.size}`.slice(0, 150))}${t('description', p.description)}
${t('link', `${origin}/shop/${p.slug}?color=${slugify(v.color)}&size=${slugify(v.size)}`)}${t('image_link', abs(origin, productImage(p, v.color, false)))}
${t('availability', v.inStock ? 'in_stock' : 'out_of_stock')}${t('price', `${money(v.priceUsd)} USD`)}${t('brand', brand.name)}${t('condition', 'new')}${t('mpn', v.sku)}${t('identifier_exists', 'false')}
${t('material', p.tags.materialGuess || p.fabricSpec.composition)}${t('color', v.color)}${t('size', v.size)}${t('gender', 'unisex')}${t('age_group', 'adult')}${t('google_product_category', GOOGLE_CATEGORY[p.category])}
${t('min_handling_time', String(brand.handlingDays.min))}${t('max_handling_time', String(brand.handlingDays.max))}
</item>`;
    }),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>
<title>${xml(brand.name)}</title><link>${xml(origin)}</link><description>${xml(brand.description)}</description>
${items.join('\n')}
</channel></rss>`;
}
export function jsonFeed(origin: string, products: Product[], sandbox: boolean) {
  return {
    brand: brand.name,
    currency: 'USD',
    sandbox,
    updatedAt: products.length ? new Date(Math.max(...products.map((p) => p.updatedAt))).toISOString() : null,
    shippingCountries: brand.shippingCountries,
    returnPolicy: `${origin}/legal/returns`,
    products: products.map((p) => ({
      id: p.id,
      title: p.title,
      summary: p.shortSummary,
      url: `${origin}/shop/${p.slug}`,
      markdown: `${origin}/shop/${p.slug}.md`,
      category: p.category,
      fabric: p.fabricSpec,
      fit: p.tags.fit,
      images: p.mockupUrls.map((u, i) => ({ url: abs(origin, u), alt: p.mockupAlts[i] ?? p.title })),
      variants: p.variants.map((v) => ({ sku: v.sku, color: v.color, colorHex: v.colorHex, size: v.size, price: money(v.priceUsd), available: v.inStock })),
    })),
  };
}

export function manifest() {
  const icon = (file: string, size: number, purpose: string) => ({ src: `/icons/${file}-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose });
  const cut = (name: string, url: string) => ({ name, url, icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] });
  return {
    id: '/',
    name: `${brand.name}: ${brand.tagline}`,
    short_name: brand.name,
    description: brand.description,
    start_url: '/match?source=pwa',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    theme_color: brand.theme.canvas,
    background_color: brand.theme.canvas,
    categories: ['lifestyle', 'shopping'],
    icons: [192, 512].flatMap((s) => [icon('icon', s, 'any'), icon('maskable', s, 'maskable'), icon('mono', s, 'monochrome')]),
    shortcuts: [cut('Quick Add Photo', '/wardrobe?add=1'), cut('Match Today', '/match'), cut('Shop Drops', '/shop')],
    share_target: { action: '/share-target', method: 'POST', enctype: 'multipart/form-data', params: { title: 'title', files: [{ name: 'photos', accept: ['image/*'] }] } },
  };
}
export const securityTxt = (origin: string) => `Contact: ${brand.securityContact}\nExpires: ${brand.securityExpires}\nPreferred-Languages: en\nCanonical: ${origin}/.well-known/security.txt\n`;
