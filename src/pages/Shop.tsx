import { SlidersHorizontal } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PadToggle } from '@/components/Garment';
import { CATEGORY_NAMES } from '@/components/ItemEditor';
import { colorsOf, ProductCard } from '@/components/ProductCard';
import { Choices, Empty, IconButton, Loading, Sheet, useDesktop, usePage } from '@/components/ui';
import { selectCloset, setPrefs, useApp } from '@/lib/store';
import { brand, type DisplayCurrency } from '@/config/brand.config';
import { completeTheLook } from '@/shared/matching';
import { productToMatchable, suitedFirst } from '@/shared/sampleCatalog';
import { CATEGORIES, type Category, type PublicProduct } from '@/shared/schemas';

type Sort = 'you' | 'new' | 'low' | 'high' | 'closet';
const SORTS: { value: Sort; label: string }[] = [
  { value: 'new', label: 'Newest' },
  { value: 'closet', label: 'Suits my closet' },
  { value: 'low', label: 'Price, low to high' },
  { value: 'high', label: 'Price, high to low' },
];

export default function Shop() {
  usePage('Shop');
  const desktop = useDesktop();
  const products = useApp((s) => s.products);
  const ready = useApp((s) => s.productsLoaded);
  const closet = useApp(selectCloset);
  const currency = useApp((s) => s.prefs.currency);
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [color, setColor] = useState('all');
  const wearer = useApp((s) => s.prefs.wearer);
  const [chosen, setSort] = useState<Sort | null>(null);
  const usual: Sort = wearer === 'any' ? 'new' : 'you';
  const sort = chosen ?? usual;
  const sorts = wearer === 'any' ? SORTS : [{ value: 'you' as const, label: wearer === 'girl' ? 'Girls’ picks first' : 'Boys’ picks first' }, ...SORTS];
  const [more, setMore] = useState(false);

  const colors = useMemo(() => [...new Map(products.flatMap(colorsOf).map((c) => [c.name, c.hex]))], [products]);
  const shown = useMemo(() => {
    const list = products.filter((p) => (category === 'all' || p.category === category) && (color === 'all' || p.variants.some((v) => v.color === color)));
    if (sort === 'low') return list.sort((a, b) => a.priceUsd - b.priceUsd);
    if (sort === 'high') return list.sort((a, b) => b.priceUsd - a.priceUsd);
    if (sort === 'closet') {
      const fit = new Map(list.map((p) => [p.id, completeTheLook(productToMatchable(p), closet, { occasion: 'everyday', tempC: (p.tags.tempRangeC.min + p.tags.tempRangeC.max) / 2 }, 1)[0]?.score ?? 0]));
      return list.sort((a, b) => fit.get(b.id)! - fit.get(a.id)!);
    }
    list.sort((a, b) => b.publishedAt - a.publishedAt);
    return sort === 'you' ? suitedFirst(list, wearer, (p) => p.suits) : list;
  }, [products, category, color, sort, closet, wearer]);

  const categories = [{ value: 'all' as const, label: 'All' }, ...CATEGORIES.filter((c) => products.some((p) => p.category === c)).map((value) => ({ value, label: CATEGORY_NAMES[value] }))];
  const swatches = (
    <div role="group" aria-label="Colour" className="-ml-2 flex flex-wrap">
      {colors.map(([name, hex]) => (
        <button key={name} type="button" title={name} aria-label={name} aria-pressed={color === name} onClick={() => setColor(color === name ? 'all' : name)} className="group grid size-11 place-items-center lg:size-9">
          <span className="size-6 rounded-full border border-white/25 ring-offset-2 ring-offset-canvas group-aria-pressed:ring-2 group-aria-pressed:ring-ink" style={{ background: hex }} />
        </button>
      ))}
    </div>
  );
  const currencySelect = (
    <label className="block text-sm text-muted">
      Show prices in
      <select className="field mt-1.5 !text-ink" value={currency} onChange={(e) => setPrefs({ currency: e.target.value as DisplayCurrency })}>
        {brand.displayCurrencies.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
      {currency !== 'USD' && <span className="mt-1.5 block">Approximate. You pay in US dollars.</span>}
    </label>
  );
  const grid =
    !products.length && !ready ? (
      <Loading label="Loading the shop" />
    ) : !products.length ? (
      <Empty title="The first pieces are on their way">Nothing is on sale yet. Your wardrobe and matching work without it.</Empty>
    ) : (
      <div className="lazy-grid grid grid-cols-2 gap-x-3 gap-y-7 min-[560px]:grid-cols-3 lg:grid-cols-[repeat(auto-fill,minmax(14.5rem,1fr))] lg:gap-x-6 lg:gap-y-10">
        {shown.map((p: PublicProduct, i) => (
          <ProductCard key={p.id} product={p} eager={i < (desktop ? 4 : 2)} />
        ))}
      </div>
    );

  if (!desktop)
    return (
      <div className="pt-2">
        <div className="mb-3 flex items-center gap-1">
          <h1 className="title flex-1">Shop</h1>
          <PadToggle />
          <IconButton label="Filter and sort" onClick={() => setMore(true)} className={color !== 'all' || sort !== usual ? '!text-accent' : ''}>
            <SlidersHorizontal size={19} />
          </IconButton>
        </div>
        <div className="mb-5">
          <Choices label="Type" value={category} options={categories} onChange={setCategory} />
        </div>
        {grid}
        <Sheet open={more} onClose={() => setMore(false)} title="Filter and sort">
          <div className="space-y-6">
            <Choices wrap label="Sort" value={sort} options={sorts} onChange={setSort} />
            {swatches}
            {currencySelect}
          </div>
        </Sheet>
      </div>
    );
  return (
    <div className="grid grid-cols-[11rem_minmax(0,1fr)] gap-10">
      <aside aria-label="Filters" className="sticky top-8 h-fit space-y-7">
        <h1 className="title">Shop</h1>
        <ul>
          {categories.map((o) => (
            <li key={o.value}>
              <button type="button" aria-pressed={category === o.value} onClick={() => setCategory(o.value)} className="flex h-9 w-full items-center text-[0.9375rem] text-muted hover:text-ink aria-pressed:text-ink aria-pressed:underline aria-pressed:decoration-accent aria-pressed:decoration-2 aria-pressed:underline-offset-6">
                {o.label}
              </button>
            </li>
          ))}
        </ul>
        {swatches}
        {currencySelect}
      </aside>
      <div className="min-w-0">
        <div className="mb-6 flex items-center justify-end gap-3">
          <select className="field !w-52" aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            {sorts.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <PadToggle />
        </div>
        {grid}
      </div>
    </div>
  );
}
