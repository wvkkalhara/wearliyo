import { ThemeDots } from '@/components/ThemePicker';
import { useState } from 'react';
import { SignIn } from '@/components/SignIn';
import { Choices, Field, Go, Sheet, Switch, usePage } from '@/components/ui';
import { brand, type DisplayCurrency } from '@/config/brand.config';
import { applyConsent, authMessage, deleteAccount, signOut } from '@/lib/session';
import { setWearer } from '@/lib/match';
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
        <p className="mb-2 text-sm text-muted">Show first</p>
        <Choices
          wrap
          label="Show first"
          value={p.wearer}
          onChange={setWearer}
          options={[
            { value: 'girl', label: 'Girls’ pieces' },
            { value: 'boy', label: 'Boys’ pieces' },
            { value: 'any', label: 'No preference' },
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
