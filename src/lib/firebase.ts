import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPopup,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth';
import { firebaseConfig } from '@/config/firebase.config';

/** This module is loaded on demand, so visitors who never sign in do not download Firebase. */
const app: FirebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(app);
export const ready: Promise<User | null> = new Promise((resolve) => {
  const stop = onAuthStateChanged(auth, (u) => {
    stop();
    resolve(u);
  });
});
if (import.meta.env.VITE_APPCHECK_SITE_KEY) {
  void import('firebase/app-check').then(({ initializeAppCheck, ReCaptchaEnterpriseProvider }) =>
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(import.meta.env.VITE_APPCHECK_SITE_KEY), isTokenAutoRefreshEnabled: true }),
  );
}

export const currentUser = () => auth.currentUser;
export const idToken = async () => (await auth.currentUser?.getIdToken()) ?? null;
export const guest = async () => (await signInAnonymously(auth)).user;

const inUse = (e: unknown) => ['auth/credential-already-in-use', 'auth/email-already-in-use'].includes((e as { code?: string }).code ?? '');

/** A guest keeps the same id when they sign up, so their wardrobe simply stays with them. */
export async function google(): Promise<User> {
  const provider = new GoogleAuthProvider();
  const user = auth.currentUser;
  if (user?.isAnonymous) {
    try {
      const { user: linked } = await linkWithPopup(user, provider);
      await linked.getIdToken(true);
      return linked;
    } catch (e) {
      if (!inUse(e)) throw e;
      const credential = GoogleAuthProvider.credentialFromError(e as never);
      if (credential) {
        const { signInWithCredential } = await import('firebase/auth');
        return (await signInWithCredential(auth, credential)).user;
      }
    }
  }
  return (await signInWithPopup(auth, provider)).user;
}
export async function emailSignUp(email: string, password: string): Promise<User> {
  const user = auth.currentUser;
  const created = user?.isAnonymous
    ? (await linkWithCredential(user, EmailAuthProvider.credential(email, password))).user
    : (await createUserWithEmailAndPassword(auth, email, password)).user;
  await sendEmailVerification(created).catch(() => undefined);
  await created.getIdToken(true);
  return created;
}
export const emailSignIn = async (email: string, password: string) => (await signInWithEmailAndPassword(auth, email, password)).user;
export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email);
export const signOut = () => fbSignOut(auth);
export const removeUser = async () => {
  if (auth.currentUser) await deleteUser(auth.currentUser);
};

export function authMessage(e: unknown): string {
  const code = (e as { code?: string }).code ?? '';
  const known: Record<string, string> = {
    'auth/invalid-credential': 'That email and password do not match an account.',
    'auth/email-already-in-use': 'There is already an account with that email. Sign in instead.',
    'auth/weak-password': 'Use at least six characters for your password.',
    'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site and try again.',
    'auth/popup-closed-by-user': 'The Google window closed before you finished.',
    'auth/cancelled-popup-request': 'The Google window closed before you finished.',
    'auth/network-request-failed': 'No connection. Check your internet and try again.',
    'auth/unauthorized-domain': 'This web address is not approved for sign-in yet. Add it in Firebase under Authentication, Settings, Authorized domains.',
    'auth/operation-not-allowed': 'This sign-in method is turned off. Enable it in Firebase under Authentication, Sign-in method.',
    'auth/admin-restricted-operation': 'Guest accounts are turned off in Firebase.',
    'auth/requires-recent-login': 'For safety, sign out and back in, then delete your account.',
    'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  };
  return known[code] ?? (e instanceof Error && !code ? e.message : 'Sign-in did not work. Try again.');
}

/** Live updates from your other devices. The database rules limit this to your own branch. */
export async function watchWardrobe(uid: string, onItems: (rows: unknown[]) => void): Promise<() => void> {
  const { getDatabase, onValue, ref } = await import('firebase/database');
  return onValue(
    ref(getDatabase(app), `wardrobe/${uid}`),
    (snap) => onItems(Object.values((snap.val() as Record<string, unknown> | null) ?? {})),
    () => undefined,
  );
}

let analyticsOn = false;
export async function setAnalytics(enabled: boolean): Promise<void> {
  if (!enabled && !analyticsOn) return;
  const { getAnalytics, isSupported, setAnalyticsCollectionEnabled } = await import('firebase/analytics');
  if (!(await isSupported())) return;
  setAnalyticsCollectionEnabled(getAnalytics(app), enabled);
  analyticsOn = enabled;
}
