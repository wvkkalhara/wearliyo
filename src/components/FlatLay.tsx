import type { CSSProperties, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { Matchable } from '@/shared/matching';
import type { Slot } from '@/shared/schemas';
import { calm } from '@/lib/haptics';
import { GarmentImage } from './Garment';

type Pieces = Partial<Record<Slot, Matchable>>;
type Spot = [left: number, top: number, width: number, height: number, tilt: number];

/** Clothes laid out on a floor: the layer tucked under the top, trousers below, shoes and extras at the edges. */
function spotsFor(p: Pieces): Record<Slot, Spot> {
  const layer = Boolean(p.outerwear);
  const dress = p.top?.category === 'onepiece';
  const solo = Boolean(p.top) && !dress && !p.bottom && !p.outerwear && !p.shoes && !p.accessory;
  return {
    outerwear: layer ? [3, 5, 44, 50, -4] : [3, 6, 21, 30, 0],
    top: solo ? [5, 6, 62, 74, 0] : dress ? [layer ? 40 : 26, 6, 48, 82, 1] : [layer ? 42 : 25, 4, 50, 45, layer ? 2 : 0],
    bottom: [31, 45, 37, 53, 0],
    shoes: [70, 66, 27, 28, 6],
    accessory: [4, 64, 25, 28, -8],
  };
}
const ORDER: Slot[] = ['bottom', 'outerwear', 'top', 'shoes', 'accessory'];

export function FlatLay({ pieces, size = 'thumb', live, className = '', children, eager, backdrop }: { pieces: Pieces; size?: 'thumb' | 'photo'; live?: boolean; className?: string; children?: (slot: Slot, style: CSSProperties) => ReactNode; eager?: boolean; backdrop?: ReactNode }) {
  const spots = spotsFor(pieces);
  return (
    <div className={`pad relative overflow-hidden ${className}`}>
      {backdrop}
      {ORDER.map((slot) => {
        const p = pieces[slot];
        const [l, t, w, h, tilt] = spots[slot];
        const box: CSSProperties = { left: `${l}%`, top: `${t}%`, width: `${w}%`, height: `${h}%` };
        return (
          <div key={slot} className="contents">
            {p && (
              <div className="absolute" data-piece style={{ ...box, rotate: `${tilt}deg`, ...(live ? { viewTransitionName: `slot-${slot}`, viewTransitionClass: 'reel' } : {}) } as CSSProperties}>
                <GarmentImage piece={p} size={size} eager={eager} className="size-full drop-shadow-[0_10px_16px_rgb(0_0_0/0.28)]" />
              </div>
            )}
            {children?.(slot, box)}
          </div>
        );
      })}
    </div>
  );
}

/** Runs a change so each slot swaps like a reel. Browsers without view transitions change at once. */
export function withReels(change: () => void): void {
  if (!document.startViewTransition || calm()) return change();
  document.startViewTransition(async () => {
    flushSync(change);
    const images = [...document.querySelectorAll<HTMLImageElement>('[data-piece] img')];
    await Promise.race([Promise.all(images.map((i) => i.decode().catch(() => undefined))), new Promise((r) => setTimeout(r, 250))]);
  });
}
