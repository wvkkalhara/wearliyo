import { getRemover } from './bgRemoval';
import { applyEdit, canvasOf, loadBitmap, prepare, type Edit } from './imageCompress';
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

/** The cut-out model uses a lot of memory, so photos take turns. Everything else overlaps. */
let turn: Promise<unknown> = Promise.resolve();
const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
  const next = turn.then(work, work);
  turn = next.catch(() => undefined);
  return next;
};

async function processOne(id: string, p: Picked): Promise<void> {
  let canvas = await applyEdit(p.file, p.edit);
  let transparent = false;
  let note: string | undefined;
  if (p.removeBackground) {
    try {
      await inTurn(async () => {
        update(id, { stage: 'cutting', progress: 0 });
        const input = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('encode'))), 'image/png'));
        const cut = await loadBitmap(await getRemover().remove(input, (f) => update(id, { progress: f })));
        canvas = canvasOf(cut.width, cut.height);
        canvas.getContext('2d')!.drawImage(cut, 0, 0);
        transparent = true;
      });
    } catch (e) {
      console.warn('background removal failed', e);
      note = 'The background could not be removed, so the original photo was kept.';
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
