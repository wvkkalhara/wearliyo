import { Check } from 'lucide-react';
import type { CSSProperties } from 'react';
import { themeList, themes, type ThemeId } from '@/config/themes';
import { useApp } from '@/lib/store';
import { chooseTheme } from '@/lib/theme';
import { Sheet } from './ui';
import { ThemeArt } from './ThemeArt';

/** A row of colour dots. One tap changes the whole site. */
export function ThemeDots({ className = '' }: { className?: string }) {
  const current = useApp((s) => s.prefs.theme);
  return (
    <div role="group" aria-label="Site colour" className={`-mx-1.5 flex flex-wrap ${className}`}>
      {themeList.map((t) => (
        <button key={t.id} type="button" aria-pressed={t.id === current} aria-label={`${t.name} theme`} title={t.name} onClick={(e) => chooseTheme(t.id, e)} className="group grid size-11 place-items-center">
          <span
            className="size-7.5 rounded-full border border-white/20 ring-ink ring-offset-2 ring-offset-canvas transition-transform duration-200 group-active:scale-90 group-aria-pressed:ring-2"
            style={{ background: `linear-gradient(135deg, ${t.dark ? t.padDark : t.padLight} 50%, ${t.art[0] === '#ffffff' ? t.accent : t.art[0]} 50%)` }}
          />
        </button>
      ))}
    </div>
  );
}

/** Every theme as a small window onto its own artwork. Only the chosen one moves. */
export function ThemeCards({ order, className = 'grid-cols-2' }: { order?: readonly ThemeId[]; className?: string }) {
  const current = useApp((s) => s.prefs.theme);
  return (
    <div role="group" aria-label="Site colour" className={`grid gap-3 ${className}`} style={{ '--ring': 'var(--ink)', '--gap': 'var(--surface)' } as CSSProperties}>
      {(order ? order.map((id) => ({ ...themes[id], id })) : themeList).map((t) => (
        <button
          key={t.id}
          type="button"
          data-theme={t.id}
          data-pad={t.dark ? 'slate' : 'alabaster'}
          aria-pressed={t.id === current}
          onClick={(e) => chooseTheme(t.id, e)}
          className="pad relative block h-38 overflow-hidden first:h-48 rounded-xl text-left outline-offset-2 transition-transform duration-150 first:col-span-2 active:scale-[0.98] aria-pressed:outline-2 aria-pressed:outline-(--ring)"
        >
          <ThemeArt theme={t.id} hero still={t.id !== current} className={t.id === 'ribbon' ? 'h-[calc(100%-3.5rem)]!' : ''} />
          <span className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-surface px-3 py-2 text-ink">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{t.name}</span>
              <span className="block text-[0.8125rem] leading-snug text-muted">{t.note}</span>
            </span>
            {t.id === current && <Check size={18} className="shrink-0 text-accent" />}
          </span>
        </button>
      ))}
    </div>
  );
}

export function ThemeSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Pick your colour">
      <div className="p-1">
        <ThemeCards />
      </div>
    </Sheet>
  );
}
