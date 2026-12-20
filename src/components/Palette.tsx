import { themeList } from '@/config/themes';
import { chooseTheme } from '@/lib/theme';
import { CornerDownLeft, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { guides } from '@/config/guides';
import { buildAround, shuffle } from '@/lib/match';
import { selectCloset, setPrefs, useApp } from '@/lib/store';
import { productImage } from '@/shared/sampleCatalog';
import { MORE } from '@/shells/links';
import { GarmentImage } from './Garment';
import { Sheet } from './ui';

interface Hit {
  id: string;
  group: string;
  label: string;
  detail?: string;
  image?: ReactNode;
  run: () => void;
}
export function Palette({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Search" desktop="center" width="36rem">
      {open && <Results onClose={onClose} />}
    </Sheet>
  );
}

function Results({ onClose }: { onClose: () => void }) {
  const go = useNavigate();
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const closet = useApp(selectCloset);
  const products = useApp((s) => s.products);
  const pad = useApp((s) => s.prefs.padTheme);

  const all = useMemo<Hit[]>(() => {
    const page = (label: string, to: string): Hit => ({ id: to, group: 'Go to', label, run: () => void go(to) });
    return [
      { id: 'shuffle', group: 'Do', label: 'Shuffle an outfit', run: () => (shuffle(), void go('/match')) },
      { id: 'add', group: 'Do', label: 'Add clothes', run: () => void go('/wardrobe?add=1') },
      ...themeList.map((t) => ({ id: `theme-${t.id}`, group: 'Do' as const, label: `${t.name} colour theme`, run: () => chooseTheme(t.id) })),
      { id: 'pad', group: 'Do', label: pad === 'slate' ? 'Light garment background' : 'Dark garment background', run: () => setPrefs({ padTheme: pad === 'slate' ? 'alabaster' : 'slate' }) },
      page('Wardrobe', '/wardrobe'),
      page('Match', '/match'),
      page('Lookbook', '/lookbook'),
      page('Shop', '/shop'),
      page('Bag', '/bag'),
      ...MORE.map((m) => page(m.label, m.to)),
      page('Account', '/account'),
      ...products.map((p) => ({ id: p.id, group: 'Shop', label: p.title, detail: p.shortSummary, image: <img src={productImage(p)} alt="" className="size-full object-contain" />, run: () => void go(`/shop/${p.slug}`) })),
      ...closet.map((i) => ({
        id: i.id,
        group: i.source === 'sample' ? 'Starter pieces' : 'Wardrobe',
        label: i.title,
        detail: i.primaryColors.join(', '),
        image: <GarmentImage piece={i} className="size-full" />,
        run: () => (i.source === 'sample' ? (buildAround(i.id), void go('/match')) : void go(`/wardrobe?item=${i.id}`)),
      })),
      ...guides.map((g) => ({ id: g.slug, group: 'Guides', label: g.title, run: () => void go(`/guides/${g.slug}`) })),
    ];
  }, [closet, products, pad]);

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = (words.length ? all.filter((h) => words.every((w) => `${h.label} ${h.detail ?? ''} ${h.group}`.toLowerCase().includes(w))) : all.slice(0, 14)).slice(0, 30);
  useEffect(() => setAt(0), [q]);
  useEffect(() => {
    void list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const run = (h: Hit | undefined) => {
    if (!h) return;
    onClose();
    h.run();
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') setAt((i) => Math.min(hits.length - 1, i + 1));
    else if (e.key === 'ArrowUp') setAt((i) => Math.max(0, i - 1));
    else if (e.key === 'Enter') run(hits[at]);
    else return;
    e.preventDefault();
  };
  return (
    <div onKeyDown={key}>
      <div className="sticky top-0 z-10 bg-surface pb-2">
        <Search size={18} className="pointer-events-none absolute top-3.5 left-3 text-muted" />
        <input
          autoFocus
          className="field !pl-10"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Pieces, products, pages"
          role="combobox"
          aria-label="Search"
          aria-expanded
          aria-controls="palette-list"
          aria-activedescendant={hits[at] ? `hit-${hits[at].id}` : undefined}
          enterKeyHint="go"
          autoComplete="off"
        />
      </div>
      <ul ref={list} id="palette-list" role="listbox" aria-label="Results" className="min-h-48">
        {hits.map((h, i) => (
          <li key={`${h.group}-${h.id}`} role="presentation">
            {h.group !== hits[i - 1]?.group && <p className="px-2 pt-3 pb-1 text-sm text-muted">{h.group}</p>}
            <div
              id={`hit-${h.id}`}
              role="option"
              aria-selected={i === at}
              onClick={() => run(h)}
              onPointerMove={(e) => e.pointerType === 'mouse' && setAt(i)}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 py-1 select-none active:bg-white/8 lg:aria-selected:bg-white/8"
            >
              {h.image && <span className="pad size-10 shrink-0 rounded p-1">{h.image}</span>}
              <span className="min-w-0 flex-1">
                <span className="block truncate">{h.label}</span>
                {h.detail && <span className="block truncate text-sm text-muted">{h.detail}</span>}
              </span>
              {i === at && <CornerDownLeft size={16} className="hidden text-muted lg:block" />}
            </div>
          </li>
        ))}
        {!hits.length && <li className="py-10 text-center text-muted">Nothing matches “{q}”.</li>}
      </ul>
    </div>
  );
}
