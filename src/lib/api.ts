import type { StudioOrder } from './types';
import type { Outfit } from '@/shared/matching';
import type {
  Address,
  CartLine,
  DayWeather,
  Lookbook,
  PackingList,
  Place,
  Preferences,
  Product,
  PublicOrder,
  PublicProduct,
  ShippingRate,
  SyncMutation,
  WardrobeItem,
  Weather,
} from '@/shared/schemas';

export class ApiFailure extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { path: string; message: string }[],
  ) {
    super(message);
  }
  get offline() {
    return this.status === 0;
  }
}

let tokenSource: () => Promise<string | null> = async () => null;
export const setTokenSource = (fn: () => Promise<string | null>) => {
  tokenSource = fn;
};

async function call(path: string, init: RequestInit & { auth?: boolean } = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.auth !== false) {
    const token = await tokenSource();
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { ...init, headers });
  } catch {
    throw new ApiFailure(0, 'offline', 'You are offline. This will work again when you reconnect.');
  }
  if (res.ok) return res;
  const body = await res.json().catch(() => null);
  throw new ApiFailure(res.status, body?.error?.code ?? 'error', body?.error?.message ?? 'Something went wrong. Try again.', body?.error?.details);
}
const get = async <T>(path: string, auth = true): Promise<T> => (await call(path, { auth })).json();
const send = async <T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> =>
  (await call(path, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })).json();

export interface Bootstrap {
  country: string;
  mockMode: boolean;
  sandboxSignIn: boolean;
  shipsHere: boolean;
  fx: { rates: Record<string, number>; updatedAt: number; approximate: boolean };
  flags: { vton: boolean };
}
export interface PackPlan {
  itemIds: string[];
  outfitCount: number;
  summary: string;
  gaps: string[];
  days: DayWeather[];
}
export interface Blank {
  id: string;
  name: string;
  brand: string;
  kind: string;
  image: string;
  colors: { name: string; hex: string }[];
}
export interface BlankDetail extends Blank {
  technique: string;
  printArea: { widthIn: number; heightIn: number };
  composition: string;
  gsm: number;
  variants: { externalVariantId: number; color: string; colorHex: string; size: string; costUsd: number }[];
}

export const api = {
  bootstrap: () => get<Bootstrap>('/bootstrap', false),
  me: () => get<{ uid: string; email: string | null; anonymous: boolean; admin: boolean }>('/account/me'),
  products: () => get<{ products: PublicProduct[] }>('/store/products', false),
  product: (slug: string) => get<{ product: PublicProduct }>(`/store/products/${encodeURIComponent(slug)}`, false),
  quote: (items: CartLine[], to: { countryCode: string; stateCode?: string; zip?: string }) => send<{ subtotalUsd: number; rates: ShippingRate[] }>('POST', '/store/shipping-quote', { items, ...to }),
  weather: (at?: { lat: number; lon: number }) => get<{ place: string; weather: Weather }>(`/weather${at ? `?lat=${at.lat}&lon=${at.lon}` : ''}`, false),
  places: (q: string) => get<{ places: Place[] }>(`/weather?q=${encodeURIComponent(q)}`, false),

  async upload(item: WardrobeItem, photo: Blob, hints: { fileName: string; hexColors: string[] }, keepTags: boolean) {
    const f = new FormData();
    f.set('photo', photo, 'photo');
    f.set('item', JSON.stringify(item));
    f.set('hints', JSON.stringify(hints));
    if (keepTags) f.set('keepTags', '1');
    return (await (await call('/wardrobe/upload', { method: 'POST', body: f })).json()) as { item: WardrobeItem; tagged: boolean };
  },
  photo: async (uid: string, id: string) => (await call(`/media/wardrobe/${uid}/${id}`)).blob(),
  cutout: async (photo: Blob): Promise<Blob> => (await call('/wardrobe/cutout', { method: 'POST', headers: { 'Content-Type': photo.type }, body: photo })).blob(),
  retag: (id: string) => send<{ item: WardrobeItem }>('POST', `/wardrobe/${id}/retag`),
  pull: () => get<{ items: WardrobeItem[]; lookbooks: Lookbook[]; packingLists: PackingList[]; preferences: Preferences | null }>('/sync/pull'),
  push: (mutations: SyncMutation[]) => send<{ ok: true }>('POST', '/sync/push', { mutations }),
  migrateGuest: (guestToken: string) => send<{ moved: number }>('POST', '/account/migrate-guest', { guestToken }),
  deleteAccount: () => send<{ ok: true }>('DELETE', '/account'),
  chat: (b: { message: string; pieces: string[]; tempC?: number; occasion?: string; imageBase64?: string }) => send<{ reply: string; tweaks: string[] }>('POST', '/stylist/chat', b),
  match: (b: { occasion: string; tempC: number; lockedIds: string[]; mixStore: boolean; seed: number; useStylist: boolean }) =>
    send<{ outfits: Outfit[]; stylist: { reply: string; tweaks: string[] } | null }>('POST', '/match', b),

  createOrder: (b: { items: CartLine[]; email: string; shippingAddress: Address; idempotencyKey: string }) =>
    send<{ orderId: string; trackingToken: string; approveUrl: string; totalUsd: number }>('POST', '/checkout/create', b),
  capture: (orderId: string, externalOrderId: string) => send<{ order: PublicOrder }>('POST', '/checkout/capture', { orderId, externalOrderId }),
  orders: () => get<{ orders: PublicOrder[] }>('/orders'),
  order: async (id: string, token?: string) => (await (await call(`/orders/${encodeURIComponent(id)}`, { headers: token ? { 'X-Order-Token': token } : {} })).json()) as { order: PublicOrder },

  admin: {
    uploadDesign: async (file: Blob) =>
      (await (await call('/admin/designs/upload', { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: file })).json()) as { designId: string; width: number; height: number; alpha: boolean },
    blanks: () => get<{ blanks: Blank[] }>('/admin/blanks'),
    blank: (id: string) => get<{ blank: BlankDetail }>(`/admin/blanks/${encodeURIComponent(id)}`),
    async generate(data: { designId: string; name: string; blankId: string; colors: string[]; priceUsd: number }, previews: { color: string; preview: Blob; cutout: Blob }[]) {
      const f = new FormData();
      f.set('data', JSON.stringify(data));
      for (const p of previews) {
        f.set(`preview:${p.color}`, p.preview, 'preview');
        f.set(`cutout:${p.color}`, p.cutout, 'cutout');
      }
      return (await (await call('/admin/products/generate', { method: 'POST', body: f })).json()) as { product: Product; pending: boolean };
    },
    products: () => get<{ products: Product[] }>('/admin/products'),
    patch: (id: string, patch: Partial<Product>) => send<{ product: Product }>('PATCH', `/admin/products/${id}`, patch),
    refresh: (id: string) => send<{ product: Product; pending: boolean }>('POST', `/admin/products/${id}/refresh-mockups`),
    orders: () => get<{ orders: StudioOrder[] }>('/admin/orders'),
    retry: (id: string) => send<{ status: string; error: string }>('POST', `/admin/orders/${id}/retry-pod`),
    logs: () => get<{ logs: { id: string; at: number; kind: string; message: string }[] }>('/admin/logs'),
    simulate: (orderId: string, event: string) => send<{ status: string }>('POST', '/admin/mock/simulate-webhook', { orderId, event }),
  },
};
