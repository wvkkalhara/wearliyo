import { api } from './api';

/** Background removal behind one small interface. To use another engine, return it from getRemover. */
export interface BackgroundRemover {
  name: string;
  remove(image: Blob): Promise<Blob>;
}

/** BiRefNet through our own Worker. The model is about 1 GB, so it runs on Cloudflare and phones download nothing. */
const hosted: BackgroundRemover = { name: 'birefnet', remove: (image) => api.cutout(image) };
export const getRemover = (): BackgroundRemover => hosted;
