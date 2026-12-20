import { api, setTokenSource } from './api';
import { getDb, kvDelete, kvGet, kvSet } from './offlineDb';
import { getState, queue, setState, toast, wipeDevice } from './store';
import { acceptLive, flush, pull } from './syncQueue';

/** Which account this device's data belongs to. Firebase is only loaded when this says there is one. */
interface Owner {
  uid: string;
  kind: 'firebase' | 'sandbox';
  guest: boolean;
}
const fb = () => import('./firebase');
let stopWatching: (() => void) | undefined;

async function begin(owner: Owner): Promise<void> {
  setTokenSource(owner.kind === 'sandbox' ? async () => `mock:${owner.uid}` : async () => (await fb()).idToken());
  setState({ session: { uid: owner.uid, email: null, guest: owner.guest, admin: false } });
  await kvSet('owner', owner);
  try {
    const me = await api.me();
    setState({ session: { uid: me.uid, email: me.email, guest: me.anonymous, admin: me.admin } });
  } catch {
    // Offline: carry on with what is stored here.
  }
  void pull();
  stopWatching?.();
  if (owner.kind === 'firebase' && getState().boot?.mockMode === false) stopWatching = await (await fb()).watchWardrobe(owner.uid, (rows) => void acceptLive(rows));
}

export async function restoreSession(): Promise<void> {
  const owner = await kvGet<Owner>('owner').catch(() => undefined);
  if (!owner) return;
  if (owner.kind === 'sandbox') {
    if (getState().boot?.sandboxSignIn !== false) await begin(owner);
    return;
  }
  const user = await (await fb()).ready.catch(() => null);
  if (user && user.uid === owner.uid) await begin(owner);
  else if (!user && navigator.onLine) {
    // The sign-in expired or was removed elsewhere.
    await wipeDevice();
  } else setState({ session: { uid: owner.uid, email: null, guest: owner.guest, admin: false } });
}

/** Everything made before signing in is queued for the new account, so nothing is lost. */
async function adoptLocalData(): Promise<void> {
  const s = getState();
  const db = await getDb();
  const pending = new Set(await db.getAllKeys('uploads'));
  for (const i of s.items) {
    if (pending.has(i.id)) continue;
    if (await db.get('photos', i.id)) await db.put('uploads', { itemId: i.id, fileName: i.title, hexColors: i.hexColors, keepTags: true, attempts: 0 });
    else await queue({ kind: 'item.put', value: i });
  }
  for (const value of s.looks) await queue({ kind: 'look.put', value });
  for (const value of s.packs) await queue({ kind: 'pack.put', value });
  await queue({ kind: 'prefs.put', value: s.prefs });
}

async function enter(next: Owner, guestToken: string | null): Promise<void> {
  const prev = await kvGet<Owner>('owner');
  if (prev && prev.uid !== next.uid && !prev.guest) await wipeDevice();
  const fresh = !prev || prev.uid !== next.uid;
  if (fresh) await adoptLocalData();
  await begin(next);
  if (fresh && prev?.guest && guestToken) await api.migrateGuest(guestToken).catch(() => undefined);
  await flush();
  await pull();
}

async function withGuest(signIn: () => Promise<{ uid: string }>): Promise<void> {
  const f = await fb();
  const guestToken = f.currentUser()?.isAnonymous ? await f.idToken() : null;
  const user = await signIn();
  await enter({ uid: user.uid, kind: 'firebase', guest: false }, guestToken);
}
export const signInGoogle = async () => withGuest((await fb()).google);
export const signUpEmail = async (e: string, p: string) => withGuest(async () => (await fb()).emailSignUp(e, p));
export const signInEmail = async (e: string, p: string) => withGuest(async () => (await fb()).emailSignIn(e, p));
export const resetPassword = async (e: string) => (await fb()).resetPassword(e);
export const authMessage = async (e: unknown) => (await fb()).authMessage(e);

/** Local development only. The Worker refuses these identities on any public address. */
export const signInSandboxAdmin = () => enter({ uid: 'sandbox-admin', kind: 'sandbox', guest: false }, null);

/** Photos need an account to be tagged and backed up. Guests get one silently, and can keep it by signing up. */
export async function ensureAccount(): Promise<boolean> {
  if (getState().session) return true;
  if (!navigator.onLine) return false;
  try {
    if (getState().boot?.sandboxSignIn) {
      await enter({ uid: `guest-${crypto.randomUUID().slice(0, 12)}`, kind: 'sandbox', guest: true }, null);
    } else {
      const user = await (await fb()).guest();
      await enter({ uid: user.uid, kind: 'firebase', guest: true }, null);
    }
    return true;
  } catch {
    // Guest accounts may be off in Firebase. The wardrobe still works on this device.
    return false;
  }
}

export async function signOut(): Promise<void> {
  const owner = await kvGet<Owner>('owner');
  if (navigator.onLine) await flush();
  stopWatching?.();
  if (owner?.kind === 'firebase') await (await fb()).signOut();
  setTokenSource(async () => null);
  await wipeDevice();
  toast('Signed out. Your wardrobe has been removed from this device.');
}
export async function deleteAccount(): Promise<void> {
  const owner = await kvGet<Owner>('owner');
  await api.deleteAccount();
  stopWatching?.();
  if (owner?.kind === 'firebase') await (await fb()).removeUser();
  setTokenSource(async () => null);
  await kvDelete('bag');
  await wipeDevice();
}
export async function applyConsent(granted: boolean): Promise<void> {
  await (await fb()).setAnalytics(granted);
}
