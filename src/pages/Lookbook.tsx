import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { FlatLay } from '@/components/FlatLay';
import { PadToggle } from '@/components/Garment';
import { Choices, Empty, Field, Go, IconButton, Sheet, useDesktop, usePage } from '@/components/ui';
import { OCCASION_NAMES, showLook } from '@/lib/match';
import { logWear, putLook, removeLook, selectCloset, toast, useApp } from '@/lib/store';
import { showTemp, useWeather } from '@/lib/weather';
import { slotOf, type Matchable } from '@/shared/matching';
import { productToMatchable, starterPieces } from '@/shared/sampleCatalog';
import { OCCASIONS, type Lookbook as Look, type Occasion, type Slot } from '@/shared/schemas';

export function usePieces() {
  const closet = useApp(selectCloset);
  const products = useApp((s) => s.products);
  return useMemo(() => {
    const all = new Map<string, Matchable>([...starterPieces, ...closet, ...products.map(productToMatchable)].map((p) => [p.id, p]));
    return (look: Look) => {
      const out: Partial<Record<Slot, Matchable>> = {};
      for (const id of [...look.itemIds, ...look.storeProductIds]) {
        const p = all.get(id);
        if (p) out[slotOf(p.category)] = p;
      }
      return out;
    };
  }, [closet, products]);
}
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function weekOf(offset: number): Date[] {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset * 7);
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(d);
    x.setDate(d.getDate() + i);
    return x;
  });
}

export default function Lookbook() {
  usePage('Lookbook');
  const desktop = useDesktop();
  const looks = useApp((s) => s.looks);
  const loaded = useApp((s) => s.loaded);
  const pieces = usePieces();
  const [occasion, setOccasion] = useState<Occasion | 'all'>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [dayFor, setDayFor] = useState<string | null>(null);
  const shown = looks.filter((l) => occasion === 'all' || l.occasion === occasion);
  const open = looks.find((l) => l.id === openId);
  if (!loaded) return null;

  const card = (l: Look) => (
    <li key={l.id}>
      <button type="button" className="block w-full text-left active:opacity-80" onClick={() => setOpenId(l.id)} draggable={desktop} onDragStart={(e) => e.dataTransfer.setData('text/look', l.id)}>
        <FlatLay pieces={pieces(l)} className="aspect-4/5 rounded-md" />
        <span className="mt-2 block truncate">{l.name}</span>
        <span className="block text-sm text-muted">
          {OCCASION_NAMES[l.occasion]}
          {l.wornDates.length > 0 && `, worn ${l.wornDates.length} ${l.wornDates.length === 1 ? 'time' : 'times'}`}
        </span>
      </button>
    </li>
  );
  return (
    <div>
      <div className="mb-6 flex items-center gap-2 pt-2 lg:pt-0">
        <h1 className="title flex-1">Lookbook</h1>
        <PadToggle />
        <Go to="/match" className="btn btn-main">
          New look
        </Go>
      </div>
      {!looks.length ? (
        <Empty title="No looks saved yet" action={<Go to="/match" className="btn btn-main">Match an outfit</Go>}>
          Save an outfit you like from Match, and plan which day to wear it.
        </Empty>
      ) : (
        <>
          <Planner looks={looks} pieces={pieces} onOpen={setOpenId} onEmpty={setDayFor} />
          <div className="mt-12 mb-5">
            <Choices label="Occasion" value={occasion} onChange={setOccasion} options={[{ value: 'all' as const, label: 'All' }, ...OCCASIONS.filter((o) => looks.some((l) => l.occasion === o)).map((value) => ({ value, label: OCCASION_NAMES[value] }))]} />
          </div>
          <ul className="lazy-grid grid grid-cols-2 gap-x-3 gap-y-6 lg:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] lg:gap-x-6 lg:gap-y-9">{shown.map(card)}</ul>
        </>
      )}
      <Sheet open={Boolean(open)} onClose={() => setOpenId(null)} title={open?.name ?? 'Look'}>
        {open && <Detail key={open.id} look={open} pieces={pieces(open)} onClose={() => setOpenId(null)} />}
      </Sheet>
      <Sheet open={Boolean(dayFor)} onClose={() => setDayFor(null)} title={dayFor ? new Date(`${dayFor}T12:00`).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' }) : 'Day'}>
        <p className="mb-4 text-muted">Choose a look for this day.</p>
        <ul className="grid grid-cols-3 gap-3">
          {looks.map((l) => (
            <li key={l.id}>
              <button
                type="button"
                className="block w-full text-left"
                onClick={() => {
                  void putLook({ ...l, plannedDate: dayFor! });
                  setDayFor(null);
                }}
              >
                <FlatLay pieces={pieces(l)} className="aspect-4/5 rounded-md" />
                <span className="mt-1 block truncate text-sm">{l.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </div>
  );
}

function Planner({ looks, pieces, onOpen, onEmpty }: { looks: Look[]; pieces: ReturnType<typeof usePieces>; onOpen: (id: string) => void; onEmpty: (day: string) => void }) {
  const desktop = useDesktop();
  const [offset, setOffset] = useState(0);
  const { weather } = useWeather();
  const unit = useApp((s) => s.prefs.tempUnit);
  const days = weekOf(offset);
  const now = iso(new Date());
  const range = `${days[0]!.toLocaleDateString('en', { day: 'numeric', month: 'short' })} to ${days[6]!.toLocaleDateString('en', { day: 'numeric', month: 'short' })}`;
  return (
    <section aria-label="Weekly planner">
      <div className="mb-3 flex items-center gap-1">
        <h2 className="flex-1 font-display text-2xl">
          {offset === 0 ? 'This week' : range}
          {offset === 0 && <span className="sr-only">, {range}</span>}
        </h2>
        <IconButton label="Previous week" onClick={() => setOffset(offset - 1)}>
          <ChevronLeft size={20} />
        </IconButton>
        <IconButton label="Next week" onClick={() => setOffset(offset + 1)}>
          <ChevronRight size={20} />
        </IconButton>
      </div>
      <ol className={desktop ? 'grid grid-cols-7 gap-3' : 'hscroll -mx-4 flex snap-x gap-3 scroll-px-4 px-4'}>
        {days.map((d) => {
          const day = iso(d);
          const look = looks.find((l) => l.plannedDate === day);
          const w = weather?.daily.find((x) => x.date === day);
          return (
            <li
              key={day}
              ref={desktop || day !== now ? undefined : (el) => el?.parentElement?.scrollTo({ left: el.offsetLeft - 16, behavior: 'instant' })}
              className={desktop ? 'min-w-0' : 'w-30 shrink-0 snap-start'}
              onDragOver={(e) => e.dataTransfer.types.includes('text/look') && e.preventDefault()}
              onDrop={(e) => {
                const l = looks.find((x) => x.id === e.dataTransfer.getData('text/look'));
                if (l) void putLook({ ...l, plannedDate: day });
              }}
            >
              <p className={`mb-1.5 flex justify-between text-sm ${day === now ? 'text-ink' : 'text-muted'}`}>
                <span>{day === now ? 'Today' : d.toLocaleDateString('en', { weekday: 'short', day: 'numeric' })}</span>
                {w && <span className="tabular-nums">{showTemp(w.maxC, unit).slice(0, -1)}</span>}
              </p>
              {look ? (
                <button type="button" className="block w-full active:opacity-80" aria-label={`${look.name}, ${d.toLocaleDateString('en', { weekday: 'long' })}`} onClick={() => onOpen(look.id)}>
                  <FlatLay pieces={pieces(look)} className="aspect-3/4 rounded-md" />
                </button>
              ) : (
                <button type="button" onClick={() => onEmpty(day)} className="grid aspect-3/4 w-full place-items-center rounded-md border border-dashed border-white/16 text-sm text-muted hover:border-white/32 hover:text-ink">
                  Plan
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {desktop && <p className="mt-3 text-sm text-muted">Drag a look onto a day to plan it.</p>}
    </section>
  );
}

function Detail({ look, pieces, onClose }: { look: Look; pieces: Partial<Record<Slot, Matchable>>; onClose: () => void }) {
  const go = useNavigate();
  const list = Object.values(pieces);
  const missing = look.itemIds.length + look.storeProductIds.length - list.length;
  return (
    <div>
      <FlatLay pieces={pieces} size="photo" className="aspect-4/5 rounded-md" />
      {missing > 0 && <p className="mt-3 text-sm text-muted">{missing === 1 ? 'One piece' : `${missing} pieces`} in this look no longer exist.</p>}
      <p className="mt-4 text-muted">{look.rationale}</p>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <button
          type="button"
          className="btn btn-main"
          onClick={() => {
            showLook(look);
            onClose();
            void go('/match');
          }}
        >
          Open in Match
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => void logWear(look.itemIds, look.id).then(() => toast('Logged as worn today.'))}>
          Wore it today
        </button>
      </div>
      <div className="mt-6 space-y-4">
        <Field label="Name">
          <input className="field" defaultValue={look.name} maxLength={80} onBlur={(e) => e.target.value.trim() && e.target.value !== look.name && void putLook({ ...look, name: e.target.value.trim() })} />
        </Field>
        <Field label="Planned for">
          <input className="field" type="date" value={look.plannedDate ?? ''} onChange={(e) => void putLook({ ...look, plannedDate: e.target.value || undefined })} />
        </Field>
      </div>
      <button
        type="button"
        className="btn btn-bad mt-8"
        onClick={() => {
          onClose();
          void removeLook(look.id);
          toast(`Deleted ${look.name}`, { label: 'Undo', run: () => void putLook(look) });
        }}
      >
        <Trash2 size={18} /> Delete look
      </button>
    </div>
  );
}
