import { useSyncExternalStore } from 'react';
import { starterPieces, startersFor } from '@/shared/sampleCatalog';
import { colorName, neutralityOf } from '@/shared/colorHarmony';
import { guessFromName } from '@/shared/guessTags';
import { seasonsFor } from '@/shared/sampleCatalog';
import type { Matchable } from '@/shared/matching';
import { PreferencesSchema, WardrobeItemSchema, type Lookbook, type PackingList, type Preferences, type PublicProduct, type SyncMutation, type WardrobeItem } from '@/shared/schemas';
import { api, type Bootstrap } from './api';
import { clearPersonalData, getDb, kvGet, kvSet } from './offlineDb';
import type { BagLine, Session } from './types';

export interface UploadJob {
  id: string;
  name: string;
  preview: string;
  stage: 'queued' | 'cutting' | 'saving' | 'tagging' | 'done' | 'waiting' | 'failed';
  progress: number;
  error?: string;
  /** Something to know that did not stop the upload, such as a background that was kept. */
  note?: string;
}
export interface Toast {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
  sticky?: boolean;
}
export interface AppState {
  loaded: boolean;
  online: boolean;
  pending: number;
  syncing: boolean;
  session: Session | null;
  /** False until we know who is signed in, so pages do not refuse someone too early. */
  sessionReady: boolean;
  boot: Bootstrap | null;
  items: WardrobeItem[];
  looks: Lookbook[];
  packs: PackingList[];
  prefs: Preferences;
  products: PublicProduct[];
  productsLoaded: boolean;
  bag: BagLine[];
  uploads: UploadJob[];
  toasts: Toast[];
}

const painted = (typeof document !== 'undefined' && document.documentElement.dataset.theme) || 'night';
let state: AppState = {
  loaded: false,
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  pending: 0,
  syncing: false,
  session: null,
  sessionReady: false,
  boot: null,
  items: [],
  looks: [],
  packs: [],
  // theme.js has already put the remembered colour on the page.
  prefs: PreferencesSchema.parse({ theme: painted, padTheme: painted === 'night' ? 'slate' : 'alabaster' }),
  products: [],
  productsLoaded: false,
  bag: [],
  uploads: [],
  toasts: [],
};
const listeners = new Set<() => void>();
export const getState = () => state;
export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)): void {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
/** Selectors must return something stable: a slice of state, not a freshly built object. */
export function useApp<T>(select: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => select(state));
}

let toastId = 0;
export function toast(text: string, action?: Toast['action'], sticky = false): void {
  const id = ++toastId;
  setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, action, sticky }] }));
  if (!sticky) setTimeout(() => dismissToast(id), action ? 7000 : 3800);
}
export const dismissToast = (id: number) => setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));

// ---- Outbox
let flushLater: () => void = () => undefined;
export const onQueued = (fn: () => void) => {
  flushLater = fn;
};
export async function refreshPending(): Promise<void> {
  const db = await getDb();
  setState({ pending: (await db.count('outbox')) + (await db.count('uploads')) });
}
/** Every change is written locally first, then queued for the account copy. */
export async function queue(mutation: SyncMutation): Promise<void> {
  const db = await getDb();
  await db.add('outbox', { mutation, at: Date.now() });
  await refreshPending();
  flushLater();
}

// ---- Loading
export async function loadLocal(): Promise<void> {
  try {
    const db = await getDb();
    const [items, looks, packs, prefs, bag, products] = await Promise.all([
      db.getAll('items'),
      db.getAll('looks'),
      db.getAll('packs'),
      kvGet<Preferences>('prefs'),
      kvGet<BagLine[]>('bag'),
      kvGet<PublicProduct[]>('products'),
    ]);
    setState({ items: newest(items), looks: newest(looks), packs: newest(packs), prefs: PreferencesSchema.parse({ ...state.prefs, ...prefs }), bag: bag ?? [], products: products?.length ? products : state.products });
    await refreshPending();
  } catch (e) {
    console.error('local storage unavailable', e);
    toast('This browser is blocking storage, so nothing will be saved. Turn off private browsing to keep your wardrobe.');
  }
  setState({ loaded: true });
}
const newest = <T extends { createdAt: number }>(a: T[]) => [...a].sort((x, y) => y.createdAt - x.createdAt);

export async function loadProducts(): Promise<void> {
  try {
    const { products } = await api.products();
    setState({ products, productsLoaded: true });
    await kvSet('products', products).catch(() => undefined);
  } catch {
    setState({ productsLoaded: true });
  }
}

/** Merges the account copy into this device. Whichever side changed last wins. */
export async function mergeRemote(remote: { items: WardrobeItem[]; lookbooks?: Lookbook[]; packingLists?: PackingList[]; preferences?: Preferences | null }): Promise<void> {
  const db = await getDb();
  const queued = (await db.getAll('outbox')).map((o) => o.mutation);
  const gone = new Set(queued.flatMap((m) => (m.kind.endsWith('.delete') && 'id' in m ? [m.id] : [])));
  const busy = new Set([...queued.flatMap((m) => ('value' in m && 'id' in m.value ? [m.value.id] : [])), ...(await db.getAllKeys('uploads'))]);
  const merge = async <T extends { id: string; updatedAt: number; createdAt: number }>(store: 'items' | 'looks' | 'packs', local: T[], incoming: T[] | undefined): Promise<T[]> => {
    if (!incoming) return local;
    const map = new Map(local.map((x) => [x.id, x]));
    const ids = new Set(incoming.map((x) => x.id));
    for (const r of incoming) {
      if (gone.has(r.id)) continue;
      const mine = map.get(r.id);
      if (!mine || r.updatedAt > mine.updatedAt) {
        map.set(r.id, r);
        await db.put(store, r as never);
      }
    }
    // Missing from the account and not waiting to be sent means it was deleted on another device.
    for (const x of local) {
      if (!ids.has(x.id) && !busy.has(x.id)) {
        map.delete(x.id);
        await db.delete(store, x.id);
        if (store === 'items') await Promise.all([db.delete('thumbs', x.id), db.delete('photos', x.id)]);
      }
    }
    return newest([...map.values()]);
  };
  const items = await merge('items', state.items, remote.items);
  const looks = await merge('looks', state.looks, remote.lookbooks);
  const packs = await merge('packs', state.packs, remote.packingLists);
  setState({ items, looks, packs });
  if (remote.preferences && !queued.some((m) => m.kind === 'prefs.put')) {
    setState({ prefs: remote.preferences });
    await kvSet('prefs', remote.preferences);
  }
}

// ---- Wardrobe
export const newId = (p: string) => `${p}-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

export function draftItem(id: string, fileName: string, hexColors: string[]): WardrobeItem {
  const { guess, matched } = guessFromName(fileName);
  const color = colorName(hexColors[0]!);
  const now = Date.now();
  return WardrobeItemSchema.parse({
    id,
    title: `${color[0]!.toUpperCase()}${color.slice(1)} ${guess.sub.toLowerCase()}`,
    category: guess.category,
    subCategory: guess.sub,
    primaryColors: [...new Set(hexColors.map(colorName))],
    hexColors,
    neutrality: neutralityOf(hexColors),
    formality: guess.formality,
    seasons: seasonsFor(guess.min, guess.max),
    tempRangeC: { min: guess.min, max: guess.max },
    confidence: matched ? 0.5 : 0.2,
    createdAt: now,
    updatedAt: now,
  });
}
export async function putItem(item: WardrobeItem, sync = true): Promise<void> {
  await (await getDb()).put('items', item);
  setState((s) => ({ items: newest([...s.items.filter((i) => i.id !== item.id), item]) }));
  if (sync) await queue({ kind: 'item.put', value: item });
}
export async function editItem(id: string, patch: Partial<WardrobeItem>): Promise<void> {
  const item = state.items.find((i) => i.id === id);
  if (!item) return;
  const db = await getDb();
  const upload = await db.get('uploads', id);
  const tagsTouched = Object.keys(patch).some((k) => !['inLaundry', 'wearCount', 'lastWornAt'].includes(k));
  if (upload && tagsTouched) await db.put('uploads', { ...upload, keepTags: true });
  await putItem(WardrobeItemSchema.parse({ ...item, ...patch, updatedAt: Date.now() }));
}
export async function removeItem(id: string): Promise<void> {
  const item = state.items.find((i) => i.id === id);
  if (!item) return;
  const db = await getDb();
  const [thumb, photo] = await Promise.all([db.get('thumbs', id), db.get('photos', id)]);
  await Promise.all([db.delete('items', id), db.delete('thumbs', id), db.delete('photos', id), db.delete('uploads', id)]);
  setState((s) => ({ items: s.items.filter((i) => i.id !== id) }));
  // The account copy goes only after the chance to undo has passed.
  let undone = false;
  toast(`Deleted ${item.title}`, {
    label: 'Undo',
    run: () => {
      undone = true;
      void (async () => {
        if (thumb) await db.put('thumbs', thumb, id);
        if (photo) await db.put('photos', photo, id);
        await putItem({ ...item, updatedAt: Date.now() });
      })();
    },
  });
  setTimeout(() => !undone && void queue({ kind: 'item.delete', id }), 7200);
}
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export async function logWear(ids: string[], lookId?: string): Promise<void> {
  for (const id of ids) {
    const i = state.items.find((x) => x.id === id);
    if (i) await editItem(id, { wearCount: i.wearCount + 1, lastWornAt: Date.now() });
  }
  const look = lookId && state.looks.find((l) => l.id === lookId);
  if (look) await putLook({ ...look, wornDates: [...new Set([...look.wornDates, today()])] });
}

export async function putLook(look: Lookbook): Promise<void> {
  const value = { ...look, updatedAt: Date.now() };
  await (await getDb()).put('looks', value);
  setState((s) => ({ looks: newest([...s.looks.filter((l) => l.id !== look.id), value]) }));
  await queue({ kind: 'look.put', value });
}
export async function removeLook(id: string): Promise<void> {
  await (await getDb()).delete('looks', id);
  setState((s) => ({ looks: s.looks.filter((l) => l.id !== id) }));
  await queue({ kind: 'look.delete', id });
}
export async function putPack(pack: PackingList): Promise<void> {
  const value = { ...pack, updatedAt: Date.now() };
  await (await getDb()).put('packs', value);
  setState((s) => ({ packs: newest([...s.packs.filter((l) => l.id !== pack.id), value]) }));
  await queue({ kind: 'pack.put', value });
}
export async function removePack(id: string): Promise<void> {
  await (await getDb()).delete('packs', id);
  setState((s) => ({ packs: s.packs.filter((l) => l.id !== id) }));
  await queue({ kind: 'pack.delete', id });
}
export function setPrefs(patch: Partial<Preferences>): void {
  const prefs = { ...state.prefs, ...patch };
  setState({ prefs });
  void kvSet('prefs', prefs).then(() => queue({ kind: 'prefs.put', value: prefs }));
}

/** The person's own pieces, or the starter capsule until they add one. */
let closetFor: WardrobeItem[] | null = null;
let closetWearer: Preferences['wearer'] = 'any';
let closetValue: Matchable[] = starterPieces;
export function selectCloset(s: AppState): Matchable[] {
  if (s.items !== closetFor || s.prefs.wearer !== closetWearer) {
    closetFor = s.items;
    closetWearer = s.prefs.wearer;
    closetValue = s.items.length ? s.items.map((i) => ({ ...i, source: 'closet' as const })) : startersFor(closetWearer);
  }
  return closetValue;
}

// ---- Bag
function saveBag(bag: BagLine[]): void {
  setState({ bag });
  void kvSet('bag', bag).catch(() => undefined);
  const count = bag.reduce((n, l) => n + l.quantity, 0);
  const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  void (count ? nav.setAppBadge?.(count) : nav.clearAppBadge?.())?.catch(() => undefined);
}
export function addToBag(line: BagLine): void {
  const same = (l: BagLine) => l.productId === line.productId && l.variantId === line.variantId;
  const has = state.bag.find(same);
  saveBag(has ? state.bag.map((l) => (same(l) ? { ...l, quantity: Math.min(10, l.quantity + line.quantity) } : l)) : [...state.bag, line]);
}
export function setQuantity(productId: string, variantId: string, quantity: number): void {
  saveBag(
    quantity <= 0
      ? state.bag.filter((l) => !(l.productId === productId && l.variantId === variantId))
      : state.bag.map((l) => (l.productId === productId && l.variantId === variantId ? { ...l, quantity: Math.min(10, quantity) } : l)),
  );
}
export const clearBag = () => saveBag([]);

/** Used on sign-out, so the next person on this device sees nothing of yours. */
export async function wipeDevice(): Promise<void> {
  await clearPersonalData();
  if ('caches' in window) for (const name of await caches.keys()) if (name.includes('private') || name.includes('user')) await caches.delete(name);
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear();
  setState({ items: [], looks: [], packs: [], uploads: [], pending: 0, session: null, prefs: PreferencesSchema.parse({ theme: state.prefs.theme, padTheme: state.prefs.padTheme, wearer: state.prefs.wearer }) });
}

// ---- Photos. Thumbnails live on the device, so the grid draws without a network or a spinner.
const urls = new Map<string, string>();
/** A photo that is already open in memory, for drawing without waiting a frame. */
export const peekPhoto = (id: string, size: 'thumb' | 'photo') => urls.get(`${size}:${id}`);
export async function photoUrl(id: string, size: 'thumb' | 'photo'): Promise<string | null> {
  const key = `${size}:${id}`;
  const hit = urls.get(key);
  if (hit) return hit;
  const db = await getDb();
  let blob = (await db.get(size === 'thumb' ? 'thumbs' : 'photos', id)) ?? (await db.get('photos', id));
  const item = state.items.find((i) => i.id === id);
  if (!blob && item?.imageKey && state.session && state.online) {
    blob = await api.photo(state.session.uid, id).catch(() => undefined);
    if (blob) {
      const { prepareThumb } = await import('./thumbs');
      await db.put('photos', blob, id);
      await db.put('thumbs', await prepareThumb(blob), id);
    }
  }
  blob ??= await db.get('thumbs', id);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urls.set(key, url);
  return url;
}
export function forgetPhoto(id: string): void {
  for (const size of ['thumb', 'photo']) {
    const u = urls.get(`${size}:${id}`);
    if (u) URL.revokeObjectURL(u);
    urls.delete(`${size}:${id}`);
  }
}
