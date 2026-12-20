import { analyzeHarmony, type Harmony } from './colorHarmony';
import type { Category, GarmentTags, Occasion, Slot } from './schemas';

/** Anything that can go in an outfit: a closet piece, a store garment or a starter sample. */
export interface Matchable extends GarmentTags {
  id: string;
  source: 'closet' | 'store' | 'sample';
  inLaundry?: boolean;
  /** Starter pieces picked for this wearer. They are suggested ahead of close alternatives. */
  favoured?: boolean;
  wearCount?: number;
  lastWornAt?: number;
}
export interface MatchContext {
  /** Ranks different top and bottom pairs, best first, instead of every shoe variation. */
  onePerPair?: boolean;
  occasion: Occasion;
  tempC: number;
  wet?: boolean;
  lockedIds?: string[];
  /** Same seed, same order. Leave it out for a strict best-first ranking. */
  seed?: number;
  avoid?: string[];
  now?: number;
}
export interface Outfit {
  pieces: Partial<Record<Slot, Matchable>>;
  score: number;
  harmony: Harmony;
  breakdown: { color: number; weather: number; occasion: number; pattern: number; freshness: number };
  rationale: string;
  signature: string;
  gaps: Slot[];
}

const OCCASION_FORMALITY: Record<Occasion, number> = { active: 1, travel: 2, everyday: 2.3, work: 3.5, evening: 3.8, formal: 4.6 };
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const needsLayer = (t: number) => t < 17;

export const slotOf = (c: Category): Slot => (c === 'onepiece' ? 'top' : c);

/** Small seeded generator, so one seed gives the same shuffle on every device. */
export function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function weatherFit(g: GarmentTags, tempC: number): number {
  const { min, max } = g.tempRangeC;
  if (tempC >= min && tempC <= max) return 1;
  const gap = tempC < min ? min - tempC : tempC - max;
  return clamp(1 - gap / 12);
}
export function occasionFit(g: GarmentTags, occasion: Occasion): number {
  return clamp(1 - Math.abs(g.formality - OCCASION_FORMALITY[occasion]) / 3);
}
function freshness(g: Matchable, now: number): number {
  return g.lastWornAt ? clamp((now - g.lastWornAt) / 86_400_000 / 5) : 1;
}
function unary(g: Matchable, ctx: MatchContext, now: number): number {
  return weatherFit(g, ctx.tempC) * 0.5 + occasionFit(g, ctx.occasion) * 0.35 + freshness(g, now) * 0.15;
}

export function scoreOutfit(pieces: Matchable[], ctx: MatchContext): Pick<Outfit, 'score' | 'harmony' | 'breakdown' | 'rationale'> {
  const now = ctx.now ?? Date.now();
  const avg = (f: (m: Matchable) => number) => pieces.reduce((s, p) => s + f(p), 0) / Math.max(1, pieces.length);
  const harmony = analyzeHarmony(pieces.map((p) => p.hexColors[0]!));
  const formality = pieces.map((p) => p.formality);
  const clash = pieces.length ? Math.max(...formality) - Math.min(...formality) : 0;
  const busy = pieces.filter((p) => p.pattern !== 'solid' && p.pattern !== 'texture').length;
  const breakdown = {
    color: harmony.score,
    weather: avg((p) => weatherFit(p, ctx.tempC)),
    occasion: clamp(avg((p) => occasionFit(p, ctx.occasion)) - Math.max(0, clash - 1.5) * 0.2),
    pattern: busy <= 1 ? 1 : busy === 2 ? 0.55 : 0.15,
    freshness: avg((p) => freshness(p, now)),
  };
  const score =
    breakdown.color * 0.34 + breakdown.weather * 0.26 + breakdown.occasion * 0.22 + breakdown.pattern * 0.1 + breakdown.freshness * 0.08;
  return { score: Math.round(score * 1000) / 1000, harmony, breakdown, rationale: explain(pieces, ctx, harmony, breakdown.weather) };
}

function explain(pieces: Matchable[], ctx: MatchContext, harmony: Harmony, weather: number): string {
  const temp = Math.round(ctx.tempC);
  const layer = pieces.find((p) => p.category === 'outerwear');
  const parts = pieces.length > 1 ? [harmony.note] : [];
  if (ctx.tempC >= 18 && weather < 0.5) parts.push(`On the warm side for ${temp}°C.`);
  else if (layer) parts.push(`The ${(layer.subCategory || 'layer').toLowerCase()} covers you at ${temp}°C.`);
  else if (ctx.tempC >= 24) parts.push(`Light enough for ${temp}°C.`);
  else if (needsLayer(ctx.tempC)) parts.push(`You'll want a layer at ${temp}°C.`);
  else parts.push(`Comfortable at ${temp}°C without a layer.`);
  if (ctx.wet) parts.push('Rain is likely, so take something waterproof.');
  return parts.join(' ');
}

/**
 * Deterministic matcher. Runs in the browser against IndexedDB and in the Worker with the same result.
 * Pieces in the laundry are skipped unless the person locked them.
 */
const favour = (pieces: Matchable[]): number => (0.12 * pieces.filter((p) => p.favoured).length) / pieces.length;

export function matchOutfits(items: Matchable[], ctx: MatchContext, limit = 6): Outfit[] {
  const now = ctx.now ?? Date.now();
  const context = { ...ctx, now };
  const locked = new Set(ctx.lockedIds ?? []);
  const bySlot: Record<Slot, Matchable[]> = { outerwear: [], top: [], bottom: [], shoes: [], accessory: [] };
  for (const item of items) if (!item.inLaundry || locked.has(item.id)) bySlot[slotOf(item.category)].push(item);

  const pool = (slot: Slot, n: number): Matchable[] => {
    const pinned = bySlot[slot].filter((i) => locked.has(i.id));
    if (pinned.length) return pinned.slice(0, 1);
    return [...bySlot[slot]]
      .sort((a, b) => unary(b, context, now) - unary(a, context, now) || a.id.localeCompare(b.id))
      .slice(0, n);
  };
  const isLocked = (slot: Slot) => bySlot[slot].some((i) => locked.has(i.id));
  const orNone = (list: Matchable[]): (Matchable | null)[] => (list.length ? list : [null]);

  const tops = orNone(pool('top', 14));
  const bottoms = orNone(pool('bottom', 12));
  const shoes = orNone(pool('shoes', 8));
  const layers = needsLayer(ctx.tempC) || isLocked('outerwear') ? pool('outerwear', 6) : [];
  const extras = pool('accessory', 5);

  const found: { pieces: Matchable[]; s: number }[] = [];
  for (const top of tops) {
    const under = top?.category === 'onepiece' && !isLocked('bottom') ? [null] : bottoms;
    for (const bottom of under) {
      for (const shoe of shoes) {
        const pieces = [top, bottom, shoe].filter((p): p is Matchable => p !== null);
        if (pieces.length) found.push({ pieces, s: scoreOutfit(pieces, context).score + favour(pieces) });
      }
    }
  }
  found.sort((a, b) => b.s - a.s);
  if (ctx.onePerPair) {
    // Keep only the best shoes for each top and bottom, so the next result is a different pair.
    const pairs = new Set<string>();
    for (let i = 0; i < found.length; i++) {
      const key = found[i]!.pieces.filter((p) => slotOf(p.category) !== 'shoes').map((p) => p.id).join('|');
      if (pairs.has(key)) found.splice(i--, 1);
      else pairs.add(key);
    }
  }

  const random = rng(ctx.seed ?? 1);
  const best = (base: Matchable[], options: Matchable[]): Matchable | undefined =>
    options
      .map((o) => ({ o, s: scoreOutfit([...base, o], context).score + favour([o]) + random() * 0.04 }))
      .sort((a, b) => b.s - a.s)[0]?.o;

  const avoid = new Set(ctx.avoid ?? []);
  const outfits: Outfit[] = found.slice(0, 60).map(({ pieces }) => {
    const full = [...pieces];
    const layer = best(full, layers);
    if (layer) full.push(layer);
    const extra = best(full, extras);
    if (extra && (isLocked('accessory') || weatherFit(extra, ctx.tempC) > 0.6)) full.push(extra);
    const map: Partial<Record<Slot, Matchable>> = {};
    for (const p of full) map[slotOf(p.category)] = p;
    const gaps: Slot[] = [];
    if (!map.top) gaps.push('top');
    if (!map.bottom && map.top?.category !== 'onepiece') gaps.push('bottom');
    if (!map.shoes) gaps.push('shoes');
    if (needsLayer(ctx.tempC) && !map.outerwear) gaps.push('outerwear');
    const signature = full
      .map((p) => p.id)
      .sort()
      .join('|');
    return { pieces: map, signature, gaps, ...scoreOutfit(full, context) };
  });

  // Good outfits stay near the top. The seed decides which good one comes first.
  return outfits
    .map((o) => ({ o, k: o.score + (ctx.seed === undefined ? 0 : random() * 0.09) - (avoid.has(o.signature) ? 0.5 : 0) }))
    .sort((a, b) => b.k - a.k || a.o.signature.localeCompare(b.o.signature))
    .slice(0, limit)
    .map((x) => x.o);
}

/** Picks the one store garment that best fills a gap or lifts the current outfit. */
export function suggestStorePiece(outfit: Outfit, store: Matchable[], ctx: MatchContext): { piece: Matchable; reason: string } | null {
  const current = Object.values(outfit.pieces);
  const wanted = outfit.gaps.length ? new Set(outfit.gaps) : null;
  const locked = new Set(ctx.lockedIds ?? []);
  let best: { piece: Matchable; score: number } | null = null;
  for (const piece of store) {
    const slot = slotOf(piece.category);
    if (wanted && !wanted.has(slot)) continue;
    const replaced = outfit.pieces[slot];
    if (replaced && locked.has(replaced.id)) continue;
    const score = scoreOutfit([...current.filter((p) => slotOf(p.category) !== slot), piece], ctx).score;
    if (!best || score > best.score) best = { piece, score };
  }
  if (!best || (!wanted && best.score <= outfit.score)) return null;
  return {
    piece: best.piece,
    reason: wanted ? `Nothing in your closet fills the ${slotOf(best.piece.category)} spot here.` : 'Works better with these pieces than the one shown.',
  };
}

/** Outfits built around one garment using the person's own pieces. */
export function completeTheLook(anchor: Matchable, closet: Matchable[], ctx: Omit<MatchContext, 'lockedIds'>, limit = 3): Outfit[] {
  const rest = closet.filter((c) => slotOf(c.category) !== slotOf(anchor.category));
  return matchOutfits([...rest, anchor], { ...ctx, lockedIds: [anchor.id] }, limit);
}
