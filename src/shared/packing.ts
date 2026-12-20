import { analyzeHarmony } from './colorHarmony';
import { slotOf, weatherFit, type Matchable } from './matching';
import type { DayWeather } from './schemas';

export interface PackingResult {
  items: Matchable[];
  outfitCount: number;
  summary: string;
  gaps: string[];
}

const busy = (m: Matchable) => m.pattern !== 'solid' && m.pattern !== 'texture';
const compatible = (a: Matchable, b: Matchable) =>
  analyzeHarmony([a.hexColors[0]!, b.hexColors[0]!]).score >= 0.6 && Math.abs(a.formality - b.formality) <= 2 && !(busy(a) && busy(b));

/** Counts distinct top, bottom and shoe outfits. One-pieces only need shoes. */
export function countOutfits(items: Matchable[]): number {
  const of = (c: Matchable['category']) => items.filter((i) => i.category === c);
  const shoes = of('shoes');
  const withShoes = (p: Matchable) => (shoes.length ? shoes.filter((s) => compatible(s, p)).length : 1);
  let n = 0;
  for (const t of of('top')) for (const b of of('bottom')) if (compatible(t, b)) n += withShoes(b);
  for (const o of of('onepiece')) n += withShoes(o);
  return n;
}

export function summarizeDays(days: DayWeather[]): string {
  if (!days.length) return 'No forecast yet';
  const min = Math.round(Math.min(...days.map((d) => d.minC)));
  const max = Math.round(Math.max(...days.map((d) => d.maxC)));
  const wet = days.filter((d) => d.rainMm >= 1).length;
  return `${min} to ${max}°C, ${wet === 0 ? 'dry' : `rain on ${wet} of ${days.length} days`}`;
}

/** Greedy capsule: each pick is the piece that unlocks the most new outfits for the weather. */
export function buildPackingList(closet: Matchable[], days: DayWeather[], maxItems?: number): PackingResult {
  const nights = Math.max(1, days.length);
  const avg = days.length ? days.reduce((s, d) => s + (d.minC + d.maxC) / 2, 0) / days.length : 20;
  const coldest = days.length ? Math.min(...days.map((d) => d.minC)) : 15;
  const clean = closet.filter((c) => !c.inLaundry && weatherFit(c, avg) > 0.35);
  const quota = {
    top: Math.min(6, Math.max(2, Math.ceil(nights * 0.6))),
    bottom: Math.min(4, Math.max(1, Math.ceil(nights * 0.35))),
    shoes: nights > 3 ? 2 : 1,
    outerwear: coldest < 8 ? 2 : coldest < 17 ? 1 : 0,
    accessory: 1,
  };
  const total = maxItems ?? quota.top + quota.bottom + quota.shoes + quota.outerwear + quota.accessory;
  const used = { top: 0, bottom: 0, shoes: 0, outerwear: 0, accessory: 0 };
  const picked: Matchable[] = [];

  const value = (c: Matchable) => {
    const ref = c.category === 'outerwear' ? coldest : avg;
    const pairs = clean.filter((o) => slotOf(o.category) !== slotOf(c.category) && compatible(o, c)).length;
    return (countOutfits([...picked, c]) - countOutfits(picked)) * 10 + pairs + weatherFit(c, ref) * 6 + c.neutrality * 3;
  };
  // Visit slots in rounds so the capsule stays balanced from the first pick.
  let progress = true;
  while (progress && picked.length < total) {
    progress = false;
    for (const slot of ['top', 'bottom', 'shoes', 'outerwear', 'accessory'] as const) {
      if (used[slot] >= quota[slot] || picked.length >= total) continue;
      const best = clean
        .filter((c) => slotOf(c.category) === slot && !picked.includes(c))
        .map((c) => ({ c, v: value(c) }))
        .sort((a, b) => b.v - a.v || a.c.id.localeCompare(b.c.id))[0];
      if (!best) continue;
      picked.push(best.c);
      used[slot] += 1;
      progress = true;
    }
  }
  const gaps: string[] = [];
  if (quota.outerwear > 0 && used.outerwear === 0) gaps.push(`Nothing warm enough to layer at ${Math.round(coldest)}°C`);
  if (used.shoes === 0) gaps.push('No shoes that suit this forecast');
  if (used.bottom === 0 && !picked.some((p) => p.category === 'onepiece')) gaps.push('No bottoms that suit this forecast');
  if (days.some((d) => d.rainMm >= 4)) gaps.push('Heavy rain expected, so pack a waterproof');
  return { items: picked, outfitCount: countOutfits(picked), summary: summarizeDays(days), gaps };
}
