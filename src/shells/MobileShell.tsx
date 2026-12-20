import { BookOpen, CircleUser, Menu, Palette as PaletteIcon, Search, Shirt, ShoppingBag, Shuffle, Store } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { brand } from '@/config/brand.config';
import { Palette } from '@/components/Palette';
import { ThemeSheet } from '@/components/ThemePicker';
import { Go, IconButton, SandboxPill, Sheet, StatusPill } from '@/components/ui';
import { buzz } from '@/lib/haptics';
import { useApp } from '@/lib/store';
import { MORE } from './links';

const tabs = [
  { to: '/wardrobe', label: 'Wardrobe', Icon: Shirt },
  { to: '/match', label: 'Match', Icon: Shuffle },
  { to: '/lookbook', label: 'Lookbook', Icon: BookOpen },
  { to: '/shop', label: 'Shop', Icon: Store },
  { to: '/bag', label: 'Bag', Icon: ShoppingBag },
];

export function MobileShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const count = useApp((s) => s.bag.reduce((n, l) => n + l.quantity, 0));
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [colour, setColour] = useState(false);
  // Checkout is one task, so the tabs step aside.
  const focused = pathname.startsWith('/checkout');
  return (
    <div className="flex min-h-dvh flex-col" style={focused ? ({ '--nav-h': 'env(safe-area-inset-bottom, 0px)' } as React.CSSProperties) : undefined}>
      <header className="no-print sticky top-0 z-30 bg-canvas/95 pt-[env(safe-area-inset-top,0px)] backdrop-blur">
        <div className="flex h-13 items-center gap-1 px-2">
          <IconButton label="Menu" onClick={() => setMenu(true)}>
            <Menu size={21} />
          </IconButton>
          <Go to="/" className="px-1 font-display text-xl">
            {brand.name}
          </Go>
          <div className="ml-auto flex items-center gap-1">
            <StatusPill />
            <IconButton label="Pick a colour" onClick={() => setColour(true)}>
              <PaletteIcon size={20} />
            </IconButton>
            <IconButton label="Search" onClick={() => setSearch(true)}>
              <Search size={20} />
            </IconButton>
            <Go to="/account" aria-label="Account" className="icon-btn">
              <CircleUser size={21} />
            </Go>
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 px-4 pb-[calc(var(--nav-h)+1.5rem)] outline-none">
        {children}
      </main>
      {!focused && (
        <nav aria-label="Main" className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas/97 pb-[env(safe-area-inset-bottom,0px)] backdrop-blur">
          <ul className="grid h-15 grid-cols-5">
            {tabs.map(({ to, label, Icon }) => {
              const on = pathname.startsWith(to);
              return (
                <li key={to}>
                  <Go
                    to={to}
                    aria-current={on ? 'page' : undefined}
                    onClick={() => {
                      buzz('tick');
                      if (on) window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="flex h-full flex-col items-center justify-center gap-1 text-[0.6875rem] text-muted select-none active:opacity-60 aria-[current]:text-ink"
                  >
                    <span className="relative">
                      <Icon size={22} strokeWidth={on ? 2.2 : 1.7} />
                      {to === '/bag' && count > 0 && <span className="absolute -top-1.5 -right-2.5 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-accent px-1 text-[0.6875rem] font-semibold text-canvas tabular-nums">{count}</span>}
                    </span>
                    {label}
                  </Go>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      <Sheet open={menu} onClose={() => setMenu(false)} title="Menu">
        <SandboxPill />
        <ul className="mt-2">
          {MORE.map((l) => (
            <li key={l.to} className="border-b border-line last:border-0">
              <Go to={l.to} onClick={() => setMenu(false)} className="flex min-h-13 items-center gap-3 active:opacity-60">
                <l.Icon size={20} className="text-muted" /> {l.label}
              </Go>
            </li>
          ))}
        </ul>
        <ul className="mt-5 flex flex-wrap gap-x-5 text-sm text-muted">
          {['shipping', 'returns', 'privacy', 'terms'].map((s) => (
            <li key={s}>
              <Go to={`/legal/${s}`} onClick={() => setMenu(false)} className="inline-flex min-h-11 items-center capitalize">
                {s}
              </Go>
            </li>
          ))}
        </ul>
      </Sheet>
      <ThemeSheet open={colour} onClose={() => setColour(false)} />
      <Palette open={search} onClose={() => setSearch(false)} />
    </div>
  );
}
