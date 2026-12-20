import { ThemeDots } from '@/components/ThemePicker';
import { useState, type FormEvent } from 'react';
import { Choices, Field, Go, Sheet, Switch, usePage } from '@/components/ui';
import { brand, type DisplayCurrency } from '@/config/brand.config';
import { applyConsent, authMessage, deleteAccount, resetPassword, signInEmail, signInGoogle, signInSandboxAdmin, signOut, signUpEmail } from '@/lib/session';
import { setPrefs, toast, useApp } from '@/lib/store';

export default function Account() {
  const session = useApp((s) => s.session);
  usePage(session ? 'Account' : 'Sign in');
  const full = session && !session.guest;
  return (
    <div className="mx-auto grid max-w-5xl gap-x-16 gap-y-12 pt-2 lg:grid-cols-2 lg:pt-0">
      <section>{full ? <Signed /> : <SignIn guest={Boolean(session)} />}</section>
      <Preferences />
    </div>
  );
}

function SignIn({ guest }: { guest: boolean }) {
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
      <h1 className="title">{mode === 'in' ? 'Sign in' : 'Create an account'}</h1>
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

function Signed() {
  const session = useApp((s) => s.session)!;
  const pending = useApp((s) => s.pending);
  const online = useApp((s) => s.online);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <h1 className="title">Account</h1>
      <p className="mt-2 text-muted">{session.email ?? 'Signed in'}</p>
      <ul className="mt-6 border-y border-line">
        {[['/orders', 'Orders'], ['/stats', 'Wardrobe stats'], ...(session.admin ? [['/admin', 'Studio']] : [])].map(([to, label]) => (
          <li key={to} className="border-b border-line last:border-0">
            <Go to={to!} className="flex min-h-12 items-center hover:text-accent">
              {label}
            </Go>
          </li>
        ))}
      </ul>
      {pending > 0 && <p className="mt-4 text-sm text-muted">{online ? 'Some changes are still being saved.' : 'You are offline with unsaved changes. Signing out now would lose them.'}</p>}
      <div className="mt-6 flex flex-wrap gap-2">
        <button type="button" className="btn btn-quiet" disabled={busy || (!online && pending > 0)} onClick={() => (setBusy(true), void signOut().finally(() => setBusy(false)))}>
          Sign out
        </button>
        <button type="button" className="btn btn-bad" onClick={() => setConfirm(true)}>
          Delete account
        </button>
      </div>
      <Sheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete your account"
        desktop="center"
        width="28rem"
        footer={
          <>
            <button type="button" className="btn btn-quiet flex-1" onClick={() => setConfirm(false)}>
              Keep it
            </button>
            <button
              type="button"
              className="btn btn-bad flex-1"
              disabled={busy || !online}
              onClick={() => {
                setBusy(true);
                void deleteAccount()
                  .then(
                    () => {
                      setConfirm(false);
                      toast('Your account and photos have been deleted.');
                    },
                    async (e) => toast(await authMessage(e)),
                  )
                  .finally(() => setBusy(false));
              }}
            >
              Delete everything
            </button>
          </>
        }
      >
        <p>This removes every photo, piece, look and packing list, here and on our servers. It cannot be undone.</p>
        <p className="mt-3 text-muted">Order records are kept because tax law requires it.</p>
      </Sheet>
    </>
  );
}

function Preferences() {
  const p = useApp((s) => s.prefs);
  return (
    <section className="space-y-6">
      <h2 className="font-display text-2xl">Preferences</h2>
      <div>
        <p className="mb-2 text-sm text-muted">Temperature</p>
        <Choices
          wrap
          label="Temperature"
          value={p.tempUnit}
          onChange={(tempUnit) => setPrefs({ tempUnit })}
          options={[
            { value: 'C', label: 'Celsius' },
            { value: 'F', label: 'Fahrenheit' },
          ]}
        />
      </div>
      <div>
        <p className="mb-1 text-sm text-muted">Site colour</p>
        <ThemeDots />
      </div>
      <div>
        <p className="mb-2 text-sm text-muted">Garment background</p>
        <Choices
          wrap
          label="Garment background"
          value={p.padTheme}
          onChange={(padTheme) => setPrefs({ padTheme })}
          options={[
            { value: 'slate', label: 'Dark' },
            { value: 'alabaster', label: 'Light' },
          ]}
        />
      </div>
      <Field label="Show prices in" hint="Approximate, updated daily. Payment is always in US dollars.">
        <select className="field" value={p.currency} onChange={(e) => setPrefs({ currency: e.target.value as DisplayCurrency })}>
          {brand.displayCurrencies.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </Field>
      <Switch checked={p.mixStoreInMatches} onChange={(mixStoreInMatches) => setPrefs({ mixStoreInMatches })} label="Suggest shop pieces in Match" />
      <Switch checked={p.haptics} onChange={(haptics) => setPrefs({ haptics })} label="Vibrate on shuffle and lock" hint="On phones that support it." />
      <Switch
        checked={p.analyticsConsent === 'granted'}
        onChange={(on) => {
          setPrefs({ analyticsConsent: on ? 'granted' : 'denied' });
          void applyConsent(on).catch(() => undefined);
        }}
        label="Count my page visits"
        hint="Anonymous. Never includes your wardrobe."
      />
    </section>
  );
}
