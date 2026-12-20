import { Plus, SlidersHorizontal, WashingMachine } from 'lucide-react';
import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { GarmentImage, PadToggle, Tilt } from '@/components/Garment';
import { CATEGORY_NAMES, ItemDetail, ItemSheet } from '@/components/ItemEditor';
import { takeShared, Uploader, UploadQueue } from '@/components/Uploader';
import { Choices, Empty, Field, Go, IconButton, Sheet, useDesktop, usePage } from '@/components/ui';
import { buildAround } from '@/lib/match';
import { editItem, useApp } from '@/lib/store';
import { startersFor } from '@/shared/sampleCatalog';
import { CATEGORIES, SEASONS, type Category, type WardrobeItem } from '@/shared/schemas';
import type { Matchable } from '@/shared/matching';

type Sort = 'new' | 'most' | 'least' | 'color';
interface Filters {
  category: Category | 'all';
  season: (typeof SEASONS)[number] | 'all';
  laundry: 'all' | 'clean' | 'laundry';
  sort: Sort;
  q: string;
}
const SORTS: { value: Sort; label: string }[] = [
  { value: 'new', label: 'Newest' },
  { value: 'most', label: 'Most worn' },
  { value: 'least', label: 'Least worn' },
  { value: 'color', label: 'Light to dark' },
];
const light = (hex: string) => [1, 3, 5].reduce((s, i, n) => s + Number.parseInt(hex.slice(i, i + 2), 16) * [0.3, 0.6, 0.1][n]!, 0);

function filterItems(items: WardrobeItem[], f: Filters): WardrobeItem[] {
  const q = f.q.trim().toLowerCase();
  const out = items.filter(
    (i) =>
      (f.category === 'all' || i.category === f.category) &&
      (f.season === 'all' || i.seasons.includes(f.season)) &&
      (f.laundry === 'all' || i.inLaundry === (f.laundry === 'laundry')) &&
      (!q || `${i.title} ${i.subCategory} ${i.primaryColors.join(' ')} ${i.materialGuess}`.toLowerCase().includes(q)),
  );
  if (f.sort === 'most') out.sort((a, b) => b.wearCount - a.wearCount);
  if (f.sort === 'least') out.sort((a, b) => a.wearCount - b.wearCount);
  if (f.sort === 'color') out.sort((a, b) => light(b.hexColors[0]!) - light(a.hexColors[0]!));
  return out;
}

export default function Wardrobe() {
  usePage('Wardrobe');
  const desktop = useDesktop();
  const items = useApp((s) => s.items);
  const loaded = useApp((s) => s.loaded);
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const [files, setFiles] = useState<File[]>();
  const [selected, setSelected] = useState<string | null>(null);
  const [f, setF] = useState<Filters>({ category: 'all', season: 'all', laundry: 'all', sort: 'new', q: '' });
  const set = (p: Partial<Filters>) => setF((x) => ({ ...x, ...p }));
  const shown = useMemo(() => filterItems(items, f), [items, f]);

  useEffect(() => {
    if (!loaded) return;
    const item = params.get('item');
    if (params.get('add')) {
      setFiles(undefined);
      setAdding(true);
    } else if (params.get('shared')) {
      void takeShared().then((s) => {
        setFiles(s);
        setAdding(true);
      });
    } else if (item) setSelected(item);
    else return;
    setParams({}, { replace: true });
  }, [params, loaded]);

  const open = (list?: File[]) => {
    setFiles(list);
    setAdding(true);
  };
  const props = { items, shown, f, set, open, selected, setSelected };
  return (
    <>
      {loaded && !items.length ? <Starter onAdd={() => open()} /> : desktop ? <DesktopWardrobe {...props} /> : <MobileWardrobe {...props} />}
      <Uploader open={adding} onClose={() => setAdding(false)} initial={files} />
      {(!desktop || !items.length) && <ItemSheet id={selected} onClose={() => setSelected(null)} />}
    </>
  );
}

interface ViewProps {
  items: WardrobeItem[];
  shown: WardrobeItem[];
  f: Filters;
  set: (p: Partial<Filters>) => void;
  open: (files?: File[]) => void;
  selected: string | null;
  setSelected: (id: string | null) => void;
}
const categoryOptions = [{ value: 'all' as const, label: 'All' }, ...CATEGORIES.map((value) => ({ value, label: CATEGORY_NAMES[value] }))];
const seasonOptions = [{ value: 'all' as const, label: 'Any season' }, ...SEASONS.map((value) => ({ value, label: value[0]!.toUpperCase() + value.slice(1) }))];
const laundryOptions = [
  { value: 'all' as const, label: 'Everything' },
  { value: 'clean' as const, label: 'Clean' },
  { value: 'laundry' as const, label: 'In the laundry' },
];

function Tile({ item, on, onOpen }: { item: WardrobeItem; on?: boolean; onOpen: () => void }) {
  return (
    <li className="group relative">
      <Tilt>
        <button type="button" onClick={onOpen} aria-pressed={on} className="pad block aspect-4/5 w-full rounded-md outline-offset-2 active:opacity-80 aria-pressed:outline-2 aria-pressed:outline-accent">
          <GarmentImage piece={{ ...item, source: 'closet' }} className={`size-full p-[8%] ${item.inLaundry ? 'opacity-45' : ''}`} />
        </button>
        <PadToggle className="absolute top-0 left-0 hidden !text-(--pad-ink) opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 lg:grid" />
        <IconButton
          label={item.inLaundry ? `${item.title} is clean again` : `Put ${item.title} in the laundry`}
          aria-pressed={item.inLaundry}
          onClick={() => void editItem(item.id, { inLaundry: !item.inLaundry })}
          className={`absolute top-0 right-0 ${item.inLaundry ? '!text-(--pad-ink)' : 'hidden !text-(--pad-ink) opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 lg:grid'}`}
        >
          <WashingMachine size={17} />
        </IconButton>
      </Tilt>
      <p className="mt-2 truncate text-sm">{item.title}</p>
    </li>
  );
}

function Nothing({ set }: Pick<ViewProps, 'set'>) {
  return (
    <Empty
      title="No pieces match"
      action={
        <button type="button" className="btn btn-quiet" onClick={() => set({ category: 'all', season: 'all', laundry: 'all', q: '' })}>
          Clear filters
        </button>
      }
    />
  );
}

function MobileWardrobe({ items, shown, f, set, open, setSelected }: ViewProps) {
  const [more, setMore] = useState(false);
  const active = Number(f.season !== 'all') + Number(f.laundry !== 'all') + Number(f.sort !== 'new');
  return (
    <div>
      <div className="flex items-center gap-1 pt-2 pb-3">
        <h1 className="title flex-1">Wardrobe</h1>
        <PadToggle />
        <IconButton label={active ? `Filter and sort, ${active} on` : 'Filter and sort'} onClick={() => setMore(true)} className={active ? '!text-accent' : ''}>
          <SlidersHorizontal size={19} />
        </IconButton>
      </div>
      <UploadQueue onOpen={setSelected} />
      <Choices label="Type" value={f.category} options={categoryOptions} onChange={(category) => set({ category })} />
      <p className="my-3 text-sm text-muted">
        {shown.length === items.length ? `${items.length} ${items.length === 1 ? 'piece' : 'pieces'}` : `${shown.length} of ${items.length} pieces`}
      </p>
      {shown.length ? (
        <ul className="lazy-grid grid grid-cols-2 gap-x-3 gap-y-5 min-[480px]:grid-cols-3">
          {shown.map((i) => (
            <Tile key={i.id} item={i} onOpen={() => setSelected(i.id)} />
          ))}
        </ul>
      ) : (
        <Nothing set={set} />
      )}
      <button type="button" aria-label="Add clothes" onClick={() => open()} className="btn btn-main fixed right-4 bottom-[calc(var(--nav-h)+1rem)] z-20 !min-h-13 !rounded-full !px-5 shadow-xl shadow-black/50">
        <Plus size={20} /> Add
      </button>
      <Sheet open={more} onClose={() => setMore(false)} title="Filter and sort">
        <div className="space-y-6">
          <Choices wrap label="Sort" value={f.sort} options={SORTS} onChange={(sort) => set({ sort })} />
          <Choices wrap label="Season" value={f.season} options={seasonOptions} onChange={(season) => set({ season })} />
          <Choices wrap label="Laundry" value={f.laundry} options={laundryOptions} onChange={(laundry) => set({ laundry })} />
        </div>
      </Sheet>
    </div>
  );
}

function DesktopWardrobe({ items, shown, f, set, open, selected, setSelected }: ViewProps) {
  const [over, setOver] = useState(false);
  const item = items.find((i) => i.id === selected);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (e.dataTransfer.files.length) open([...e.dataTransfer.files]);
  };
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('dialog[open]') && setSelected(null);
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, []);
  const count = (c: Category | 'all') => (c === 'all' ? items.length : items.filter((i) => i.category === c).length);
  return (
    <div
      className={`grid gap-8 ${item ? 'grid-cols-[11rem_minmax(0,1fr)_22rem]' : 'grid-cols-[11rem_minmax(0,1fr)]'}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setOver(false)}
      onDrop={drop}
    >
      <aside aria-label="Filters" className="sticky top-8 h-fit space-y-6">
        <button type="button" className="btn btn-main w-full" onClick={() => open()}>
          <Plus size={18} /> Add clothes
        </button>
        <ul>
          {categoryOptions.map((o) => (
            <li key={o.value}>
              <button type="button" aria-pressed={f.category === o.value} onClick={() => set({ category: o.value })} className="flex h-9 w-full items-center justify-between text-[0.9375rem] text-muted hover:text-ink aria-pressed:text-ink aria-pressed:underline aria-pressed:decoration-accent aria-pressed:decoration-2 aria-pressed:underline-offset-6">
                {o.label} <span className="tabular-nums">{count(o.value)}</span>
              </button>
            </li>
          ))}
        </ul>
        <Field label="Season">
          <select className="field" value={f.season} onChange={(e) => set({ season: e.target.value as Filters['season'] })}>
            {seasonOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Laundry">
          <select className="field" value={f.laundry} onChange={(e) => set({ laundry: e.target.value as Filters['laundry'] })}>
            {laundryOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
      </aside>
      <div className="min-w-0">
        <div className="mb-6 flex items-center gap-3">
          <h1 className="title mr-auto">Wardrobe</h1>
          <input className="field !w-52" type="search" aria-label="Filter by name or colour" placeholder="Name or colour" value={f.q} onChange={(e) => set({ q: e.target.value })} />
          <select className="field !w-40" aria-label="Sort" value={f.sort} onChange={(e) => set({ sort: e.target.value as Sort })}>
            {SORTS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <PadToggle />
        </div>
        <UploadQueue onOpen={setSelected} />
        {over && <p className="mb-4 rounded-xl border border-dashed border-accent bg-accent/8 p-8 text-center">Drop to add these photos</p>}
        {shown.length ? (
          <ul className="lazy-grid grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-5 gap-y-7">
            {shown.map((i) => (
              <Tile key={i.id} item={i} on={i.id === selected} onOpen={() => setSelected(i.id === selected ? null : i.id)} />
            ))}
          </ul>
        ) : (
          <Nothing set={set} />
        )}
      </div>
      {item && (
        <aside aria-label={item.title} className="sticky top-8 h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain border-l border-line pr-1 pl-6">
          <h2 className="mb-4 font-display text-2xl">{item.title}</h2>
          <ItemDetail key={item.id} item={item} onClose={() => setSelected(null)} />
        </aside>
      )}
    </div>
  );
}

/** First visit. The starter pieces work in every tool, so nobody has to upload before they can look around. */
function Starter({ onAdd }: { onAdd: () => void }) {
  const go = useNavigate();
  const wear = (p: Matchable) => {
    buildAround(p.id);
    void go('/match');
  };
  const wearer = useApp((s) => s.prefs.wearer);
  return (
    <div>
      <UploadQueue onOpen={() => undefined} />
      <div className="max-w-2xl pt-4 pb-8">
        <h1 className="title">Start with the clothes you wore this week</h1>
        <p className="mt-3 text-muted">Five tops, two bottoms and a pair of shoes is enough for a good match. Until then you can try everything with these starter pieces. Tap one to build an outfit around it.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" className="btn btn-main" onClick={onAdd}>
            <Plus size={18} /> Add clothes
          </button>
          <Go to="/match" className="btn btn-quiet">
            Try Match first
          </Go>
          <PadToggle />
        </div>
      </div>
      <ul className="lazy-grid grid grid-cols-2 gap-x-3 gap-y-5 min-[480px]:grid-cols-3 lg:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] lg:gap-x-5 lg:gap-y-7">
        {startersFor(wearer).map((p, i) => (
          <li key={p.id}>
            <button type="button" onClick={() => wear(p)} className="pad block aspect-4/5 w-full rounded-md active:opacity-80">
              <GarmentImage piece={p} eager={i < 4} className="size-full p-[8%]" />
            </button>
            <p className="mt-2 truncate text-sm text-muted">{p.title}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
