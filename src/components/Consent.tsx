import { applyConsent } from '@/lib/session';
import { setPrefs, useApp } from '@/lib/store';
import { Go } from './ui';

/** Both answers carry the same weight. Nothing is measured until someone agrees. */
export function Consent() {
  const loaded = useApp((s) => s.loaded);
  const consent = useApp((s) => s.prefs.analyticsConsent);
  const live = useApp((s) => s.boot?.mockMode === false);
  if (!loaded || !live || consent !== 'unset') return null;
  const answer = (granted: boolean) => {
    setPrefs({ analyticsConsent: granted ? 'granted' : 'denied' });
    if (granted) void applyConsent(true);
  };
  return (
    <aside aria-label="Analytics choice" className="no-print panel fixed inset-x-3 bottom-[calc(var(--nav-h)+0.75rem)] z-40 p-4 shadow-2xl shadow-black/60 lg:inset-x-auto lg:right-6 lg:bottom-6 lg:w-96">
      <p className="text-[0.9375rem]">
        May we count page visits to improve the site? Your wardrobe is never part of it.{' '}
        <Go to="/legal/privacy" className="link">
          Privacy
        </Go>
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" className="btn btn-quiet" onClick={() => answer(false)}>
          No
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => answer(true)}>
          Yes
        </button>
      </div>
    </aside>
  );
}
