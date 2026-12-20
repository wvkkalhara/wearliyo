import { Check, Printer, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { GarmentImage, PadToggle } from '@/components/Garment';
import { PlaceSearch } from '@/components/Today';
import { Empty, Field, usePage } from '@/components/ui';
import { api } from '@/lib/api';
import { buzz } from '@/lib/haptics';
import { getState, newId, putPack, removePack, selectCloset, today, toast, useApp } from '@/lib/store';
import { buildPackingList, summarizeDays } from '@/shared/packing';
import { starterPieces } from '@/shared/sampleCatalog';
import type { PackingList, Place } from '@/shared/schemas';

const ESSENTIALS = ['Underwear and socks', 'Sleepwear', 'Phone charger', 'Toiletries', 'Documents'];
const FORECAST_DAYS = 16;
const span = (p: Pick<PackingList, 'startDate' | 'endDate'>) =>
  `${new Date(`${p.startDate}T12:00`).toLocaleDateString('en', { day: 'numeric', month: 'short' })} to ${new Date(`${p.endDate}T12:00`).toLocaleDateString('en', { day: 'numeric', month: 'short' })}`;
const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export default function Packing() {
  usePage('Packing');
  const packs = useApp((s) => s.packs);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = packs.find((p) => p.id === openId) ?? packs[0];
  return (
    <div className="grid gap-x-16 gap-y-10 pt-2 lg:grid-cols-[20rem_minmax(0,1fr)] lg:pt-0">
      <div className="no-print">
        <h1 className="title">Packing</h1>
        <p className="mt-2 mb-6 text-muted">A short list of pieces that all work together, chosen for the forecast. It stays available offline.</p>
        <NewTrip onMade={setOpenId} />
        {packs.length > 1 && (
          <ul className="mt-8 border-t border-line">
            {packs.map((p) => (
              <li key={p.id} className="border-b border-line">
                <button type="button" aria-pressed={p.id === open?.id} onClick={() => setOpenId(p.id)} className="flex min-h-13 w-full items-center justify-between gap-3 text-left text-muted hover:text-ink aria-pressed:text-ink">
                  <span className="truncate">{p.destination}</span>
                  <span className="shrink-0 text-sm">{span(p)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {open ? <List key={open.id} pack={open} /> : <Empty title="No trips yet">Enter where you are going and when.</Empty>}
    </div>
  );
}

function NewTrip({ onMade }: { onMade: (id: string) => void }) {
  const [place, setPlace] = useState<Place | null>(null);
  const [start, setStart] = useState(today());
  const [end, setEnd] = useState(addDays(today(), 4));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!place) return setError('Choose a place from the search results.');
    if (end < start) return setError('The return date is before you leave.');
    if (start > addDays(today(), FORECAST_DAYS - 1)) return setError(`Forecasts reach ${FORECAST_DAYS} days ahead. Come back closer to the trip.`);
    setError('');
    setBusy(true);
    try {
      const { weather } = await api.weather({ lat: place.lat, lon: place.lon });
      const days = weather.daily.filter((d) => d.date >= start && d.date <= end);
      const plan = buildPackingList(selectCloset(getState()), days);
      const now = Date.now();
      const pack: PackingList = {
        id: newId('pck'),
        destination: place.name,
        lat: place.lat,
        lon: place.lon,
        startDate: start,
        endDate: end,
        weatherSummary: summarizeDays(days),
        itemIds: plan.items.map((i) => i.id),
        checkedIds: [],
        outfitCount: plan.outfitCount,
        createdAt: now,
        updatedAt: now,
      };
      await putPack(pack);
      buzz('success');
      onMade(pack.id);
      setPlace(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">
      {place ? (
        <div className="flex items-center justify-between rounded-lg border border-white/14 py-1 pr-1 pl-3">
          <span>
            {place.name} <span className="text-muted">{place.country}</span>
          </span>
          <button type="button" className="btn btn-bare" onClick={() => setPlace(null)}>
            Change
          </button>
        </div>
      ) : (
        <PlaceSearch label="Where to" onPick={setPlace} />
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Leave">
          <input className="field" type="date" min={today()} value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="Return">
          <input className="field" type="date" min={start} value={end} onChange={(e) => setEnd(e.target.value)} />
        </Field>
      </div>
      {error && (
        <p role="alert" className="text-sm text-bad">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-main w-full" disabled={busy}>
        {busy ? 'Checking the forecast' : 'Make a packing list'}
      </button>
    </form>
  );
}

function List({ pack }: { pack: PackingList }) {
  const closet = useApp(selectCloset);
  const items = useMemo(() => {
    const all = new Map([...starterPieces, ...closet].map((p) => [p.id, p]));
    return pack.itemIds.flatMap((id) => all.get(id) ?? []);
  }, [closet, pack.itemIds]);
  const checked = new Set(pack.checkedIds);
  const toggle = (id: string) => {
    buzz('tick');
    void putPack({ ...pack, checkedIds: checked.has(id) ? pack.checkedIds.filter((x) => x !== id) : [...pack.checkedIds, id] });
  };
  const total = items.length + ESSENTIALS.length;
  const done = items.filter((i) => checked.has(i.id)).length + ESSENTIALS.filter((e) => checked.has(e)).length;
  const row = (id: string, label: string, image?: React.ReactNode, detail?: string) => (
    <li key={id} className="border-b border-line">
      <button type="button" role="checkbox" aria-checked={checked.has(id)} onClick={() => toggle(id)} className="group flex min-h-13 w-full items-center gap-4 py-1.5 text-left">
        <span className="grid size-6 shrink-0 place-items-center rounded-md border border-white/30 text-canvas group-aria-checked:border-ink group-aria-checked:bg-ink">{checked.has(id) && <Check size={16} strokeWidth={3} />}</span>
        {image}
        <span className="min-w-0 flex-1 group-aria-checked:text-muted group-aria-checked:line-through">
          <span className="block truncate">{label}</span>
          {detail && <span className="block truncate text-sm text-muted">{detail}</span>}
        </span>
      </button>
    </li>
  );
  return (
    <section aria-label={`Packing list for ${pack.destination}`}>
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1">
          <h2 className="title">{pack.destination}</h2>
          <p className="mt-2 text-muted">
            {span(pack)}. {pack.weatherSummary}.
          </p>
        </div>
        <PadToggle className="no-print" />
        <button type="button" aria-label="Print" title="Print" className="icon-btn no-print" onClick={() => print()}>
          <Printer size={18} />
        </button>
        <button
          type="button"
          aria-label="Delete trip"
          title="Delete trip"
          className="icon-btn no-print"
          onClick={() => {
            void removePack(pack.id);
            toast(`Deleted ${pack.destination}`, { label: 'Undo', run: () => void putPack(pack) });
          }}
        >
          <Trash2 size={18} />
        </button>
      </div>
      <p className="mt-5 text-lg">
        {items.length} pieces make {pack.outfitCount} {pack.outfitCount === 1 ? 'outfit' : 'outfits'}.
      </p>
      <div className="mt-3 flex items-center gap-3 text-sm text-muted">
        <span className="h-1.5 flex-1 rounded-full bg-white/10">
          <span className="block h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: `${(done / total) * 100}%` }} />
        </span>
        <span className="tabular-nums">
          {done} of {total} packed
        </span>
      </div>
      <div className="mt-6 grid gap-x-12 xl:grid-cols-2">
        <ul className="border-t border-line">{items.map((i) => row(i.id, i.title, <span className="pad size-12 shrink-0 rounded p-1"><GarmentImage piece={i} className="size-full" /></span>, i.inLaundry ? 'In the laundry right now' : undefined))}</ul>
        <ul className="xl:border-t xl:border-line">{ESSENTIALS.map((e) => row(e, e))}</ul>
      </div>
    </section>
  );
}
