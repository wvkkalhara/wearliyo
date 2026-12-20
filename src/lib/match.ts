import { useMemo, useSyncExternalStore } from 'react';
import { matchOutfits, scoreOutfit, slotOf, suggestStorePiece, type Matchable, type Outfit } from '@/shared/matching';
import { productToMatchable } from '@/shared/sampleCatalog';
import { SLOTS, type Lookbook, type Occasion, type Slot, type Suits } from '@/shared/schemas';
import { buzz } from './haptics';
import { getState, newId, putItem, putLook, selectCloset, setPrefs, useApp } from './store';
import { currentTemp, isWet, useWeather } from './weather';

interface MatchState {
  occasion: Occasion;
  /** Chosen piece for each slot. Null means the slot is left empty on purpose. */
  picks: Partial<Record<Slot, string | null>>;
  locks: Slot[];
  seed: number;
  seen: string[];
  /** Store pieces being tried on alongside the closet. */
  trying: string[];
  /** Goes up once per shuffle, so views can animate that and nothing else. */
  spin: number;
  /** 0 is the best pair, 1 the next best. Null once the person changes a piece or shuffles. */
  rank: number | null;
  /** Pieces ruled out for now that have no laundry setting of their own, such as starter pieces. */
  skipped: string[];
}
let m: MatchState = { occasion: 'everyday', picks: {}, locks: [], seed: 1, seen: [], trying: [], spin: 0, rank: 0, skipped: [] };
const listeners = new Set<() => void>();
const set = (patch: Partial<MatchState>) => {
  m = { ...m, ...patch };
  for (const l of listeners) l();
};
export const useMatchState = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => m);
export const getMatch = () => m;

function pool(): Matchable[] {
  const s = getState();
  const tries = s.products.filter((p) => m.trying.includes(p.id)).map(productToMatchable);
  return [...selectCloset(s), ...tries].filter((p) => !m.skipped.includes(p.id));
}
const context = () => ({ occasion: m.occasion, tempC: currentTemp(), wet: isWet() });
const lockedIds = () => m.locks.flatMap((s) => m.picks[s] ?? []);

function apply(o: Outfit): void {
  const picks: MatchState['picks'] = {};
  // A locked slot keeps its choice, including a deliberate "nothing here".
  for (const s of SLOTS) picks[s] = m.locks.includes(s) ? (m.picks[s] ?? null) : (o.pieces[s]?.id ?? null);
  set({ picks, seen: [...m.seen, o.signature].slice(-12) });
}
export function shuffle(): void {
  const seed = m.seed + 1;
  const [best] = matchOutfits(pool(), { ...context(), lockedIds: lockedIds(), seed, avoid: m.seen }, 1);
  if (!best) return;
  buzz('tick');
  set({ seed, spin: m.spin + 1, rank: null });
  apply(best);
}
/** Best match without the surprise. Used when the weather, occasion or closet changes. */
export function settle(): void {
  const [best] = ranked();
  set({ rank: 0 });
  if (best) apply(best);
}
const RANKS = 12;
/** Available pairs, best first. */
const ranked = () => matchOutfits(pool(), { ...context(), lockedIds: lockedIds(), onePerPair: true }, RANKS);

/** Steps down to the next best pair, and back to the best one after the last. */
export function nextBest(): void {
  const list = ranked();
  if (!list.length) return;
  const rank = m.rank === null ? 0 : (m.rank + 1) % list.length;
  buzz('tick');
  set({ rank, spin: m.spin + 1 });
  apply(list[rank]!);
}
/** Takes one piece out and shows the best pair that is left. */
export async function notAvailable(piece: Matchable): Promise<() => void> {
  const slot = slotOf(piece.category);
  set({ locks: m.locks.filter((s) => s !== slot), picks: { ...m.picks, [slot]: undefined } });
  const item = getState().items.find((i) => i.id === piece.id);
  if (item) await putItem({ ...item, inLaundry: true });
  else set({ skipped: [...m.skipped, piece.id] });
  settle();
  return () => {
    const now = getState().items.find((i) => i.id === piece.id);
    void (async () => {
      if (now) await putItem({ ...now, inLaundry: false });
      set({ skipped: m.skipped.filter((id) => id !== piece.id) });
      settle();
    })();
  };
}
/** Puts girls' or boys' pieces first, and redoes the starter outfit to suit. */
export function setWearer(wearer: Suits): void {
  setPrefs({ wearer });
  if (!getState().items.length) resetMatch();
  settle();
}
export function setOccasion(occasion: Occasion): void {
  set({ occasion, seen: [] });
  settle();
}
export function pick(slot: Slot, id: string | null): void {
  if (m.picks[slot] === id) return;
  set({ picks: { ...m.picks, [slot]: id }, rank: null });
}
export function toggleLock(slot: Slot): void {
  buzz('lock');
  set({ locks: m.locks.includes(slot) ? m.locks.filter((s) => s !== slot) : [...m.locks, slot] });
}
/** Puts one piece into the outfit, locks it, and matches the rest around it. */
export function buildAround(id: string, fromStore = false): void {
  if (fromStore && !m.trying.includes(id)) set({ trying: [...m.trying, id] });
  const piece = pool().find((p) => p.id === id);
  if (!piece) return;
  const slot = slotOf(piece.category);
  set({ picks: { [slot]: id }, locks: [slot], seen: [] });
  settle();
}
export function wearStorePiece(id: string): void {
  set({ trying: [...new Set([...m.trying, id])] });
  const piece = pool().find((p) => p.id === id);
  if (piece) pick(slotOf(piece.category), id);
}
export function showLook(look: Lookbook): void {
  set({ trying: look.storeProductIds, occasion: look.occasion, locks: [] });
  const byId = new Map(pool().map((p) => [p.id, p]));
  const picks: MatchState['picks'] = {};
  for (const id of [...look.itemIds, ...look.storeProductIds]) {
    const p = byId.get(id);
    if (p) picks[slotOf(p.category)] = id;
  }
  set({ picks, rank: null });
}
export function resetMatch(): void {
  set({ picks: {}, locks: [], trying: [], seen: [], skipped: [] });
}

/** Everything a match screen draws, worked out from the closet, the weather and the current picks. */
export function useOutfit() {
  const state = useMatchState();
  const closet = useApp(selectCloset);
  const products = useApp((s) => s.products);
  const mix = useApp((s) => s.prefs.mixStoreInMatches);
  const weather = useWeather();
  const tempC = currentTemp(weather);
  const wet = isWet(weather);
  return useMemo(() => {
    const all = [...closet, ...products.filter((p) => state.trying.includes(p.id)).map(productToMatchable)].filter((p) => !state.skipped.includes(p.id));
    const bySlot = Object.fromEntries(SLOTS.map((s) => [s, all.filter((p) => slotOf(p.category) === s)])) as Record<Slot, Matchable[]>;
    const pieces: Partial<Record<Slot, Matchable>> = {};
    for (const s of SLOTS) {
      const p = bySlot[s].find((x) => x.id === state.picks[s]);
      if (p) pieces[s] = p;
    }
    if (pieces.top?.category === 'onepiece') delete pieces.bottom;
    const list = SLOTS.flatMap((s) => pieces[s] ?? []);
    const ctx = { occasion: state.occasion, tempC, wet };
    const scored = list.length ? scoreOutfit(list, ctx) : null;
    let pick = null;
    if (mix && scored) {
      const outfit: Outfit = { pieces, gaps: SLOTS.filter((s) => !pieces[s] && s !== 'accessory' && !(s === 'bottom' && pieces.top?.category === 'onepiece') && !(s === 'outerwear' && tempC > 15)), signature: '', ...scored };
      const worn = new Set(list.map((p) => p.id));
      const found = suggestStorePiece(outfit, products.filter((p) => !worn.has(p.id)).map(productToMatchable), ctx);
      const product = found && products.find((p) => p.id === found.piece.id);
      if (found && product) pick = { product, reason: found.reason };
    }
    return { state, pieces, list, bySlot, scored, storePick: pick, tempC, wet, sample: closet[0]?.source === 'sample', closetKey: closet.map((p) => p.id + (p.inLaundry ? '-' : '')).join() };
  }, [state, closet, products, mix, tempC, wet]);
}
export type OutfitView = ReturnType<typeof useOutfit>;

export async function saveLook(view: OutfitView, name: string, plannedDate?: string): Promise<Lookbook> {
  const now = Date.now();
  const look: Lookbook = {
    id: newId('lok'),
    name: name.trim() || 'New look',
    occasion: view.state.occasion,
    itemIds: view.list.filter((p) => p.source !== 'store').map((p) => p.id),
    storeProductIds: view.list.filter((p) => p.source === 'store').map((p) => p.id),
    rationale: view.scored?.rationale ?? '',
    harmonyType: view.scored?.harmony.type ?? 'Neutral Anchor',
    plannedDate,
    wornDates: [],
    createdAt: now,
    updatedAt: now,
  };
  await putLook(look);
  buzz('success');
  return look;
}

export const SLOT_NAMES: Record<Slot, string> = { outerwear: 'Layer', top: 'Top', bottom: 'Bottom', shoes: 'Shoes', accessory: 'Accessory' };
export const OCCASION_NAMES: Record<Occasion, string> = { everyday: 'Everyday', work: 'Work', evening: 'Evening', active: 'Active', travel: 'Travel', formal: 'Formal' };
