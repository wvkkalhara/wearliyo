import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { brand } from '@/config/brand.config';
import { guides } from '@/config/guides';
import { FlatLay, withReels } from '@/components/FlatLay';
import { HarmonyBar, PadToggle } from '@/components/Garment';
import { ProductCard } from '@/components/ProductCard';
import { ThemeArt } from '@/components/ThemeArt';
import { ThemeDots } from '@/components/ThemePicker';
import { WeatherButton } from '@/components/Today';
import { Choices, Go, useDesktop, usePage } from '@/components/ui';
import { OCCASION_NAMES, nextBest, setOccasion, settle, useOutfit } from '@/lib/match';
import { useApp } from '@/lib/store';
import { showTemp } from '@/lib/weather';
import { productToMatchable, suitedFirst } from '@/shared/sampleCatalog';
import { OCCASIONS } from '@/shared/schemas';

const occasions = OCCASIONS.map((value) => ({ value, label: OCCASION_NAMES[value] }));

export default function Home() {
  usePage('');
  const desktop = useDesktop();
  const view = useOutfit();
  const unit = useApp((s) => s.prefs.tempUnit);
  const theme = useApp((s) => s.prefs.theme);
  const own = !view.bare;
  // Until someone adds clothes, the page shows the label's own designs.
  const all = useApp((s) => s.products);
  const wearer = useApp((s) => s.prefs.wearer);
  const designs = suitedFirst(all, wearer, (p) => p.suits).filter((p) => p.category === 'top');
  const [at, setAt] = useState(0);
  const design = designs[at % Math.max(1, designs.length)];
  const pieces = own ? view.pieces : design ? { top: productToMatchable(design) } : {};
  const heading = own ? `Today’s outfit, for ${showTemp(view.tempC, unit)}${view.wet ? ' and rain' : ''}` : brand.tagline;
  const lead = own ? view.scored?.rationale : brand.description;

  const canvas = (
    <div className="relative">
      <FlatLay pieces={pieces} size="photo" live eager backdrop={<ThemeArt theme={theme} />} className={desktop ? 'h-[min(78dvh,46rem)] rounded-lg' : '-mx-4 h-[min(58svh,34rem)]'} />
      <PadToggle className="absolute top-2 right-2 !text-(--pad-ink)" />
      {own ? (
        <button type="button" className="btn btn-main absolute right-4 bottom-4 shadow-lg shadow-black/30" onClick={() => withReels(view.state.rank === null ? settle : nextBest)}>
          {view.state.rank === null ? 'Show best pair' : 'Next best'} <ChevronDown size={18} />
        </button>
      ) : (
        design && (
          <div className="absolute inset-x-4 bottom-4 flex items-center justify-between gap-3">
            <Go to={`/shop/${design.slug}`} className="btn min-w-0 bg-canvas text-ink shadow-lg shadow-black/20">
              <span className="truncate">{design.title}</span>
            </Go>
            <button type="button" className="btn btn-main shrink-0 shadow-lg shadow-black/30" onClick={() => withReels(() => setAt(at + 1))}>
              Next design
            </button>
          </div>
        )
      )}
    </div>
  );
  const actions = (
    <div className="mt-6 flex flex-wrap gap-2">
      <Go to={own ? '/match' : '/wardrobe?add=1'} className="btn btn-main">
        {own ? 'Open in Match' : 'Add your clothes'}
      </Go>
      <Go to={own ? '/wardrobe' : '/shop'} className="btn btn-quiet">
        {own ? 'Your wardrobe' : `Shop ${brand.name}`}
      </Go>
    </div>
  );

  return (
    <>
      {desktop ? (
        <section className="grid grid-cols-[minmax(18rem,5fr)_7fr] items-center gap-12 xl:gap-16">
          <div>
            <h1 className="font-display text-[clamp(2.75rem,1rem+3.6vw,4.75rem)] leading-[1.02]">{heading}</h1>
            <p className="mt-5 max-w-[46ch] text-lg text-muted">{lead}</p>
            {actions}
            <ThemeDots className="mt-6" />
            <div className="mt-8 max-w-md space-y-4">
              <WeatherButton />
              {own && <Choices label="Occasion" value={view.state.occasion} options={occasions} onChange={(o) => withReels(() => setOccasion(o))} />}
              {own && view.scored && <HarmonyBar list={view.list} harmony={view.scored.harmony} />}
            </div>
          </div>
          {canvas}
        </section>
      ) : (
        <section>
          {canvas}
          <h1 className="mt-6 font-display text-[2.5rem] leading-[1.04]">{heading}</h1>
          <p className="mt-3 text-muted">{lead}</p>
          {actions}
          <ThemeDots className="mt-5" />
          <div className="mt-6 space-y-4">
            {own && <Choices label="Occasion" value={view.state.occasion} options={occasions} onChange={(o) => withReels(() => setOccasion(o))} />}
            <WeatherButton />
            {own && view.scored && <HarmonyBar list={view.list} harmony={view.scored.harmony} />}
          </div>
        </section>
      )}
      <Below own={own} />
    </>
  );
}

function Below({ own }: { own: boolean }) {
  const all = useApp((s) => s.products);
  const wearer = useApp((s) => s.prefs.wearer);
  const products = suitedFirst(all, wearer, (p) => p.suits);
  return (
    <>
      {products.length > 0 && (
        <section className="mt-20 lg:mt-28">
          <div className="mb-6 flex items-end justify-between gap-4">
            <h2 className="title max-w-[18ch]">{own ? 'Original pieces, checked against your closet' : `Designed by ${brand.name}`}</h2>
            <Go to="/shop" className="btn btn-quiet">
              See all
            </Go>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4 lg:gap-x-6">
            {products.slice(0, 4).map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
      {!own && (
        <section className="mt-20 grid gap-x-16 gap-y-8 lg:mt-28 lg:grid-cols-[5fr_7fr]">
          <h2 className="title max-w-[14ch]">What happens to your photos</h2>
          <div className="max-w-[60ch] space-y-4 text-muted">
            <p>We cut the garment out of its background and work out what it is. The photo then goes to private storage that only your account can open, and it is never used in the shop.</p>
            <p>Matching runs in your browser, so it keeps working on a plane or in a basement changing room. Anything you change offline is saved to your account when you reconnect.</p>
            <p>
              You can delete a piece, or your whole account, whenever you like.{' '}
              <Go to="/legal/privacy" className="link text-ink">
                Read the privacy page
              </Go>
            </p>
          </div>
        </section>
      )}
      <section className="mt-20 lg:mt-28">
        <h2 className="title mb-4">Guides</h2>
        <ul className="border-t border-line">
          {guides.map((g) => (
            <li key={g.slug} className="border-b border-line">
              <Go to={`/guides/${g.slug}`} className="grid gap-1 py-5 hover:text-accent lg:grid-cols-[1fr_1fr] lg:gap-10">
                <span className="font-display text-xl">{g.title}</span>
                <span className="text-muted">{g.description}</span>
              </Go>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
