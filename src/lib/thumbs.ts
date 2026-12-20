import { applyEdit, noEdit, prepare } from './imageCompress';

/** Rebuilds a thumbnail for a photo that came from another device. */
export async function prepareThumb(photo: Blob): Promise<Blob> {
  const c = await applyEdit(photo, noEdit, 640);
  return (await prepare(c, true)).thumb;
}
