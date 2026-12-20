import { useMemo } from 'react';
import { Bars, ColorRing } from '@/components/charts';
import { CATEGORY_NAMES } from '@/components/ItemEditor';
import { Empty, Go, usePage } from '@/components/ui';
import { useMoney } from '@/lib/currency';
import { editItem, useApp } from '@/lib/store';
import { colorName } from '@/shared/colorHarmony';
import { countOutfits } from '@/shared/packing';
import { CATEGORIES, SEASONS, type Category } from '@/shared/schemas';

const NEED: Partial<Record<Category, string>> = { top: 'tops', bottom: 'bottoms', outerwear: 'layers', shoes: 'shoes' };

export default function Stats() {
  usePage('Wardrobe stats');
  const items = useApp((s) => s.items);
  const loaded = useApp((s) => s.loaded);
  const { money } = useMoney();
  const s = useMemo(() => {
    const worn = [...items].filter((i) => i.wearCount > 0).sort((a, b) => b.wearCount - a.wearCount);
    const idle = items.filter((i) => Date.now() - (i.lastWornAt ?? i.createdAt) > 60 * 86_400_000).sort((a, b) => (a.lastWornAt ?? a.createdAt) - (b.lastWornAt ?? b.createdAt));
    const costs = items.filter((i) => i.purchasePriceUsd && i.wearCount).map((i) => ({ label: i.title, value: i.purchasePriceUsd! / i.wearCount, note: `after ${i.wearCount}` }));
    const colors = new Map<string, { value: number; color: string }>();
    for (const i of items) {
      const n = colorName(i.hexColors[0]!);
      const c = colors.get(n);
      colors.set(n, { value: (c?.value ?? 0) + 1, color: c?.color ?? i.hexColors[0]! });
    }
    const gaps = SEASONS.map((season) => {
      const have = items.filter((i) => i.seasons.includes(season));
      const missing = (Object.keys(NEED) as Category[]).filter((c) => !have.some((i) => i.category === c || (i.category === 'onepiece' && (c === 'top' || c === 'bottom'))) && !(season === 'summer' && c === 'outerwear'));
      return { season, outfits: countOutfits(have.map((i) => ({ ...i, source: 'closet' as const }))), missing: missing.map((c) => NEED[c]!) };
    });
    return {
      worn,
      idle,
      gaps,
      value: items.reduce((n, i) => n + (i.purchasePriceUsd ?? 0), 0),
      wears: items.reduce((n, i) => n + i.wearCount, 0),
      costs: costs.sort((a, b) => a.value - b.value),
      colors: [...colors].map(([label, v]) => ({ label, ...v })).sort((a, b) => b.value - a.value).slice(0, 12),
      types: CATEGORIES.map((c) => ({ label: CATEGORY_NAMES[c], value: items.filter((i) => i.category === c).length })).filter((b) => b.value),
      laundry: items.filter((i) => i.inLaundry),
    };
  }, [items]);

  if (!loaded) return null;
  if (!items.length)
    return (
      <Empty title="Nothing to count yet" action={<Go to="/wardrobe?add=1" className="btn btn-main">Add clothes</Go>}>
        Once you add clothes and log what you wear, this page shows your cost per wear, your colours and the gaps in each season.
      </Empty>
    );
  const block = 'border-t border-line pt-5';
  return (
    <div className="pt-2 lg:pt-0">
      <h1 className="title">Wardrobe stats</h1>
      <p className="mt-3 max-w-[60ch] text-lg text-muted">
        You own <span className="text-ink tabular-nums">{items.length}</span> {items.length === 1 ? 'piece' : 'pieces'} and have logged <span className="text-ink tabular-nums">{s.wears}</span> {s.wears === 1 ? 'wear' : 'wears'}.
        {s.value > 0 && (
          <>
            {' '}
            The prices you entered add up to <span className="text-ink tabular-nums">{money(s.value)}</span>.
          </>
        )}
      </p>
      <div className="mt-10 grid gap-x-14 gap-y-12 lg:grid-cols-2">
        <section className={block}>
          <h2 className="mb-5 font-display text-2xl">Your colours</h2>
          <ColorRing data={s.colors} unit={items.length === 1 ? 'piece' : 'pieces'} />
        </section>
        <section className={block}>
          <h2 className="mb-5 font-display text-2xl">What you own</h2>
          <Bars label="Pieces by type" data={s.types} />
        </section>
        <section className={block}>
          <h2 className="mb-5 font-display text-2xl">Most worn</h2>
          {s.worn.length ? <Bars label="Most worn" data={s.worn.slice(0, 6).map((i) => ({ label: i.title, value: i.wearCount, color: i.hexColors[0] }))} /> : <p className="text-muted">Use “Wear today” in Match to start counting.</p>}
        </section>
        <section className={block}>
          <h2 className="mb-5 font-display text-2xl">Cost per wear</h2>
          {s.costs.length ? <Bars label="Cost per wear" data={s.costs.slice(0, 6)} format={money} /> : <p className="text-muted">Add what you paid to a piece you have worn and it shows here.</p>}
        </section>
        <section className={block}>
          <h2 className="mb-5 font-display text-2xl">Each season</h2>
          <ul className="space-y-3">
            {s.gaps.map((g) => (
              <li key={g.season} className="grid grid-cols-[6rem_1fr] gap-3">
                <span className="capitalize">{g.season}</span>
                <span className="text-muted">{g.missing.length ? `You have no ${g.missing.join(' or ')} for it.` : `${g.outfits} ${g.outfits === 1 ? 'outfit' : 'outfits'} possible.`}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className={block}>
          <h2 className="mb-5 font-display text-2xl">Not worn in two months</h2>
          {s.idle.length ? (
            <ul className="space-y-1">
              {s.idle.slice(0, 6).map((i) => (
                <li key={i.id}>
                  <Go to={`/wardrobe?item=${i.id}`} className="flex min-h-10 items-center justify-between gap-3 hover:text-accent">
                    <span className="truncate">{i.title}</span>
                    <span className="shrink-0 text-sm text-muted">{i.lastWornAt ? new Date(i.lastWornAt).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never worn'}</span>
                  </Go>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">Everything has been out recently.</p>
          )}
        </section>
        {s.laundry.length > 0 && (
          <section className={`${block} lg:col-span-2`}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-display text-2xl">In the laundry</h2>
              <button type="button" className="btn btn-quiet" onClick={() => void (async () => {
                for (const i of s.laundry) await editItem(i.id, { inLaundry: false });
              })()}>
                All clean now
              </button>
            </div>
            <p className="text-muted">{s.laundry.map((i) => i.title).join(', ')}</p>
          </section>
        )}
      </div>
    </div>
  );
}
