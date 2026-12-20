import { describe, expect, it } from 'vitest';
import { analyzeHarmony, colorName, suggestPairings } from '../src/shared/colorHarmony';
import { completeTheLook, matchOutfits, scoreOutfit, suggestStorePiece, weatherFit, type Matchable } from '../src/shared/matching';
import { buildPackingList, countOutfits } from '../src/shared/packing';
import { productToMatchable, sampleProducts, starterPieces } from '../src/shared/sampleCatalog';
import { SyncMutationSchema, WardrobeItemSchema } from '../src/shared/schemas';

const mild = { occasion: 'everyday' as const, tempC: 18 };
const one = (id: string) => starterPieces.find((p) => p.id === id)!;

describe('colour harmony', () => {
  it('names the relationship', () => {
    expect(analyzeHarmony(['#111111', '#131315']).type).toBe('Monochrome');
    expect(analyzeHarmony(['#c03028', '#f2f1ed', '#1a1a1d']).type).toBe('Neutral Anchor');
    expect(analyzeHarmony(['#d06a1e', '#1e6fd0']).type).toBe('Complementary');
  });
  it('always scores between 0 and 1, even with nothing to score', () => {
    for (const set of [[], ['#ff0000'], ['#ff0000', '#00ff00', '#0000ff', '#ffff00']]) {
      const { score } = analyzeHarmony(set);
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(1);
    }
  });
  it('suggests pairings and names colours', () => {
    expect(suggestPairings('#202b45').length).toBeGreaterThan(2);
    expect(colorName('#202b45')).toBe('navy');
  });
});

describe('matcher', () => {
  it('gives the same outfits for the same seed', () => {
    const run = () => matchOutfits(starterPieces, { ...mild, seed: 7, now: 1 }).map((o) => o.signature);
    expect(run()).toEqual(run());
  });
  it('shuffles to something new when asked to avoid what was seen', () => {
    const first = matchOutfits(starterPieces, { ...mild, seed: 1 }, 1)[0]!;
    const next = matchOutfits(starterPieces, { ...mild, seed: 2, avoid: [first.signature] }, 1)[0]!;
    expect(next.signature).not.toBe(first.signature);
  });
  it('keeps locked pieces in every result', () => {
    for (const o of matchOutfits(starterPieces, { ...mild, seed: 3, lockedIds: ['smp-knit-rust'] })) expect(o.pieces.top?.id).toBe('smp-knit-rust');
  });
  it('leaves out laundry', () => {
    const dirty = starterPieces.map((p) => (p.id === 'smp-tee-white' ? { ...p, inLaundry: true } : p));
    for (const o of matchOutfits(dirty, { ...mild, tempC: 28 })) expect(o.pieces.top?.id).not.toBe('smp-tee-white');
  });
  it('adds a layer in the cold and drops it in the heat', () => {
    expect(matchOutfits(starterPieces, { ...mild, tempC: 3 }, 1)[0]!.pieces.outerwear).toBeDefined();
    expect(matchOutfits(starterPieces, { ...mild, tempC: 31 }, 1)[0]!.pieces.outerwear).toBeUndefined();
  });
  it('never puts trousers under a dress unless they are locked', () => {
    for (const o of matchOutfits(starterPieces, { ...mild, tempC: 25, lockedIds: ['smp-dress-olive'] })) expect(o.pieces.bottom).toBeUndefined();
  });
  it('prefers clothes made for the weather', () => {
    expect(weatherFit(one('smp-tee-white'), 25)).toBe(1);
    expect(weatherFit(one('smp-tee-white'), -5)).toBeLessThan(0.2);
    expect(scoreOutfit([one('smp-coat-camel')], { ...mild, tempC: 5 }).score).toBeGreaterThan(scoreOutfit([one('smp-coat-camel')], { ...mild, tempC: 33 }).score);
  });
  it('does not call a hot outfit light', () => {
    const { rationale } = scoreOutfit([one('smp-hoodie-grey')], { ...mild, tempC: 31 });
    expect(rationale).toContain('warm side');
    expect(rationale).not.toContain('Light enough');
  });
  it('ranks different pairs, best first, and moves on when a piece is unavailable', () => {
    const list = matchOutfits(starterPieces, { ...mild, now: 1, onePerPair: true }, 10);
    const pairs = list.map((o) => `${o.pieces.top?.id}|${o.pieces.bottom?.id}`);
    expect(new Set(pairs).size).toBe(pairs.length);
    expect(list.map((o) => o.score)).toEqual([...list.map((o) => o.score)].sort((a, b) => b - a));
    const gone = list[0]!.pieces.top!.id;
    const next = matchOutfits(starterPieces.map((p) => (p.id === gone ? { ...p, inLaundry: true } : p)), { ...mild, now: 1, onePerPair: true }, 1)[0]!;
    expect(next.pieces.top!.id).toBe(list.find((o) => o.pieces.top!.id !== gone)!.pieces.top!.id);
  });
  it('copes with an empty or tiny closet', () => {
    expect(matchOutfits([], mild)).toEqual([]);
    expect(matchOutfits([one('smp-tee-white')], mild)[0]!.gaps).toContain('bottom');
  });
  it('builds looks around a shop piece', () => {
    const store = sampleProducts().map(productToMatchable);
    for (const s of store) expect(completeTheLook(s, starterPieces, mild).every((o) => Object.values(o.pieces).some((p) => p.id === s.id))).toBe(true);
    const best = matchOutfits([one('smp-tee-white'), one('smp-jeans-indigo')], { ...mild, tempC: 8 }, 1)[0]!;
    const pick = suggestStorePiece(best, store, { ...mild, tempC: 8 });
    if (pick) expect(pick.reason.length).toBeGreaterThan(5);
  });
});

describe('packing', () => {
  const day = (date: string, minC: number, maxC: number) => ({ date, minC, maxC, rainMm: 0, code: 0 });
  const trip = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'].map((d) => day(d, 9, 17));
  it('covers every day with fewer pieces than outfits worn', () => {
    const r = buildPackingList(starterPieces, trip);
    expect(r.outfitCount).toBeGreaterThanOrEqual(trip.length);
    expect(r.items.length).toBeLessThanOrEqual(10);
    expect(countOutfits(r.items)).toBe(r.outfitCount);
  });
  it('says what is missing and works without a forecast', () => {
    expect(buildPackingList([one('smp-tee-white')] as Matchable[], trip).gaps.length).toBeGreaterThan(0);
    expect(() => buildPackingList([], [])).not.toThrow();
  });
});

describe('stored data', () => {
  const item = { id: 'itm-1234', title: 'Tee', category: 'top', hexColors: ['#ffffff'], neutrality: 1, formality: 2, tempRangeC: { min: 10, max: 30 }, createdAt: 1, updatedAt: 1 };
  it('fills defaults and refuses bad ids, colours and unknown changes', () => {
    expect(WardrobeItemSchema.parse(item).wearCount).toBe(0);
    for (const bad of [{ id: '../x' }, { id: 'a/b/c' }, { hexColors: ['red'] }, { title: '' }, { wearCount: -1 }]) expect(WardrobeItemSchema.safeParse({ ...item, ...bad }).success).toBe(false);
    expect(SyncMutationSchema.safeParse({ kind: 'order.put', value: {} }).success).toBe(false);
  });
});
