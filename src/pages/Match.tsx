import { CalendarPlus, ChevronDown, ChevronLeft, ChevronRight, Lock, LockOpen, Share, Shuffle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { FlatLay, withReels } from '@/components/FlatLay';
import { GarmentImage, HarmonyBar, PadToggle, ScoreParts } from '@/components/Garment';
import { WeatherButton } from '@/components/Today';
import { Choices, Empty, Field, Go, IconButton, Sheet, Switch, useDesktop, usePage } from '@/components/ui';
import { useMoney } from '@/lib/currency';
import { buzz, calm } from '@/lib/haptics';
import { buildAround, getMatch, nextBest, notAvailable, OCCASION_NAMES, pick, resetMatch, saveLook, setOccasion, settle, shuffle, SLOT_NAMES, toggleLock, useOutfit, wearStorePiece, type OutfitView } from '@/lib/match';
import { renderCard, shareCard } from '@/lib/outfitCardExport';
import { getState, logWear, setPrefs, toast, useApp } from '@/lib/store';
import { showTemp } from '@/lib/weather';
import { productImage } from '@/shared/sampleCatalog';
import type { Matchable } from '@/shared/matching';
import { OCCASIONS, SLOTS, type Slot } from '@/shared/schemas';

const occasions = OCCASIONS.map((value) => ({ value, label: OCCASION_NAMES[value] }));

export default function Match() {
  usePage('Match');
  const desktop = useDesktop();
  const view = useOutfit();
  const [params, setParams] = useSearchParams();
  const ready = useApp((s) => s.loaded && s.products.length > 0);
  const trying = params.get('try');
  useEffect(() => {
    if (!trying || !ready) return;
    buildAround(trying, true);
    setParams({}, { replace: true });
  }, [trying, ready]);
  // New clothes and laundry changes bring a fresh best pair, unless the person has changed something by hand.
  useEffect(() => {
    if (!trying && getMatch().rank === 0 && !getMatch().locks.length) settle();
  }, [view.closetKey]);
  if (!view.list.length)
    return (
      <Empty title="Nothing clean to match" action={<Go to="/wardrobe?add=1" className="btn btn-main">Add clothes</Go>}>
        Add a top and a bottom, or take something out of the laundry.
      </Empty>
    );
  return desktop ? <DesktopMatch view={view} /> : <MobileMatch view={view} />;
}

const lockLabel = (slot: Slot, on: boolean) => `${on ? 'Unlock' : 'Keep'} ${SLOT_NAMES[slot].toLowerCase()}`;

// ---- Phone: the outfit is stacked the way it is worn. Swipe any row to change that piece.
function Strip({ slot, view }: { slot: Slot; view: OutfitView }) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const optional = slot === 'outerwear' || slot === 'accessory';
  const options: (Matchable | null)[] = [...(optional ? [null] : []), ...view.bySlot[slot].filter((p) => !p.inLaundry || p.id === view.state.picks[slot])];
  const chosen = view.state.picks[slot] ?? null;
  const index = Math.max(0, options.findIndex((o) => (o?.id ?? null) === chosen));
  const locked = view.state.locks.includes(slot);
  const first = useRef(true);
  // Only a swipe by the person changes the outfit. The rows also scroll themselves.
  const swiping = useRef(false);
  const skipped = slot === 'bottom' && view.pieces.top?.category === 'onepiece';

  useEffect(() => {
    const el = ref.current;
    const child = el?.children[index] as HTMLElement | undefined;
    if (!el || !child) return;
    const left = child.offsetLeft - (el.clientWidth - child.clientWidth) / 2;
    if (Math.abs(el.scrollLeft - left) > 4) {
      swiping.current = false;
      // Rows stop one after another, like reels.
      const delay = first.current || calm() ? 0 : SLOTS.indexOf(slot) * 70;
      const behavior = first.current || calm() ? 'instant' : 'smooth';
      setTimeout(() => el.scrollTo({ left, behavior }), delay);
    }
    first.current = false;
  }, [index, options.length, skipped]);

  const settled = () => {
    const el = ref.current;
    if (!el || !swiping.current) return;
    swiping.current = false;
    const mid = el.scrollLeft + el.clientWidth / 2;
    const kids = [...el.children] as HTMLElement[];
    const i = kids.reduce((best, k, n) => (Math.abs(k.offsetLeft + k.clientWidth / 2 - mid) < Math.abs(kids[best]!.offsetLeft + kids[best]!.clientWidth / 2 - mid) ? n : best), 0);
    const id = options[i]?.id ?? null;
    if (id !== chosen) {
      buzz('tick');
      pick(slot, id);
    }
  };
  if (skipped) return <div className="grid h-full place-items-center text-sm text-(--pad-ink) opacity-60">No bottom needed with a dress</div>;
  if (!options.length)
    return (
      <Go to="/wardrobe?add=1" className="grid h-full place-items-center text-sm text-(--pad-ink) underline underline-offset-4 opacity-80">
        Add {SLOT_NAMES[slot].toLowerCase()}
      </Go>
    );
  return (
    <div className="relative h-full min-h-0 min-w-0">
      <div
        ref={ref}
        role="group"
        aria-label={`${SLOT_NAMES[slot]}: ${view.pieces[slot]?.title ?? 'none'}`}
        className={`hscroll flex h-full snap-x snap-mandatory ${optional ? 'px-[14%]' : 'px-[24%]'} ${locked ? 'overflow-x-hidden' : ''}`}
        onTouchMove={() => (swiping.current = true)}
        onWheel={() => (swiping.current = true)}
        onKeyDown={() => (swiping.current = true)}
        onScroll={() => {
          clearTimeout(timer.current);
          timer.current = setTimeout(settled, 140);
        }}
      >
        {options.map((o, i) => (
          <div key={o?.id ?? 'none'} className={`h-full w-full shrink-0 snap-center px-1 transition-opacity duration-200 ${i === index ? '' : 'opacity-35'}`}>
            {o ? <GarmentImage piece={o} size="photo" className="size-full" /> : <span className="grid size-full place-items-center text-sm text-(--pad-ink) opacity-60">No {SLOT_NAMES[slot].toLowerCase()}</span>}
          </div>
        ))}
      </div>
      <IconButton label={lockLabel(slot, locked)} aria-pressed={locked} onClick={() => toggleLock(slot)} className={`absolute top-1/2 right-0 -translate-y-1/2 ${locked ? '!bg-ink !text-canvas' : '!text-(--pad-ink) opacity-70'}`}>
        {locked ? <Lock size={17} /> : <LockOpen size={17} />}
      </IconButton>
    </div>
  );
}

function MobileMatch({ view }: { view: OutfitView }) {
  return (
    <div>
      <h1 className="sr-only">Match an outfit</h1>
      <Choices label="Occasion" value={view.state.occasion} options={occasions} onChange={setOccasion} />
      <div className="pad relative -mx-4 mt-3 grid h-[calc(100dvh-var(--nav-h)-12.75rem-env(safe-area-inset-top,0px))] min-h-100 grid-cols-2 grid-rows-[minmax(0,0.8fr)_minmax(0,1.35fr)_minmax(0,1.6fr)_minmax(0,0.5fr)] gap-y-1 py-2">
        <Strip slot="outerwear" view={view} />
        <Strip slot="accessory" view={view} />
        {(['top', 'bottom', 'shoes'] as const).map((s) => (
          <div key={s} className="col-span-2 min-h-0">
            <Strip slot={s} view={view} />
          </div>
        ))}
      </div>
      <div className="sticky bottom-(--nav-h) z-20 -mx-4 flex gap-2 bg-canvas/95 px-4 py-3 backdrop-blur">
        <NextButtons view={view} />
        <PadToggle className="!size-12 border border-white/14" />
      </div>
      <div className="mt-4 space-y-7">
        <Verdict view={view} />
        <LookActions view={view} />
        <Wearing view={view} />
        <WeatherButton />
        <More view={view} />
      </div>
    </div>
  );
}

const ORDINAL = ['Best', '2nd best', '3rd best'];
const place = (rank: number | null) => (rank === null ? 'Your own mix' : `${ORDINAL[rank] ?? `${rank + 1}th best`} pair`);

/** The one button most people need. */
function NextButtons({ view }: { view: OutfitView }) {
  const { rank } = view.state;
  return (
    <>
      <button type="button" className="btn btn-main flex-1" onClick={() => withReels(rank === null ? settle : nextBest)}>
        {rank === null ? 'Show best pair' : 'Next best'} {rank !== null && <ChevronDown size={18} />}
      </button>
      <IconButton label="Shuffle for a surprise" className="!size-12 border border-white/14" onClick={() => withReels(shuffle)}>
        <Shuffle size={18} />
      </IconButton>
    </>
  );
}

/** Rule a piece out and the next best pair takes over. */
function Wearing({ view }: { view: OutfitView }) {
  const out = async (p: Matchable) => {
    const undo = await notAvailable(p);
    toast(p.source === 'closet' ? `${p.title} is in the laundry. Here is the best pair without it.` : `Here is the best pair without the ${p.title.toLowerCase()}.`, { label: 'Undo', run: undo });
  };
  return (
    <ul className="border-t border-line">
      {view.list.map((p) => (
        <li key={p.id} className="flex items-center gap-3 border-b border-line py-2">
          <GarmentImage piece={p} className="pad size-11 shrink-0 rounded p-0.5" />
          <span className="min-w-0 flex-1 truncate">{p.title}</span>
          <button type="button" className="btn btn-bare !px-2 text-sm text-muted hover:text-ink" aria-label={`${p.title} is not available`} onClick={() => void out(p)}>
            Not available
          </button>
        </li>
      ))}
    </ul>
  );
}

function More({ view }: { view: OutfitView }) {
  return (
    <details className="border-t border-line pt-2">
      <summary className="min-h-11 py-2.5">More</summary>
      <div className="space-y-6 pt-2">
        <ExtraActions view={view} />
        <StorePick view={view} />
        {view.scored && (
          <div>
            <h3 className="mb-3 text-sm text-muted">How this was scored</h3>
            <ScoreParts breakdown={view.scored.breakdown} />
          </div>
        )}
      </div>
    </details>
  );
}

function Verdict({ view }: { view: OutfitView }) {
  const unit = useApp((s) => s.prefs.tempUnit);
  if (!view.scored) return null;
  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className="font-display text-2xl">
          {place(view.state.rank)}
        </h2>
        <p className="text-muted">
          <span className="text-2xl text-ink tabular-nums">{Math.round(view.scored.score * 100)}</span> of 100
          <span className="sr-only"> match, {showTemp(view.tempC, unit)}</span>
        </p>
      </div>
      <p className="mb-4 text-muted">{view.scored.rationale}</p>
      <HarmonyBar list={view.list} harmony={view.scored.harmony} />
      {view.sample && (
        <p className="mt-4 text-sm text-muted">
          These are starter pieces.{' '}
          <Go to="/wardrobe?add=1" className="link text-ink">
            Add your own clothes
          </Go>{' '}
          and they take over.
        </p>
      )}
    </div>
  );
}

function StorePick({ view }: { view: OutfitView }) {
  const on = useApp((s) => s.prefs.mixStoreInMatches);
  const { money } = useMoney();
  const p = view.storePick;
  return (
    <div>
      <Switch checked={on} onChange={(v) => setPrefs({ mixStoreInMatches: v })} label="Suggest from the shop" hint="Off by default. Shows one piece that suits this outfit." />
      {on && p && (
        <div className="mt-3 flex gap-4">
          <Go to={`/shop/${p.product.slug}`} className="pad size-24 shrink-0 rounded-md p-2">
            <img src={productImage(p.product)} alt={p.product.title} className="size-full object-contain" />
          </Go>
          <div className="min-w-0">
            <p>
              {p.product.title} <span className="text-muted">{money(p.product.priceUsd)}</span>
            </p>
            <p className="text-sm text-muted">{p.reason}</p>
            <button type="button" className="btn btn-quiet mt-2 !min-h-9" onClick={() => withReels(() => wearStorePiece(p.product.id))}>
              Try it on this outfit
            </button>
          </div>
        </div>
      )}
      {on && !p && <p className="text-sm text-muted">Nothing in the shop improves this outfit.</p>}
    </div>
  );
}

function ExtraActions({ view }: { view: OutfitView }) {
  const [busy, setBusy] = useState(false);
  const suggested = `${OCCASION_NAMES[view.state.occasion]} ${view.pieces.top?.subCategory.toLowerCase() || 'look'}`;
  const share = async () => {
    setBusy(true);
    try {
      const blob = await renderCard(view.pieces, { title: suggested, detail: `${view.scored?.harmony.type ?? ''} palette` }, getState().prefs.padTheme, getState().prefs.theme);
      if ((await shareCard(blob, suggested)) === 'saved') toast('Outfit image downloaded.');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => void share()}>
        <Share size={18} /> {busy ? 'Making image' : 'Share image'}
      </button>
      <button type="button" className="btn btn-quiet" onClick={() => withReels(() => (resetMatch(), settle()))}>
        Start over
      </button>
    </div>
  );
}

function LookActions({ view }: { view: OutfitView }) {
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [day, setDay] = useState('');
  const suggested = `${OCCASION_NAMES[view.state.occasion]} ${view.pieces.top?.subCategory.toLowerCase() || 'look'}`;
  useEffect(() => {
    const open = () => setSaving(true);
    addEventListener('liyo:save-look', open);
    return () => removeEventListener('liyo:save-look', open);
  }, []);
  const wear = async () => {
    const own = view.list.filter((p) => p.source === 'closet').map((p) => p.id);
    if (!own.length) return toast('Wear tracking starts once you add your own clothes.');
    await logWear(own);
    buzz('success');
    toast(`Logged ${own.length} ${own.length === 1 ? 'piece' : 'pieces'} as worn today.`);
  };
  return (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className="btn btn-quiet" onClick={() => (setName(suggested), setSaving(true))}>
        <CalendarPlus size={18} /> Save look
      </button>
      <button type="button" className="btn btn-quiet" onClick={() => void wear()}>
        Wear today
      </button>
      <Sheet
        open={saving}
        onClose={() => setSaving(false)}
        title="Save look"
        desktop="center"
        width="26rem"
        footer={
          <button
            type="button"
            className="btn btn-main w-full"
            onClick={() =>
              void saveLook(view, name || suggested, day || undefined).then(() => {
                setSaving(false);
                setDay('');
                toast(day ? 'Saved and added to your week.' : 'Saved to your lookbook.');
              })
            }
          >
            Save look
          </button>
        }
      >
        <div className="space-y-4">
          <Field label="Name">
            <input className="field" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Plan for a day" hint="Optional. Planned looks show in your weekly planner.">
            <input className="field" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          </Field>
        </div>
      </Sheet>
    </div>
  );
}

// ---- Computer: one large flat lay, with the reasoning and every alternative beside it.
function DesktopMatch({ view }: { view: OutfitView }) {
  const go = useNavigate();
  const [focus, setFocus] = useState<Slot>('top');
  const options = view.bySlot[focus].filter((p) => !p.inLaundry);
  const optional = focus === 'outerwear' || focus === 'accessory';
  const cycle = (slot: Slot, dir: 1 | -1) => {
    const ids: (string | null)[] = view.bySlot[slot].filter((p) => !p.inLaundry).map((p) => p.id);
    if (slot === 'outerwear' || slot === 'accessory') ids.unshift(null);
    if (!ids.length) return;
    const i = ids.indexOf(view.state.picks[slot] ?? null);
    setFocus(slot);
    withReels(() => pick(slot, ids[(i + dir + ids.length) % ids.length]!));
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || el.closest('input,textarea,select')) return;
      const k = e.key.toLowerCase();
      if (k === ' ') {
        // Space still works normally when a button has keyboard focus.
        if (el.closest('button,a,summary') && el.matches(':focus-visible')) return;
        withReels(getMatch().rank === null ? settle : nextBest);
      } else if (k === 'l') toggleLock(focus);
      else if (k === 's') dispatchEvent(new Event('liyo:save-look'));
      else if (k === 'arrowleft') cycle(focus, -1);
      else if (k === 'arrowright') cycle(focus, 1);
      else if (SLOTS[Number(k) - 1]) setFocus(SLOTS[Number(k) - 1]!);
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });

  return (
    <div className="-my-8 grid min-h-dvh grid-cols-[minmax(0,1fr)_23rem] gap-8 xl:-mr-4 xl:grid-cols-[minmax(0,1fr)_25rem]">
      <div className="sticky top-0 flex h-dvh min-w-0 flex-col py-6">
        <h1 className="sr-only">Match an outfit</h1>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Choices label="Occasion" value={view.state.occasion} options={occasions} onChange={(o) => withReels(() => setOccasion(o))} />
          <div className="flex gap-2">
            <WeatherButton />
            <PadToggle className="border border-white/14" />
          </div>
        </div>
        <FlatLay pieces={view.pieces} size="photo" live eager className="min-h-0 flex-1 rounded-lg">
          {(slot, box) => {
            if (slot === 'bottom' && view.pieces.top?.category === 'onepiece') return null;
            const locked = view.state.locks.includes(slot);
            return (
              <div style={box} className="group absolute" onClick={() => setFocus(slot)}>
                {!view.pieces[slot] && (
                  <button type="button" className="absolute inset-[6%] grid place-items-center rounded-md border border-dashed border-current text-sm text-(--pad-ink) opacity-35 hover:opacity-80" onClick={() => (view.bySlot[slot].length ? setFocus(slot) : void go('/wardrobe?add=1'))}>
                    Add {SLOT_NAMES[slot].toLowerCase()}
                  </button>
                )}
                {slot === focus && view.pieces[slot] && <span aria-hidden className="pointer-events-none absolute inset-0 rounded-md border border-(--pad-ink) opacity-25" />}
                <div className={`absolute bottom-1 left-1/2 flex -translate-x-1/2 rounded-lg bg-canvas/92 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 ${locked || slot === focus ? '' : 'opacity-0'}`}>
                  <IconButton label={`Previous ${SLOT_NAMES[slot].toLowerCase()}`} className="!size-9" onClick={() => cycle(slot, -1)}>
                    <ChevronLeft size={17} />
                  </IconButton>
                  <IconButton label={lockLabel(slot, locked)} aria-pressed={locked} className={`!size-9 ${locked ? '!bg-ink !text-canvas' : ''}`} onClick={() => toggleLock(slot)}>
                    {locked ? <Lock size={15} /> : <LockOpen size={15} />}
                  </IconButton>
                  <IconButton label={`Next ${SLOT_NAMES[slot].toLowerCase()}`} className="!size-9" onClick={() => cycle(slot, 1)}>
                    <ChevronRight size={17} />
                  </IconButton>
                </div>
              </div>
            );
          }}
        </FlatLay>
        <div className="mt-4 flex items-center justify-between gap-4">
          <div className="flex w-72 gap-2">
            <NextButtons view={view} />
          </div>
          <p className="text-sm text-muted">
            <Key>Space</Key> next best, <Key>←</Key> <Key>→</Key> swap a piece, <Key>L</Key> keep it, <Key>S</Key> save
          </p>
        </div>
      </div>

      <div className="space-y-8 border-l border-line py-8 pl-8">
        <Verdict view={view} />
        <LookActions view={view} />
        <Wearing view={view} />
        <section>
          <h2 className="mb-1 text-sm text-muted">Swap a piece</h2>
          <div role="tablist" aria-label="Slot to change" className="flex border-b border-line">
            {SLOTS.map((s) => (
              <button key={s} type="button" role="tab" aria-selected={s === focus} onClick={() => setFocus(s)} className="-mb-px h-10 flex-1 border-b-2 border-transparent text-sm text-muted hover:text-ink aria-selected:border-ink aria-selected:text-ink">
                {SLOT_NAMES[s]}
              </button>
            ))}
          </div>
          <div role="tabpanel" aria-label={SLOT_NAMES[focus]} className="mt-4 grid max-h-72 grid-cols-4 gap-2 overflow-y-auto">
            {optional && (
              <button type="button" aria-pressed={!view.pieces[focus]} onClick={() => withReels(() => pick(focus, null))} className="pad aspect-square rounded-md border-2 border-transparent text-sm text-(--pad-ink) aria-pressed:border-accent">
                None
              </button>
            )}
            {options.map((p) => (
              <button key={p.id} type="button" title={p.title} aria-label={p.title} aria-pressed={view.pieces[focus]?.id === p.id} onClick={() => withReels(() => pick(focus, p.id))} className="pad aspect-square rounded-md border-2 border-transparent p-1.5 aria-pressed:border-accent">
                <GarmentImage piece={p} className="size-full" />
              </button>
            ))}
            {!options.length && !optional && <p className="col-span-4 py-6 text-center text-sm text-muted">Nothing clean in this slot.</p>}
          </div>
        </section>
        <More view={view} />
      </div>
    </div>
  );
}
const Key = ({ children }: { children: string }) => <kbd className="rounded border border-white/16 px-1.5 py-0.5 font-sans text-xs text-ink">{children}</kbd>;
