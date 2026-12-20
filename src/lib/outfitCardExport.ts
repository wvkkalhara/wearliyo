import { brand } from '@/config/brand.config';
import { themes, type ThemeId } from '@/config/themes';
import type { Matchable } from '@/shared/matching';
import type { Slot } from '@/shared/schemas';
import { canvasOf } from './imageCompress';
import { getState, peekPhoto, photoUrl } from './store';
import { productImage, starterImage } from '@/shared/sampleCatalog';

type PieceRef = Pick<Matchable, 'id' | 'source'>;
export function peekPiece(p: PieceRef, size: 'thumb' | 'photo' = 'photo'): string | undefined {
  if (p.source === 'sample') return starterImage(p.id);
  if (p.source === 'store') {
    const product = getState().products.find((x) => x.id === p.id);
    return product && productImage(product);
  }
  return peekPhoto(p.id, size);
}
export const pieceUrl = async (p: PieceRef, size: 'thumb' | 'photo' = 'photo'): Promise<string | null> => peekPiece(p, size) ?? (p.source === 'closet' ? photoUrl(p.id, size) : null);
const load = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = no;
    i.src = src;
  });

/** Where each piece sits on a 1080 by 1920 story. Laid out like clothes on a floor. */
const spots: Record<Slot, [x: number, y: number, w: number, h: number, tilt: number]> = {
  outerwear: [40, 330, 520, 620, -5],
  top: [470, 290, 560, 580, 2],
  bottom: [330, 840, 470, 700, 0],
  shoes: [700, 1180, 330, 320, 8],
  accessory: [70, 1060, 270, 300, -9],
};

export async function renderCard(pieces: Partial<Record<Slot, Matchable>>, info: { title: string; detail: string }, pad: 'slate' | 'alabaster', theme: ThemeId): Promise<Blob> {
  const c = canvasOf(1080, 1920);
  const g = c.getContext('2d')!;
  const light = pad === 'alabaster';
  g.fillStyle = light ? themes[theme].padLight : themes[theme].padDark;
  g.fillRect(0, 0, 1080, 1920);
  await document.fonts.ready;
  const ink = !light ? brand.theme.ink : themes[theme].dark ? themes[theme].canvas : themes[theme].ink;
  for (const slot of ['bottom', 'outerwear', 'top', 'shoes', 'accessory'] as const) {
    const p = pieces[slot];
    const src = p && (await pieceUrl(p));
    if (!src) continue;
    const img = await load(src).catch(() => null);
    if (!img) continue;
    const [x, y, w, h, tilt] = spots[slot];
    const k = Math.min(w / img.naturalWidth, h / img.naturalHeight);
    g.save();
    g.translate(x + w / 2, y + h / 2);
    g.rotate((tilt * Math.PI) / 180);
    g.shadowColor = light ? 'rgba(40,36,30,.22)' : 'rgba(0,0,0,.5)';
    g.shadowBlur = 40;
    g.shadowOffsetY = 18;
    g.drawImage(img, (-img.naturalWidth * k) / 2, (-img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
    g.restore();
  }
  g.fillStyle = ink;
  g.font = '84px "Hedvig Letters Serif", serif';
  g.fillText(info.title.slice(0, 24), 72, 200);
  g.font = '36px "Figtree Variable", sans-serif';
  g.globalAlpha = 0.75;
  g.fillText(info.detail, 72, 1660);
  const colors = Object.values(pieces).map((p) => p.hexColors[0]!);
  g.globalAlpha = 1;
  colors.forEach((hex, i) => {
    g.fillStyle = hex;
    g.fillRect(72 + i * (936 / colors.length), 1700, 936 / colors.length, 22);
  });
  g.fillStyle = ink;
  g.font = '52px "Hedvig Letters Serif", serif';
  g.fillText(brand.name, 72, 1810);
  g.font = '32px "Figtree Variable", sans-serif';
  g.globalAlpha = 0.75;
  g.textAlign = 'right';
  g.fillText(brand.domain, 1008, 1808);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('The image could not be made.'))), 'image/png'));
}

/** Opens the share sheet on phones and downloads the image on computers. */
export async function shareCard(blob: Blob, name: string): Promise<'shared' | 'saved' | 'canceled'> {
  const file = new File([blob], `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'outfit'}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'canceled';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return 'saved';
}
