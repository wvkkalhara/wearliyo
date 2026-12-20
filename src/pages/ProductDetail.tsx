import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { FlatLay } from '@/components/FlatLay';
import { PadToggle } from '@/components/Garment';
import { colorsOf, sizesOf } from '@/components/ProductCard';
import { Empty, Go, Loading, Sheet, useDesktop, usePage } from '@/components/ui';
import { brand } from '@/config/brand.config';
import { api, ApiFailure } from '@/lib/api';
import { useMoney } from '@/lib/currency';
import { buzz } from '@/lib/haptics';
import { addToBag, selectCloset, setState, toast, useApp } from '@/lib/store';
import { currentTemp, isWet, useWeather } from '@/lib/weather';
import { completeTheLook } from '@/shared/matching';
import { productImage, productToMatchable, slugify } from '@/shared/sampleCatalog';
import type { PublicProduct } from '@/shared/schemas';

export default function ProductDetail() {
  const { slug = '' } = useParams();
  const product = useApp((s) => s.products.find((p) => p.slug === slug));
  const ready = useApp((s) => s.productsLoaded);
  const [missing, setMissing] = useState('');
  usePage(product?.title ?? 'Shop');
  useEffect(() => {
    if (product || !ready) return;
    setMissing('');
    api.product(slug).then(
      (r) => setState((s) => ({ products: [...s.products.filter((p) => p.id !== r.product.id), r.product] })),
      (e: ApiFailure) => setMissing(e.offline ? 'You are offline and this piece is not saved on your device.' : 'It may have sold out or been retired.'),
    );
  }, [slug, product, ready]);
  if (product) return <Detail key={product.id} product={product} />;
  if (missing)
    return (
      <Empty title="This piece is not available" action={<Go to="/shop" className="btn btn-main">See the shop</Go>}>
        {missing}
      </Empty>
    );
  return <Loading />;
}

function Detail({ product: p }: { product: PublicProduct }) {
  const desktop = useDesktop();
  const { money, converted } = useMoney();
  const colors = colorsOf(p);
  const sizes = sizesOf(p);
  const [color, setColor] = useState(colors[0]!.name);
  const [size, setSize] = useState(sizes.length === 1 ? sizes[0]! : '');
  const [chart, setChart] = useState(false);
  const [nudge, setNudge] = useState(false);
  const variant = p.variants.find((v) => v.color === color && v.size === size);
  const price = variant?.priceUsd ?? p.priceUsd;
  const varies = !variant && p.variants.some((v) => v.priceUsd !== p.priceUsd);

  const add = () => {
    if (!variant) {
      setNudge(true);
      buzz('error');
      document.getElementById('sizes')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    addToBag({ productId: p.id, variantId: variant.id, quantity: 1, slug: p.slug, title: p.title, color, size, imageUrl: productImage(p, color), priceUsd: variant.priceUsd });
    buzz('success');
    toast(`Added ${p.title}, ${size}.`, { label: 'View bag', run: () => document.getElementById('to-bag')?.click() });
  };
  const soldOut = variant ? !variant.inStock : p.variants.every((v) => !v.inStock);

  const images = useMemo(() => {
    const mine = p.mockupUrls.filter((u) => u.includes(`-${slugify(color)}-`));
    const cut = productImage(p, color);
    // Drawn pictures come in pairs that differ only in their background, so one is enough.
    if (cut?.startsWith('/samples/')) return [cut];
    return [...new Set([cut, ...(mine.length ? mine : p.mockupUrls)])];
  }, [p, color]);

  const gallery = desktop ? (
    <div className="space-y-4">
      {images.map((u, i) => (
        <div key={u} className="pad relative rounded-lg">
          <img src={u} alt={i === 0 ? (p.mockupAlts[0] ?? p.title) : `${p.title} in ${color}, view ${i + 1}`} fetchPriority={i ? 'auto' : 'high'} loading={i ? 'lazy' : 'eager'} className={`mx-auto object-contain ${i === 0 ? 'h-[min(82dvh,48rem)] p-[6%]' : 'max-h-[48rem]'}`} />
          {i === 0 && <PadToggle className="absolute top-2 right-2 !text-(--pad-ink)" />}
        </div>
      ))}
    </div>
  ) : (
    <div className="relative -mx-4">
      <div className="hscroll flex snap-x snap-mandatory" aria-label="Photos" role="group">
        {images.map((u, i) => (
          <div key={u} className="pad aspect-4/5 w-full shrink-0 snap-center">
            <img src={u} alt={i === 0 ? (p.mockupAlts[0] ?? p.title) : `${p.title} in ${color}, view ${i + 1}`} fetchPriority={i ? 'auto' : 'high'} className={`size-full object-contain ${i === 0 ? 'p-[7%]' : ''}`} />
          </div>
        ))}
      </div>
      <PadToggle className="absolute top-1 right-1 !text-(--pad-ink)" />
      {images.length > 1 && <span className="absolute bottom-3 left-4 rounded bg-canvas/80 px-2 py-1 text-xs">{images.length} photos</span>}
    </div>
  );

  const addButton = (
    <button type="button" className="btn btn-main flex-1 !min-h-12" disabled={soldOut} onClick={add}>
      {soldOut ? 'Out of stock' : variant ? `Add to bag, ${money(price)}` : 'Choose a size'}
    </button>
  );
  const buy = (
    <div className="space-y-6">
      <div>
        <h1 className="title">{p.title}</h1>
        <p className="mt-2 text-xl tabular-nums">
          {varies && 'From '}
          {money(price)}
          {converted && <span className="ml-2 text-sm text-muted">approximate, charged as ${price.toFixed(2)} USD</span>}
        </p>
        <p className="mt-3 text-muted">{p.shortSummary}</p>
      </div>
      <fieldset>
        <legend className="mb-1 text-[0.9375rem]">
          Colour: <span className="text-muted">{color}</span>
        </legend>
        <div className="-ml-1.5 flex flex-wrap">
          {colors.map((c) => (
            <button key={c.name} type="button" aria-label={c.name} aria-pressed={c.name === color} onClick={() => setColor(c.name)} className="group grid size-12 place-items-center">
              <span className="size-8 rounded-full border border-white/25 ring-offset-3 ring-offset-canvas transition-transform group-active:scale-90 group-aria-pressed:ring-2 group-aria-pressed:ring-ink" style={{ background: c.hex }} />
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset id="sizes">
        <div className="mb-2 flex items-center justify-between">
          <legend className="float-left text-[0.9375rem]">Size</legend>
          {p.sizeChart.length > 0 && (
            <button type="button" className="link min-h-9 text-sm" onClick={() => setChart(true)}>
              Size chart
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {sizes.map((s) => {
            const v = p.variants.find((x) => x.color === color && x.size === s);
            return (
              <button
                key={s}
                type="button"
                disabled={!v?.inStock}
                aria-pressed={s === size}
                aria-label={v?.inStock ? s : `${s}, out of stock`}
                onClick={() => (setSize(s), setNudge(false))}
                className="h-12 min-w-13 rounded-lg border border-white/16 px-3.5 transition-transform hover:border-white/40 active:scale-95 disabled:text-muted disabled:line-through disabled:opacity-45 aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-canvas"
              >
                {s}
              </button>
            );
          })}
        </div>
        {nudge && (
          <p role="alert" className="mt-2 text-sm text-bad">
            Choose a size first.
          </p>
        )}
      </fieldset>
      {desktop && <div className="flex">{addButton}</div>}
      <Go to={`/match?try=${p.id}`} className="btn btn-quiet w-full">
        Try it with my wardrobe
      </Go>
      <p className="text-sm text-muted">
        Printed after you order, in {brand.handlingDays.min} to {brand.handlingDays.max} business days, then shipped. If it arrives damaged or wrong, we replace or refund it within {brand.returnPolicyDays} days.{' '}
        <Go to="/legal/returns" className="link">
          Returns
        </Go>
      </p>
      <div className="border-t border-line">
        <Fold title="Description" open>
          {p.description.split(/\n+/).map((t) => (
            <p key={t} className="mb-3">
              {t}
            </p>
          ))}
        </Fold>
        <Fold title="Fabric and care">
          <p className="mb-3">
            {p.fabricSpec.composition || 'See the garment label.'}
            {p.fabricSpec.gsm > 0 && `, ${p.fabricSpec.gsm} gsm`}. {p.fabricSpec.notes}
          </p>
          <ul className="list-disc space-y-1 pl-5">
            {p.careInstructions.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </Fold>
        {p.faqs.map((f) => (
          <Fold key={f.q} title={f.q}>
            <p>{f.a}</p>
          </Fold>
        ))}
      </div>
    </div>
  );

  return (
    <div>
      {desktop ? (
        <div className="grid grid-cols-[minmax(0,7fr)_minmax(21rem,4fr)] items-start gap-12 xl:gap-16">
          {gallery}
          <div className="sticky top-8">{buy}</div>
        </div>
      ) : (
        <>
          {gallery}
          <div className="mt-6">{buy}</div>
          <div className="sticky bottom-(--nav-h) z-20 -mx-4 mt-6 flex gap-2 border-t border-line bg-canvas/96 px-4 py-3 backdrop-blur">{addButton}</div>
        </>
      )}
      <CompleteLook product={p} />
      <Go to="/bag" id="to-bag" className="hidden" tabIndex={-1} aria-hidden>
        Bag
      </Go>
      <Sheet open={chart} onClose={() => setChart(false)} title="Size chart" desktop="center">
        <p className="mb-4 text-muted">Measured flat, in centimetres. Compare with a piece you own that fits well.</p>
        <table className="w-full text-left tabular-nums">
          <thead className="text-sm text-muted">
            <tr>
              <th className="py-2 font-normal">Size</th>
              <th className="font-normal">Chest</th>
              <th className="font-normal">Length</th>
              {p.sizeChart.some((s) => s.sleeveCm) && <th className="font-normal">Sleeve</th>}
            </tr>
          </thead>
          <tbody>
            {p.sizeChart.map((s) => (
              <tr key={s.size} className="border-t border-line">
                <th scope="row" className="py-3 font-medium">
                  {s.size}
                </th>
                <td>{s.chestCm}</td>
                <td>{s.lengthCm}</td>
                {p.sizeChart.some((x) => x.sleeveCm) && <td>{s.sleeveCm ?? ''}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </Sheet>
    </div>
  );
}

function Fold({ title, open, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="group border-b border-line">
      <summary className="flex min-h-13 items-center justify-between gap-4 py-3 marker:content-none">
        {title}
        <span aria-hidden className="text-xl text-muted transition-transform group-open:rotate-45">
          +
        </span>
      </summary>
      <div className="pb-4 text-muted">{children}</div>
    </details>
  );
}

function CompleteLook({ product }: { product: PublicProduct }) {
  const closet = useApp(selectCloset);
  const w = useWeather();
  const now = currentTemp(w);
  const { min, max } = product.tags.tempRangeC;
  // Judge it in weather it is made for, not in whatever today happens to be.
  const tempC = now >= min && now <= max ? now : (min + max) / 2;
  const looks = useMemo(() => completeTheLook(productToMatchable(product), closet, { occasion: 'everyday', tempC, wet: isWet(w) }, 3), [product, closet, tempC, w]);
  if (!looks.length) return null;
  const sample = closet[0]?.source === 'sample';
  return (
    <section className="mt-20">
      <h2 className="title">{sample ? 'How it wears' : 'With what you own'}</h2>
      <p className="mt-2 mb-6 max-w-[60ch] text-muted">{sample ? 'Matched with our starter pieces. Add your clothes to see it with yours.' : 'Outfits made from your wardrobe and this piece.'}</p>
      <ul className="hscroll -mx-4 flex snap-x gap-4 scroll-px-4 px-4 lg:mx-0 lg:grid lg:grid-cols-3 lg:gap-6 lg:px-0">
        {looks.map((o) => (
          <li key={o.signature} className="w-[72%] shrink-0 snap-start lg:w-auto">
            <FlatLay pieces={o.pieces} className="aspect-4/5 rounded-md" />
            <p className="mt-3 text-[0.9375rem] text-muted">{o.rationale}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
