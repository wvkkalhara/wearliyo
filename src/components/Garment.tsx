import { Contrast } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { colorName } from '@/shared/colorHarmony';
import type { Matchable, Outfit } from '@/shared/matching';
import { calm } from '@/lib/haptics';
import { peekPiece, pieceUrl } from '@/lib/outfitCardExport';
import { setPrefs, useApp } from '@/lib/store';
import { IconButton } from './ui';

export function usePieceUrl(p: Pick<Matchable, 'id' | 'source'>, size: 'thumb' | 'photo'): string | null | undefined {
  const [loaded, setLoaded] = useState<{ id: string; url: string | null } | null>(null);
  // A photo can arrive after the piece itself, for example from another device.
  const version = useApp((s) => (p.source === 'store' ? s.products.length : p.source === 'closet' ? s.items.find((i) => i.id === p.id)?.imageKey : ''));
  const signedIn = useApp((s) => Boolean(s.session));
  const ready = peekPiece(p, size);
  useEffect(() => {
    if (ready) return;
    let live = true;
    const done = (url: string | null) => live && setLoaded({ id: p.id, url });
    void pieceUrl(p, size).then(done, () => done(null));
    return () => {
      live = false;
    };
  }, [p.id, p.source, size, version, signedIn, ready]);
  return ready ?? (loaded?.id === p.id ? loaded.url : undefined);
}

export function GarmentImage({ piece, size = 'thumb', className = '', eager }: { piece: Pick<Matchable, 'id' | 'source' | 'title'> & { hexColors?: string[] }; size?: 'thumb' | 'photo'; className?: string; eager?: boolean }) {
  const url = usePieceUrl(piece, size);
  if (url === null)
    return (
      <span role="img" aria-label={piece.title} className={`grid place-items-center text-center text-sm ${className}`} style={{ color: 'var(--pad-ink)' }}>
        <span>
          <span className="mx-auto mb-2 block size-10 rounded-full" style={{ background: piece.hexColors?.[0] }} />
          Photo not on this device
        </span>
      </span>
    );
  if (!url) return <span className={className} />;
  return <img src={url} alt={piece.title} loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : 'auto'} draggable={false} className={`object-contain ${className}`} />;
}

/** Switches every garment between a dark and a light background, so black and white pieces both stay visible. */
export function PadToggle({ className = '' }: { className?: string }) {
  const pad = useApp((s) => s.prefs.padTheme);
  return (
    <IconButton label={pad === 'slate' ? 'Use a light background' : 'Use a dark background'} className={className} onClick={() => setPrefs({ padTheme: pad === 'slate' ? 'alabaster' : 'slate' })}>
      <Contrast size={18} />
    </IconButton>
  );
}

/** Leans slightly toward the pointer. Mouse only, and off when motion is reduced. */
export function Tilt({ children, className = '', max = 5 }: { children: ReactNode; className?: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || calm()) return;
    const r = ref.current!.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    ref.current!.style.transform = `perspective(900px) rotateX(${-y * max}deg) rotateY(${x * max}deg)`;
  };
  return (
    <div
      ref={ref}
      className={`tilt ${className}`}
      onPointerMove={move}
      onPointerLeave={() => {
        ref.current!.style.transform = '';
      }}
    >
      {children}
    </div>
  );
}

/** The outfit's colours in the order they are worn, with how they relate. */
export function HarmonyBar({ list, harmony }: { list: Matchable[]; harmony: Outfit['harmony'] }) {
  if (list.length < 2) return null;
  return (
    <div>
      <div className="flex h-9 overflow-hidden rounded-md" role="img" aria-label={`Colours: ${list.map((p) => colorName(p.hexColors[0]!)).join(', ')}`}>
        {list.map((p) => (
          <span key={p.id} className="flex-1 border-y border-white/10 first:border-l last:border-r" style={{ background: p.hexColors[0] }} />
        ))}
      </div>
      <p className="mt-2.5 text-[0.9375rem]">
        <strong className="font-semibold">{harmony.type}.</strong> <span className="text-muted">{harmony.note}</span>
      </p>
    </div>
  );
}

const PARTS = { color: 'Colour', weather: 'Weather', occasion: 'Occasion', pattern: 'Pattern', freshness: 'Not worn lately' } as const;
export function ScoreParts({ breakdown }: { breakdown: Outfit['breakdown'] }) {
  return (
    <dl className="space-y-2 text-sm">
      {(Object.keys(PARTS) as (keyof typeof PARTS)[]).map((k) => (
        <div key={k} className="grid grid-cols-[7.5rem_1fr_2.25rem] items-center gap-3">
          <dt className="text-muted">{PARTS[k]}</dt>
          <dd className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round(breakdown[k] * 100)}%` }} />
          </dd>
          <dd className="text-right tabular-nums">{Math.round(breakdown[k] * 100)}</dd>
        </div>
      ))}
    </dl>
  );
}
