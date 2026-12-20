import { rgbToHex } from '@/shared/colorHarmony';

export interface Crop {
  /** Fractions of the rotated image, 0 to 1. */
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Edit {
  rotation: 0 | 90 | 180 | 270;
  crop: Crop;
}
export const noEdit: Edit = { rotation: 0, crop: { x: 0, y: 0, w: 1, h: 1 } };

export const canvasOf = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
export const toBlob = (c: HTMLCanvasElement, type = 'image/webp', quality = 0.85): Promise<Blob> =>
  new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('This browser could not save the image.'))), type, quality));

export async function loadBitmap(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This photo could not be opened. Try a JPEG, PNG or WebP.');
  }
}

export async function applyEdit(file: Blob, edit: Edit, maxSide = 1400): Promise<HTMLCanvasElement> {
  const img = await loadBitmap(file);
  const turned = edit.rotation % 180 !== 0;
  const fw = turned ? img.height : img.width;
  const fh = turned ? img.width : img.height;
  const { x, y, w, h } = edit.crop;
  const scale = Math.min(1, maxSide / Math.max(fw * w, fh * h));
  const out = canvasOf(fw * w * scale, fh * h * scale);
  const g = out.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.scale(scale, scale);
  g.translate(-fw * x + fw / 2, -fh * y + fh / 2);
  g.rotate((edit.rotation * Math.PI) / 180);
  g.drawImage(img, -img.width / 2, -img.height / 2);
  img.close();
  return out;
}

/** Shrinks until the file is under the limit. Browsers without WebP encoding fall back to PNG or JPEG. */
async function under(source: HTMLCanvasElement, maxSide: number, maxBytes: number, transparent: boolean): Promise<Blob> {
  let side = maxSide;
  let best: Blob | null = null;
  for (let i = 0; i < 7; i++) {
    const k = Math.min(1, side / Math.max(source.width, source.height));
    const c = canvasOf(source.width * k, source.height * k);
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(source, 0, 0, c.width, c.height);
    let blob = await toBlob(c, 'image/webp', 0.86 - i * 0.06);
    if (blob.type !== 'image/webp' && !transparent) blob = await toBlob(c, 'image/jpeg', 0.82 - i * 0.06);
    best = blob;
    if (blob.size <= maxBytes) return blob;
    side *= 0.82;
  }
  return best!;
}

/** How much of the picture is not see-through, 0 to 1. */
export function coverage(c: HTMLCanvasElement): number {
  const s = canvasOf(64, 64);
  const g = s.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(c, 0, 0, 64, 64);
  const d = g.getImageData(0, 0, 64, 64).data;
  let solid = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i]! > 128) solid++;
  return solid / 4096;
}

/** Cuts away empty space around a garment after its background is gone. */
export function trimTransparent(c: HTMLCanvasElement): HTMLCanvasElement {
  const { width: w, height: h } = c;
  const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  let x0 = w;
  let y0 = h;
  let x1 = 0;
  let y1 = 0;
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      if (d[(y * w + x) * 4 + 3]! > 24) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 - x0 < w * 0.05 || y1 - y0 < h * 0.05) return c;
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04);
  const out = canvasOf(x1 - x0 + pad * 2, y1 - y0 + pad * 2);
  out.getContext('2d')!.drawImage(c, pad - x0, pad - y0);
  return out;
}

/** Dominant garment colours. Samples the middle of opaque photos, where the garment usually is. */
export function palette(source: HTMLCanvasElement, transparent: boolean): string[] {
  const c = canvasOf(64, 64);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const inset = transparent ? 0 : 0.22;
  g.drawImage(source, source.width * inset, source.height * inset, source.width * (1 - inset * 2), source.height * (1 - inset * 2), 0, 0, 64, 64);
  const d = g.getImageData(0, 0, 64, 64).data;
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
  let total = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < 200) continue;
    const key = ((d[i]! >> 5) << 6) | ((d[i + 1]! >> 5) << 3) | (d[i + 2]! >> 5);
    const b = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    b.n++;
    b.r += d[i]!;
    b.g += d[i + 1]!;
    b.b += d[i + 2]!;
    bins.set(key, b);
    total++;
  }
  const picked: [number, number, number][] = [];
  for (const b of [...bins.values()].sort((p, q) => q.n - p.n)) {
    const rgb: [number, number, number] = [b.r / b.n, b.g / b.n, b.b / b.n];
    const distinct = picked.every((p) => Math.hypot(p[0] - rgb[0], p[1] - rgb[1], p[2] - rgb[2]) > 60);
    if (picked.length === 0 || (distinct && b.n > total * 0.09)) picked.push(rgb);
    if (picked.length === 3) break;
  }
  return picked.length ? picked.map((p) => rgbToHex(...p)) : ['#77787d'];
}

export interface Prepared {
  photo: Blob;
  thumb: Blob;
  hexColors: string[];
}
export async function prepare(source: HTMLCanvasElement, transparent: boolean): Promise<Prepared> {
  const c = transparent ? trimTransparent(source) : source;
  const [photo, thumb] = await Promise.all([under(c, 1200, 400 * 1024, transparent), under(c, 320, 40 * 1024, transparent)]);
  return { photo, thumb, hexColors: palette(c, transparent) };
}

export async function toBase64Photo(file: Blob, maxSide = 1024): Promise<string> {
  const c = await applyEdit(file, noEdit, maxSide);
  const url = c.toDataURL('image/jpeg', 0.82);
  return url.slice(url.indexOf(',') + 1);
}
