import { BookOpen, CircleUser, Palette as PaletteIcon, Search, Shirt, ShoppingBag, Shuffle, Store, Wrench } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { brand } from '@/config/brand.config';
import { Palette } from '@/components/Palette';
import { ThemeSheet } from '@/components/ThemePicker';
import { Go, SandboxPill, StatusPill } from '@/components/ui';
import { useApp } from '@/lib/store';
import { MORE } from './links';

const MAIN = [
  { to: '/wardrobe', label: 'Wardrobe', Icon: Shirt },
  { to: '/match', label: 'Match', Icon: Shuffle },
  { to: '/lookbook', label: 'Lookbook', Icon: BookOpen },
  { to: '/shop', label: 'Shop', Icon: Store },
];
const row = 'flex h-10 items-center gap-3 rounded-lg px-3 text-[0.9375rem] text-muted transition-colors hover:bg-white/5 hover:text-ink aria-[current]:bg-white/8 aria-[current]:text-ink';

export function DesktopShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const count = useApp((s) => s.bag.reduce((n, l) => n + l.quantity, 0));
  const session = useApp((s) => s.session);
  const [palette, setPalette] = useState(false);
  const [colour, setColour] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  const item = (l: { to: string; label: string; Icon: typeof Shirt }, extra?: ReactNode) => (
    <li key={l.to}>
      <Go to={l.to} aria-current={pathname.startsWith(l.to) ? 'page' : undefined} className={row}>
        <l.Icon size={18} /> {l.label} {extra}
      </Go>
    </li>
  );
  return (
    <div className="grid min-h-dvh grid-cols-[14rem_minmax(0,1fr)]">
      <aside className="no-print sticky top-0 flex h-dvh flex-col gap-6 overflow-y-auto border-r border-line px-3 py-5">
        <Go to="/" className="px-3 font-display text-[1.75rem] leading-none">
          {brand.name}
        </Go>
        <button type="button" onClick={() => setPalette(true)} className="flex h-10 items-center gap-3 rounded-lg border border-white/12 px-3 text-[0.9375rem] text-muted hover:border-white/24 hover:text-ink">
          <Search size={18} /> Search
          <kbd className="ml-auto font-sans text-xs">{/Mac/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd>
        </button>
        <nav aria-label="Main">
          <ul className="space-y-0.5">{MAIN.map((l) => item(l))}</ul>
          <ul className="mt-5 space-y-0.5 border-t border-line pt-5">{MORE.map((l) => item(l))}</ul>
        </nav>
        <div className="mt-auto space-y-3">
          <div className="flex flex-wrap gap-2 px-2">
            <StatusPill />
            <SandboxPill />
          </div>
          <ul className="space-y-0.5">
            <li>
              <button type="button" onClick={() => setColour(true)} className={`${row} w-full`}>
                <PaletteIcon size={18} /> Colour
              </button>
            </li>
            {item({ to: '/bag', label: 'Bag', Icon: ShoppingBag }, count > 0 && <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-xs font-semibold text-canvas tabular-nums">{count}</span>)}
            {item({ to: '/account', label: !session ? 'Sign in' : session.guest ? 'Guest account' : 'Account', Icon: CircleUser })}
            {session?.admin && item({ to: '/admin', label: 'Studio', Icon: Wrench })}
          </ul>
        </div>
      </aside>
      <div className="flex min-w-0 flex-col">
        <main id="main" tabIndex={-1} className="flex-1 px-8 py-8 outline-none xl:px-12">
          {children}
        </main>
        {!/^\/(match|admin|wardrobe|checkout)/.test(pathname) && (
          <footer className="no-print flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line px-8 py-6 text-sm text-muted xl:px-12">
            <span>
              © {new Date().getFullYear()} {brand.legalEntity.name}
            </span>
            {['shipping', 'returns', 'privacy', 'terms'].map((s) => (
              <Go key={s} to={`/legal/${s}`} className="capitalize hover:text-ink">
                {s}
              </Go>
            ))}
            <a href={`mailto:${brand.supportEmail}`} className="hover:text-ink">
              {brand.supportEmail}
            </a>
            {brand.socialLinks.map((u) => (
              <a key={u} href={u} rel="me noopener" className="hover:text-ink">
                {new URL(u).hostname.replace('www.', '')}
              </a>
            ))}
          </footer>
        )}
      </div>
      <ThemeSheet open={colour} onClose={() => setColour(false)} />
      <Palette open={palette} onClose={() => setPalette(false)} />
    </div>
  );
}
