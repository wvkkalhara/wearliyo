import { useEffect, useState } from 'react';
import { authMessage, signInGoogle, signInSandboxAdmin, warmSignIn } from '@/lib/session';
import { toast, useApp } from '@/lib/store';

/** Google refuses to open inside the browsers built into these apps. */
const insideApp = /Instagram|FBAN|FBAV|TikTok|musical_ly|Snapchat/i.test(navigator.userAgent);

const GoogleMark = () => (
  <svg aria-hidden viewBox="0 0 48 48" className="size-5">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.3 5.5-4.8 7.2l7.7 6C44.4 38 47 31.9 47 24.6z" />
    <path fill="#FBBC05" d="M10.5 28.6c-.5-1.5-.8-3-.8-4.6s.3-3.1.8-4.6l-8-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.9-6.2z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-8 6.2C6.5 42.6 14.6 48 24 48z" />
  </svg>
);

/** One button: Google. New and returning people use the same one. */
export function SignIn({ guest, titleId }: { guest: boolean; titleId?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sandbox = useApp((s) => s.boot?.sandboxSignIn);
  const items = useApp((s) => s.items.length);
  // Loaded ahead of the tap. Phones block the Google window if it opens too long after it.
  useEffect(() => void warmSignIn(), []);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
      toast('Signed in. Your wardrobe is backed up to your account.');
    } catch (e) {
      setError(await authMessage(e).catch(() => 'Sign-in could not load. Check your connection.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h1 id={titleId} className="title">
        Sign in
      </h1>
      <p className="mt-2 mb-6 text-muted">
        {items ? `Keep your ${items} ${items === 1 ? 'piece' : 'pieces'} safe and see them on every device.` : 'Back up your wardrobe and see it on every device.'}
        {guest && ' You are using a guest account that exists only in this browser.'}
      </p>
      {insideApp && <p className="panel mb-4 p-4 text-sm">Google sign-in does not work inside this app. Open the menu at the top and choose to open the page in your browser.</p>}
      <button type="button" className="btn min-h-13 w-full gap-3 border border-[#747775] bg-[#fff] text-base text-[#1f1f1f]" disabled={busy} onClick={() => void run(signInGoogle)}>
        <GoogleMark />
        {busy ? 'One moment' : 'Continue with Google'}
      </button>
      <p className="mt-3 text-sm text-muted">New here? The same button makes your account. There is no password to remember.</p>
      {error && (
        <p role="alert" className="mt-4 text-sm text-bad">
          {error}
        </p>
      )}
      {sandbox && (
        <div className="panel mt-8 p-4">
          <p className="text-sm text-muted">Running on your computer in sandbox mode. This opens the studio without Firebase, and does not exist on the public site.</p>
          <button type="button" className="btn btn-quiet mt-3" onClick={() => void run(signInSandboxAdmin)}>
            Sign in as sandbox admin
          </button>
        </div>
      )}
    </>
  );
}
