import type { HarmonyType } from './schemas';

export interface Hsl {
  h: number;
  s: number;
  l: number;
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b]
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}
export function hexToHsl(hex: string): Hsl {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const raw = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (raw * 60 + 360) % 360, s: Math.min(1, s), l };
}
export function chroma(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
}
/** Navy, dark denim, olive, tan and charcoal count as wardrobe neutrals. */
export function isNeutral(hex: string): boolean {
  const { h, l } = hexToHsl(hex);
  const c = chroma(hex);
  if (c < 0.12 || l < 0.1 || l > 0.93) return true;
  if (h >= 200 && h <= 250 && l < 0.34 && c < 0.38) return true;
  if (h >= 20 && h <= 55 && c < 0.3) return true;
  return h > 55 && h <= 110 && c < 0.2 && l < 0.45;
}
export function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

export interface Harmony {
  type: HarmonyType;
  score: number;
  note: string;
}

/** Scores a set of garment colours from 0 to 1 and names the relationship between them. */
export function analyzeHarmony(hexes: string[]): Harmony {
  const accents = hexes.filter((h) => !isNeutral(h)).map(hexToHsl);
  const lights = hexes.map((h) => hexToHsl(h).l);
  const spread = lights.length ? Math.max(...lights) - Math.min(...lights) : 0;

  if (accents.length === 0) {
    return spread < 0.16
      ? { type: 'Monochrome', score: 0.8, note: 'One tone head to toe, so texture does the work.' }
      : { type: 'Neutral Anchor', score: 0.82 + Math.min(1, spread / 0.45) * 0.12, note: 'All neutrals, with light and dark keeping it defined.' };
  }
  let max = 0;
  for (const a of accents) for (const b of accents) max = Math.max(max, hueDistance(a.h, b.h));

  if (max <= 15) {
    return accents.length < hexes.length || accents.length === 1
      ? { type: 'Neutral Anchor', score: 0.95, note: 'Neutrals hold the outfit while one colour leads.' }
      : { type: 'Monochrome', score: 0.86, note: 'Shades of one colour, layered.' };
  }
  if (max <= 50) return { type: 'Analogous', score: 0.88, note: 'Neighbouring colours that sit easily together.' };
  if (max >= 150) {
    return accents.length <= 2
      ? { type: 'Complementary', score: 0.78, note: 'Opposite colours, so each one looks sharper.' }
      : { type: 'Contrast', score: 0.42, note: 'Several strong colours competing.' };
  }
  return { type: 'Contrast', score: accents.length > 2 ? 0.35 : 0.55, note: 'A deliberate clash of colours.' };
}

const NAMES: [string, string][] = [
  ['black', '#111113'],
  ['white', '#f5f5f2'],
  ['grey', '#8b8b90'],
  ['charcoal', '#3a3a3f'],
  ['cream', '#ece3d0'],
  ['stone', '#b9ad9a'],
  ['tan', '#b98d5f'],
  ['brown', '#5d402c'],
  ['navy', '#1f2a44'],
  ['blue', '#3565b5'],
  ['light blue', '#9dbbe0'],
  ['denim', '#48648a'],
  ['green', '#2f7a4a'],
  ['olive', '#5c6040'],
  ['sage', '#9aa88c'],
  ['red', '#b3262e'],
  ['burgundy', '#5e1f2d'],
  ['pink', '#e2a3b3'],
  ['orange', '#d9722e'],
  ['yellow', '#e2bd3f'],
  ['purple', '#64438f'],
  ['lilac', '#b9a5d6'],
  ['teal', '#1f6f74'],
];
export function colorName(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  let best = 'grey';
  let dist = Infinity;
  for (const [name, h] of NAMES) {
    const [x, y, z] = hexToRgb(h);
    const d = 2 * (r - x) ** 2 + 4 * (g - y) ** 2 + 3 * (b - z) ** 2;
    if (d < dist) {
      dist = d;
      best = name;
    }
  }
  return best;
}
export function namedColorHex(name: string): string | undefined {
  return NAMES.find(([n]) => n === name.trim().toLowerCase())?.[1];
}
export function neutralityOf(hexes: string[]): number {
  if (!hexes.length) return 0.5;
  return hexes.filter(isNeutral).length / hexes.length;
}

/** Deterministic pairing ideas for one colour. */
export function suggestPairings(hex: string): { name: string; hex: string; harmony: HarmonyType; reason: string }[] {
  const base = hexToHsl(hex);
  return NAMES.map(([name, h]) => {
    const harmony = analyzeHarmony([hex, h]);
    const contrast = Math.min(1, Math.abs(base.l - hexToHsl(h).l) / 0.4);
    return { name, hex: h, harmony: harmony.type, reason: harmony.note, score: harmony.score + contrast * 0.25 };
  })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(({ name, hex: h, harmony, reason }) => ({ name, hex: h, harmony, reason }));
}
