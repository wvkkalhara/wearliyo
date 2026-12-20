import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Lookbook, PackingList, SyncMutation, WardrobeItem } from '@/shared/schemas';

export interface PendingUpload {
  itemId: string;
  fileName: string;
  hexColors: string[];
  /** Set when the person edited the tags before the upload ran, so their version is kept. */
  keepTags: boolean;
  attempts: number;
}
interface LiyoDb extends DBSchema {
  items: { key: string; value: WardrobeItem };
  thumbs: { key: string; value: Blob };
  photos: { key: string; value: Blob };
  looks: { key: string; value: Lookbook };
  packs: { key: string; value: PackingList };
  uploads: { key: string; value: PendingUpload };
  outbox: { key: number; value: { mutation: SyncMutation; at: number } };
  shared: { key: number; value: File };
  kv: { key: string; value: unknown };
}

let db: Promise<IDBPDatabase<LiyoDb>> | null = null;
export function getDb(): Promise<IDBPDatabase<LiyoDb>> {
  db ??= openDB<LiyoDb>('liyo', 1, {
    upgrade(d) {
      d.createObjectStore('items', { keyPath: 'id' });
      d.createObjectStore('thumbs');
      d.createObjectStore('photos');
      d.createObjectStore('looks', { keyPath: 'id' });
      d.createObjectStore('packs', { keyPath: 'id' });
      d.createObjectStore('uploads', { keyPath: 'itemId' });
      d.createObjectStore('outbox', { autoIncrement: true });
      d.createObjectStore('shared', { autoIncrement: true });
      d.createObjectStore('kv');
    },
  }).catch((e) => {
    db = null;
    throw e;
  });
  return db;
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return (await (await getDb()).get('kv', key)) as T | undefined;
}
export async function kvSet(key: string, value: unknown): Promise<void> {
  await (await getDb()).put('kv', value, key);
}
export async function kvDelete(key: string): Promise<void> {
  await (await getDb()).delete('kv', key);
}

/** Removes everything that belongs to a person. The public catalogue and bag can stay. */
export async function clearPersonalData(): Promise<void> {
  const d = await getDb();
  const tx = d.transaction(['items', 'thumbs', 'photos', 'looks', 'packs', 'uploads', 'outbox', 'shared', 'kv'], 'readwrite');
  for (const s of ['items', 'thumbs', 'photos', 'looks', 'packs', 'uploads', 'outbox', 'shared'] as const) void tx.objectStore(s).clear();
  for (const k of ['owner', 'prefs', 'orderTokens', 'match', 'checkout']) void tx.objectStore('kv').delete(k);
  await tx.done;
}
