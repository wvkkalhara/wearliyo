import { useState, type FormEvent } from 'react';
import { authMessage, resetPassword, signInEmail, signInGoogle, signInSandboxAdmin, signUpEmail } from '@/lib/session';
import { toast, useApp } from '@/lib/store';
import { Field } from './ui';

export function SignIn({ guest, titleId }: { guest: boolean; titleId?: string }) {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sandbox = useApp((s) => s.boot?.sandboxSignIn);
  const items = useApp((s) => s.items.length);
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
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(() => (mode === 'in' ? signInEmail(email, password) : signUpEmail(email, password)));
  };
  return (
    <>
      <h1 id={titleId} className="title">{mode === 'in' ? 'Sign in' : 'Create an account'}</h1>
      <p className="mt-2 mb-6 text-muted">
        {items ? `Keep your ${items} ${items === 1 ? 'piece' : 'pieces'} safe and see them on every device.` : 'Back up your wardrobe and see it on every device.'}
        {guest && ' You are using a guest account that exists only in this browser.'}
      </p>
      <button type="button" className="btn btn-main w-full" disabled={busy} onClick={() => void run(signInGoogle)}>
        Continue with Google
      </button>
      <p className="my-4 text-center text-sm text-muted">or use your email</p>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email">
          <input className="field" type="email" required autoComplete="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password">
          <input className="field" type="password" required minLength={6} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && (
          <p role="alert" className="text-sm text-bad">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-quiet w-full" disabled={busy}>
          {busy ? 'One moment' : mode === 'in' ? 'Sign in' : 'Create account'}
        </button>
      </form>
      <div className="mt-3 flex flex-wrap justify-between">
        <button type="button" className="btn btn-bare" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
          {mode === 'in' ? 'Create an account' : 'I already have an account'}
        </button>
        {mode === 'in' && (
          <button
            type="button"
            className="btn btn-bare"
            onClick={() =>
              email
                ? void resetPassword(email).then(
                    () => toast('If that address has an account, a reset link is on its way.'),
                    async (e) => setError(await authMessage(e)),
                  )
                : setError('Enter your email first, then choose this again.')
            }
          >
            Forgot password
          </button>
        )}
      </div>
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
