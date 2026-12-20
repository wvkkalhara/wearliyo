import { WardrobeItemSchema, type SyncMutation, type WardrobeItem } from '@/shared/schemas';
import { api, ApiFailure } from './api';
import { getDb } from './offlineDb';
import { getState, mergeRemote, onQueued, putItem, refreshPending, setState, toast } from './store';

/** Keeps only the last change for each thing, so ten edits offline become one write. */
export function compact(list: { key: number; mutation: SyncMutation }[]): { keys: number[]; mutations: SyncMutation[] } {
  const last = new Map<string, SyncMutation>();
  for (const { mutation: m } of list) {
    const id = 'id' in m ? m.id : 'id' in m.value ? m.value.id : 'prefs';
    const name = `${m.kind.split('.')[0]}:${id}`;
    last.delete(name);
    last.set(name, m);
  }
  return { keys: list.map((l) => l.key), mutations: [...last.values()] };
}

let running: Promise<void> | null = null;
let again = false;
export function flush(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = run().finally(() => {
    running = null;
    if (again) {
      again = false;
      void flush();
    }
  });
  return running;
}

const stage = (id: string, patch: Partial<ReturnType<typeof getState>['uploads'][number]>) => setState((s) => ({ uploads: s.uploads.map((u) => (u.id === id ? { ...u, ...patch } : u)) }));

async function run(): Promise<void> {
  const s = getState();
  if (!s.session || !navigator.onLine) return;
  const db = await getDb();
  setState({ syncing: true });
  try {
    const waiting = await db.getAll('uploads');
    // Two at a time keeps the tagger inside its rate limit.
    const worker = async () => {
      for (let u = waiting.shift(); u; u = waiting.shift()) {
        const item = await db.get('items', u.itemId);
        const photo = await db.get('photos', u.itemId);
        if (!item || !photo) {
          await db.delete('uploads', u.itemId);
          continue;
        }
        stage(u.itemId, { stage: 'tagging', progress: 1 });
        try {
          const { item: saved, tagged } = await api.upload(item, photo, { fileName: u.fileName, hexColors: u.hexColors }, u.keepTags);
          const now = await db.get('items', u.itemId);
          // If the person changed something while the upload ran, their change stays.
          const edited = now && now.updatedAt > item.updatedAt;
          await putItem(edited ? { ...now, imageKey: saved.imageKey } : saved, Boolean(edited));
          await db.delete('uploads', u.itemId);
          stage(u.itemId, { stage: 'done', error: tagged ? undefined : 'Saved. Check the tags, they are a rough guess.' });
        } catch (e) {
          const f = e as ApiFailure;
          if (f.offline || f.status === 401) throw e;
          const final = [413, 415, 422].includes(f.status) || u.attempts >= 4;
          if (final) await db.delete('uploads', u.itemId);
          else await db.put('uploads', { ...u, attempts: u.attempts + 1 });
          stage(u.itemId, { stage: final ? 'failed' : 'waiting', error: f.message });
          if (f.status === 429 || f.status === 503) throw e;
        }
      }
    };
    await Promise.all([worker(), worker()]);

    const keys = await db.getAllKeys('outbox');
    const rows = await db.getAll('outbox');
    for (let i = 0; i < rows.length; i += 50) {
      const part = rows.slice(i, i + 50).map((r, n) => ({ key: keys[i + n]!, mutation: r.mutation }));
      const { mutations } = compact(part);
      await api.push(mutations);
      const tx = db.transaction('outbox', 'readwrite');
      for (const p of part) void tx.store.delete(p.key);
      await tx.done;
    }
  } catch (e) {
    if (e instanceof ApiFailure && (e.status === 429 || e.status === 503)) toast(e.message);
    else if (!(e instanceof ApiFailure)) console.error('sync failed', e);
    void askBackgroundSync();
  } finally {
    setState({ syncing: false });
    await refreshPending();
  }
}

/** Chrome and Edge wake the app when the connection returns. Other browsers use the "online" event below. */
async function askBackgroundSync(): Promise<void> {
  const reg = (await navigator.serviceWorker?.getRegistration().catch(() => undefined)) as (ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } }) | undefined;
  await reg?.sync?.register('liyo-sync').catch(() => undefined);
}

export async function pull(): Promise<void> {
  if (!getState().session || !navigator.onLine) return;
  try {
    await flush();
    await mergeRemote(await api.pull());
  } catch (e) {
    if (!(e instanceof ApiFailure)) console.error('pull failed', e);
  }
}
export async function acceptLive(rows: unknown[]): Promise<void> {
  const items = rows.flatMap((r) => {
    const p = WardrobeItemSchema.safeParse(r);
    return p.success ? [p.data as WardrobeItem] : [];
  });
  if (getState().pending === 0) await mergeRemote({ items });
}

let timer: ReturnType<typeof setTimeout> | undefined;
export function startSync(): void {
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), 900);
  };
  onQueued(soon);
  window.addEventListener('online', () => {
    setState({ online: true });
    void pull();
  });
  window.addEventListener('offline', () => setState({ online: false }));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && soon());
  navigator.serviceWorker?.addEventListener('message', (e) => e.data === 'liyo-sync' && void flush());
  if (getState().pending) void askBackgroundSync();
}
