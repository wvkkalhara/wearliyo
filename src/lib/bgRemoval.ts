/**
 * Background removal behind one small interface.
 * The default engine runs on the device and is AGPL-3.0. See LICENSE_NOTES.md before selling a closed-source app with it.
 * To swap it, write another BackgroundRemover (for example one that calls your own /api route) and return it from getRemover.
 */
export interface BackgroundRemover {
  name: string;
  remove(image: Blob, onProgress: (fraction: number) => void): Promise<Blob>;
}

const onDevice: BackgroundRemover = {
  name: 'on-device',
  async remove(image, onProgress) {
    // Several megabytes, so it is only fetched the first time someone adds a photo.
    const { removeBackground } = await import('@imgly/background-removal');
    return removeBackground(image, {
      // The smallest model. Graphics-chip models are quicker to run but double the first download.
      model: 'isnet_quint8',
      output: { format: 'image/png', quality: 0.9 },
      // Single-threaded WASM needs no cross-origin isolation, which would break Google sign-in.
      device: 'cpu',
      progress: (key, current, total) => {
        const part = total ? current / total : 0;
        onProgress(key.startsWith('fetch') ? part * 0.6 : 0.6 + part * 0.4);
      },
    });
  },
};
export const getRemover = (): BackgroundRemover => onDevice;
