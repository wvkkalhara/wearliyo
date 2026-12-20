import type { Context } from 'hono';
import { brand } from '../config/brand.config';
import { guides, type Section } from '../config/guides';
import { legalPages } from '../config/legal';
import { money } from '../shared/pricing';
import { toPublicProduct } from '../shared/sampleCatalog';
import type { Product } from '../shared/schemas';
import type { AppContext } from './auth';
import type { Env } from './env';
import { articleMd, guidesMd, productMd, shopMd, xml } from './feeds';
import { activeProducts, productBySlug, publicOrigin } from './services/catalog';

interface Page {
  status: number;
  title: string;
  description: string;
  path: string;
  image: string;
  type: 'website' | 'product' | 'article';
  schema: object[];
  /** Readable copy for crawlers that do not run scripts. */
  html: string;
  extra?: [string, string][];
  data?: unknown;
  noindex?: boolean;
}

const org = (o: string) => ({
  '@type': 'Organization',
  '@id': `${o}/#org`,
  name: brand.name,
  url: o,
  logo: `${o}/icons/icon-512.png`,
  email: brand.supportEmail,
  ...(brand.socialLinks.length ? { sameAs: brand.socialLinks } : {}),
});
const crumbs = (o: string, ...items: [string, string][]) => ({
  '@type': 'BreadcrumbList',
  itemListElement: [['Home', '/'] as [string, string], ...items].map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: o + path })),
});
const sectionsHtml = (s: Section[]) =>
  s.map((x) => `<h2>${xml(x.heading)}</h2>${x.body.map((b) => `<p>${xml(b)}</p>`).join('')}${x.list ? `<ul>${x.list.map((l) => `<li>${xml(l)}</li>`).join('')}</ul>` : ''}`).join('');

export function productSchema(o: string, p: Product) {
  const abs = (u: string) => (u.startsWith('/') ? o + u : u);
  const url = `${o}/shop/${p.slug}`;
  const days = (minValue: number, maxValue: number) => ({ '@type': 'QuantitativeValue', minValue, maxValue, unitCode: 'DAY' });
  const policy = {
    '@type': 'MerchantReturnPolicy',
    applicableCountry: brand.shippingCountries,
    // Made to order: only faulty, misprinted or wrong items are accepted back, at no cost to the buyer.
    returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted',
    itemDefectReturnFees: 'https://schema.org/FreeReturn',
    merchantReturnLink: `${o}/legal/returns`,
  };
  const shipping = {
    '@type': 'OfferShippingDetails',
    shippingDestination: { '@type': 'DefinedRegion', addressCountry: brand.shippingCountries },
    deliveryTime: { '@type': 'ShippingDeliveryTime', handlingTime: days(brand.handlingDays.min, brand.handlingDays.max), transitTime: days(3, 20) },
  };
  const base = {
    name: p.title,
    image: p.mockupUrls.map(abs),
    description: p.description || p.shortSummary,
    brand: { '@type': 'Brand', name: brand.name },
    material: p.fabricSpec.composition || p.tags.materialGuess,
  };
  return {
    '@type': 'ProductGroup',
    '@id': `${url}#product`,
    ...base,
    url,
    productGroupID: p.id,
    variesBy: ['https://schema.org/color', 'https://schema.org/size'],
    hasVariant: p.variants.map((v) => ({
      '@type': 'Product',
      ...base,
      name: `${p.title}, ${v.color}, ${v.size}`,
      sku: v.sku,
      color: v.color,
      size: v.size,
      offers: {
        '@type': 'Offer',
        url,
        price: money(v.priceUsd),
        priceCurrency: 'USD',
        itemCondition: 'https://schema.org/NewCondition',
        availability: v.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        seller: { '@id': `${o}/#org` },
        shippingDetails: shipping,
        hasMerchantReturnPolicy: policy,
      },
    })),
  };
}

async function describe(env: Env, path: string, o: string): Promise<Page> {
  const base = { status: 200, path, image: `${o}/og.jpg`, type: 'website' as const };
  if (path === '/') {
    const products = await activeProducts(env);
    return {
      ...base,
      title: `${brand.name}: ${brand.tagline}`,
      description: brand.description,
      schema: [
        org(o),
        { '@type': 'WebSite', '@id': `${o}/#site`, name: brand.name, url: o, publisher: { '@id': `${o}/#org` }, potentialAction: { '@type': 'SearchAction', target: { '@type': 'EntryPoint', urlTemplate: `${o}/shop?q={search_term_string}` }, 'query-input': 'required name=search_term_string' } },
        { '@type': 'WebApplication', name: brand.name, url: o, applicationCategory: 'LifestyleApplication', operatingSystem: 'Any', description: brand.description, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } },
      ],
      html: `<h1>${xml(brand.tagline)}</h1><p>${xml(brand.description)}</p><h2>Store</h2><ul>${products.map((p) => `<li><a href="/shop/${p.slug}">${xml(p.title)}</a>, $${money(p.priceUsd)}</li>`).join('')}</ul><h2>Guides</h2><ul>${guides.map((g) => `<li><a href="/guides/${g.slug}">${xml(g.title)}</a></li>`).join('')}</ul>`,
    };
  }
  if (path === '/shop') {
    const products = await activeProducts(env);
    const description = 'Original designs printed to order on heavyweight cotton, fleece and canvas. See how each piece works with clothes you already own.';
    return {
      ...base,
      title: `Shop original designs | ${brand.name}`,
      description,
      schema: [
        org(o),
        { '@type': 'CollectionPage', name: `${brand.name} store`, url: `${o}/shop`, description, mainEntity: { '@type': 'ItemList', numberOfItems: products.length, itemListElement: products.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${o}/shop/${p.slug}`, name: p.title })) } },
        crumbs(o, ['Shop', '/shop']),
      ],
      html: `<h1>Shop</h1><ul>${products.map((p) => `<li><a href="/shop/${p.slug}">${xml(p.title)}</a>, $${money(p.priceUsd)}. ${xml(p.shortSummary)}</li>`).join('')}</ul>`,
      data: { products: products.map(toPublicProduct) },
    };
  }
  const shop = /^\/shop\/([^/]+)$/.exec(path);
  const p = shop ? await productBySlug(env, shop[1]!) : null;
  if (p) {
    const colors = [...new Set(p.variants.map((v) => v.color))];
    const sizes = [...new Set(p.variants.map((v) => v.size))];
    const image = p.mockupUrls[0]?.startsWith('/') ? o + p.mockupUrls[0] : (p.mockupUrls[0] ?? base.image);
    return {
      ...base,
      type: 'product',
      image,
      title: `${p.seoTitle || p.title} | ${brand.name}`,
      description: p.seoDescription || p.shortSummary,
      schema: [
        org(o),
        productSchema(o, p),
        crumbs(o, ['Shop', '/shop'], [p.title, path]),
        ...(p.faqs.length ? [{ '@type': 'FAQPage', mainEntity: p.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }] : []),
      ],
      extra: [
        ['product:price:amount', money(p.priceUsd)],
        ['product:price:currency', 'USD'],
        ['product:availability', p.variants.some((v) => v.inStock) ? 'in stock' : 'out of stock'],
      ],
      html: `<h1>${xml(p.title)}</h1><p>$${money(p.priceUsd)} USD</p><img src="${xml(image)}" alt="${xml(p.mockupAlts[0] ?? p.title)}" width="800" height="1000"><p>${xml(p.description)}</p><p>Fabric: ${xml(p.fabricSpec.composition)}${p.fabricSpec.gsm ? `, ${p.fabricSpec.gsm} gsm` : ''}</p><p>Colours: ${xml(colors.join(', '))}</p><p>Sizes: ${xml(sizes.join(', '))}</p>${p.sizeChart.length ? `<table><tr><th>Size</th><th>Chest (cm)</th><th>Length (cm)</th></tr>${p.sizeChart.map((r) => `<tr><td>${xml(r.size)}</td><td>${r.chestCm}</td><td>${r.lengthCm}</td></tr>`).join('')}</table>` : ''}${p.faqs.map((f) => `<h2>${xml(f.q)}</h2><p>${xml(f.a)}</p>`).join('')}`,
      data: { product: toPublicProduct(p) },
    };
  }
  if (path === '/guides') {
    return {
      ...base,
      title: `Wardrobe guides | ${brand.name}`,
      description: 'Short, practical guides to capsule wardrobes, pairing colours, fabric weight and looking after printed clothes.',
      schema: [org(o), crumbs(o, ['Guides', '/guides'])],
      html: `<h1>Guides</h1><ul>${guides.map((g) => `<li><a href="/guides/${g.slug}">${xml(g.title)}</a>. ${xml(g.description)}</li>`).join('')}</ul>`,
    };
  }
  const g = guides.find((x) => path === `/guides/${x.slug}`);
  if (g) {
    return {
      ...base,
      type: 'article',
      image: o + g.image,
      title: `${g.title} | ${brand.name}`,
      description: g.description,
      schema: [
        org(o),
        { '@type': 'Article', headline: g.title, description: g.description, image: o + g.image, datePublished: g.published, dateModified: g.updated, author: { '@id': `${o}/#org` }, publisher: { '@id': `${o}/#org` }, mainEntityOfPage: o + path },
        crumbs(o, ['Guides', '/guides'], [g.title, path]),
      ],
      html: `<article><h1>${xml(g.title)}</h1><p>${xml(g.description)}</p>${sectionsHtml(g.sections)}</article>`,
    };
  }
  const l = legalPages.find((x) => path === `/legal/${x.slug}`);
  if (l) {
    return { ...base, title: `${l.title} | ${brand.name}`, description: l.description, schema: [org(o), crumbs(o, [l.title, path])], html: `<h1>${xml(l.title)}</h1>${sectionsHtml(l.sections)}` };
  }
  return { ...base, status: 404, title: `Page not found | ${brand.name}`, description: 'This page does not exist.', schema: [], html: '<h1>Page not found</h1><p><a href="/shop">Go to the store</a></p>', noindex: true };
}

/** Markdown for agents: /shop/name.md, /guides/name.md, or Accept: text/markdown on any public page. */
async function markdown(env: Env, path: string, o: string): Promise<string | null> {
  if (path === '/shop') return shopMd(o, await activeProducts(env));
  if (path === '/guides') return guidesMd(o);
  const shop = /^\/shop\/([^/]+)$/.exec(path);
  if (shop) {
    const p = await productBySlug(env, shop[1]!);
    return p ? productMd(o, p) : null;
  }
  const g = guides.find((x) => path === `/guides/${x.slug}`) ?? legalPages.find((x) => path === `/legal/${x.slug}`);
  return g ? articleMd(g) : null;
}

/** "<" is escaped so product text can never close the script element. */
const safeJson = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

export async function renderPage(c: Context<AppContext>): Promise<Response> {
  const url = new URL(c.req.url);
  const o = publicOrigin(c.env);
  let path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : '/';

  const asMd = path.endsWith('.md');
  if (asMd) path = path.slice(0, -3);
  if (asMd || (path !== '/' && (c.req.header('Accept') ?? '').includes('text/markdown'))) {
    const md = await markdown(c.env, path, o);
    return new Response(md ?? '# Not found\n', {
      status: md ? 200 : 404,
      headers: { 'Content-Type': 'text/markdown; charset=utf-8', Vary: 'Accept', 'Cache-Control': 'public, max-age=300', Link: `<${o}${path}>; rel="canonical"` },
    });
  }

  const page = await describe(c.env, path, o);
  const shell = await c.env.ASSETS.fetch(new Request(`${url.origin}/`, { headers: { Accept: 'text/html' } }));
  const meta = (attr: 'name' | 'property', key: string, content: string) => `<meta ${attr}="${key}" content="${xml(content)}">`;
  const head = [
    meta('name', 'description', page.description),
    page.noindex ? meta('name', 'robots', 'noindex') : `<link rel="canonical" href="${xml(o + page.path)}">`,
    meta('property', 'og:site_name', brand.name),
    meta('property', 'og:title', page.title),
    meta('property', 'og:description', page.description),
    meta('property', 'og:type', page.type),
    meta('property', 'og:url', o + page.path),
    meta('property', 'og:image', page.image),
    ...(page.extra ?? []).map(([k, v]) => meta('property', k, v)),
    meta('name', 'twitter:card', 'summary_large_image'),
    meta('name', 'twitter:title', page.title),
    meta('name', 'twitter:description', page.description),
    meta('name', 'twitter:image', page.image),
    page.type === 'website' ? '' : `<link rel="alternate" type="text/markdown" href="${xml(o + page.path)}.md">`,
    page.schema.length ? `<script type="application/ld+json">${safeJson({ '@context': 'https://schema.org', '@graph': page.schema })}</script>` : '',
    page.data ? `<script type="application/json" id="edge-data">${safeJson(page.data)}</script>` : '',
  ].join('');

  const res = new HTMLRewriter()
    .on('title', { element: (e) => void e.setInnerContent(page.title) })
    .on('meta[name="description"]', { element: (e) => void e.remove() })
    .on('head', { element: (e) => void e.append(head, { html: true }) })
    .on('body', { element: (e) => void e.append(`<noscript><main class="noscript">${page.html}</main></noscript>`, { html: true }) })
    .transform(shell);
  const out = new Response(res.body, { status: page.status, headers: res.headers });
  out.headers.set('Content-Type', 'text/html; charset=utf-8');
  out.headers.set('Cache-Control', page.status === 200 ? 'public, max-age=0, must-revalidate' : 'no-store');
  out.headers.set('Vary', 'Accept');
  out.headers.delete('ETag');
  return out;
}
