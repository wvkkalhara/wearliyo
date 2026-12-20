/** Public web identifiers. Access is controlled by database rules and Worker-side token checks. */
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? 'AIzaSyCjKcvg9lCpbj9ptEm1odGqBcsogozmATA',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? 'liyo-clothes.firebaseapp.com',
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL ?? 'https://liyo-clothes-default-rtdb.firebaseio.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? 'liyo-clothes',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? 'liyo-clothes.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '986253338811',
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '1:986253338811:web:6243aee8fa9e499c78219e',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID ?? 'G-2EGP5CVQ33',
};
