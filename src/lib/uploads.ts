import { getRemover } from './bgRemoval';
import { applyEdit, canvasOf, coverage, loadBitmap, prepare, toBlob, type Edit } from './imageCompress';
import { getDb } from './offlineDb';
import { ensureAccount } from './session';
import { draftItem, getState, newId, putItem, refreshPending, setState, type UploadJob } from './store';
import { flush } from './syncQueue';

export const MAX_BATCH = 10;
export interface Picked {
  file: File;
  edit: Edit;
  removeBackground: boolean;
}

const update = (id: string, patch: Partial<UploadJob>) => setState((s) => ({ uploads: s.uploads.map((u) => (u.id === id ? { ...u, ...patch } : u)) }));

async function processOne(id: string, p: Picked): Promise<void> {
  let canvas = await applyEdit(p.file, p.edit);
  let transparent = false;
  let note: string | undefined;
  if (p.removeBackground) {
    try {
      update(id, { stage: 'cutting', progress: 1 });
      if (!(await ensureAccount())) throw new Error('no account');
      const cut = await loadBitmap(await getRemover().remove(await toBlob(canvas, 'image/jpeg', 0.94)));
      const out = canvasOf(cut.width, cut.height);
      out.getContext('2d')!.drawImage(cut, 0, 0);
      if (coverage(out) < 0.02) throw new Error('nothing found');
      canvas = out;
      transparent = true;
    } catch (e) {
      console.warn('background removal failed', e);
      note = navigator.onLine ? 'The background could not be removed, so the original photo was kept.' : 'You are offline, so the original photo was kept. Add it again later to remove the background.';
    }
  }
  update(id, { stage: 'saving', progress: 1 });
  const { photo, thumb, hexColors } = await prepare(canvas, transparent);
  const db = await getDb();
  await db.put('photos', photo, id);
  await db.put('thumbs', thumb, id);
  await db.put('uploads', { itemId: id, fileName: p.file.name, hexColors, keepTags: false, attempts: 0 });
  // The piece is usable straight away. Better tags replace these guesses once it is online.
  await putItem(draftItem(id, p.file.name, hexColors), false);
  await refreshPending();
  update(id, { stage: 'waiting', note });
}

export async function addPhotos(picked: Picked[]): Promise<void> {
  const jobs = picked.slice(0, MAX_BATCH).map((p) => ({ id: newId('itm'), p }));
  setState((s) => ({
    uploads: [
      ...jobs.map(({ id, p }) => ({ id, name: p.file.name, preview: URL.createObjectURL(p.file), stage: 'queued' as const, progress: 0 })),
      ...s.uploads.filter((u) => u.stage !== 'done'),
    ],
  }));
  const account = ensureAccount();
  const waiting = [...jobs];
  const worker = async () => {
    for (let j = waiting.shift(); j; j = waiting.shift()) {
      try {
        await processOne(j.id, j.p);
        if (await account) void flush();
      } catch (e) {
        update(j.id, { stage: 'failed', error: e instanceof Error ? e.message : 'This photo could not be added.' });
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (await account) await flush();
}
export function clearUploads(): void {
  for (const u of getState().uploads) URL.revokeObjectURL(u.preview);
  setState({ uploads: [] });
}
