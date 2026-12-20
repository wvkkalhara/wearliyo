import { Unicorn } from './Unicorn';
import { X } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { brand } from '@/config/brand.config';
import { dismissToast, useApp } from '@/lib/store';
import { preload } from '@/routes';

const wide = typeof window === 'undefined' ? null : window.matchMedia('(min-width: 1024px)');
/** True for the computer interface. Phones and small tablets get their own. */
export const useDesktop = () =>
  useSyncExternalStore(
    (l) => {
      wide!.addEventListener('change', l);
      return () => wide!.removeEventListener('change', l);
    },
    () => wide!.matches,
  );

export function usePage(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} | ${brand.name}` : `${brand.name}: ${brand.tagline}`;
  }, [title]);
}

/** A link that starts loading its page as soon as you point at it or touch it. */
export function Go({ to, ...rest }: ComponentProps<typeof Link> & { to: string }) {
  return <Link to={to} onPointerEnter={() => preload(to)} onTouchStart={() => preload(to)} onFocus={() => preload(to)} {...rest} />;
}

export function IconButton({ label, className = '', ...rest }: ComponentProps<'button'> & { label: string }) {
  return <button type="button" aria-label={label} title={label} className={`icon-btn ${className}`} {...rest} />;
}

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Shape on a computer. Phones always get a bottom sheet. */
  desktop?: 'side' | 'center';
  width?: string;
}
export function Sheet({ open, onClose, title, children, footer, desktop = 'side', width }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const isDesktop = useDesktop();
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      document.documentElement.style.overflow = 'hidden';
    } else if (!open && d.open) d.close();
    return () => {
      document.documentElement.style.overflow = '';
    };
  }, [open, mounted]);

  // Pull the handle down to close, the way phone sheets work.
  const drag = useRef<{ y: number; t: number } | null>(null);
  const start = (e: ReactPointerEvent) => {
    if (isDesktop || (e.target as HTMLElement).closest('button')) return;
    drag.current = { y: e.clientY, t: e.timeStamp };
    e.currentTarget.setPointerCapture(e.pointerId);
    ref.current!.style.transition = 'none';
  };
  const move = (e: ReactPointerEvent) => {
    if (drag.current) ref.current!.style.translate = `0 ${Math.max(0, e.clientY - drag.current.y)}px`;
  };
  const end = (e: ReactPointerEvent) => {
    if (!drag.current) return;
    const dy = e.clientY - drag.current.y;
    const fast = dy / Math.max(1, e.timeStamp - drag.current.t) > 0.5;
    drag.current = null;
    ref.current!.style.transition = '';
    ref.current!.style.translate = '';
    if (dy > 120 || (fast && dy > 24)) onClose();
  };

  if (!mounted) return null;
  return (
    <dialog
      ref={ref}
      className={`sheet ${isDesktop ? desktop : 'bottom'}`}
      style={width ? ({ '--dialog-w': width } as React.CSSProperties) : undefined}
      aria-label={title}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onClose={() => setTimeout(() => !ref.current?.open && setMounted(false), 340)}
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <header className="relative flex shrink-0 touch-none items-center gap-2 px-5 pt-5 pb-3 lg:touch-auto" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
        <span aria-hidden className="absolute inset-x-0 top-2 mx-auto h-1 w-9 rounded-full bg-white/20 lg:hidden" />
        <h2 className="min-w-0 flex-1 truncate font-display text-2xl">{title}</h2>
        <IconButton label="Close" onClick={onClose} className="-mr-2">
          <X size={20} />
        </IconButton>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6">{children}</div>
      {footer && <footer className="flex shrink-0 flex-wrap gap-2 border-t border-line px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">{footer}</footer>}
    </dialog>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm text-muted">{label}</span>
      {children}
      {(error || hint) && <span className={`mt-1.5 block text-sm ${error ? 'text-bad' : 'text-muted'}`}>{error || hint}</span>}
    </label>
  );
}

export function Choices<T extends string>({ label, value, options, onChange, wrap }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; wrap?: boolean }) {
  return (
    <div role="group" aria-label={label} className={wrap ? 'flex flex-wrap gap-2' : 'hscroll -mx-4 flex gap-2 px-4 lg:mx-0 lg:flex-wrap lg:px-0'}>
      {options.map((o) => (
        <button key={o.value} type="button" className="chip" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex min-h-11 w-full items-center gap-4 text-left">
      <span className="flex-1">
        {label}
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? 'bg-ink' : 'bg-white/18'}`}>
        <span className={`absolute top-1 left-1 size-5 rounded-full transition-transform ${checked ? 'translate-x-5 bg-canvas' : 'bg-ink'}`} />
      </span>
    </button>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  const pink = useApp((s) => s.prefs.theme === 'ribbon');
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      {pink && (
        <svg aria-hidden viewBox="50 -90 640 880" className="mx-auto mb-5 h-44 [mask-image:linear-gradient(#000_70%,transparent)]">
          <Unicorn />
        </svg>
      )}
      <h2 className="font-display text-2xl">{title}</h2>
      {children && <div className="mt-2 text-muted">{children}</div>}
      {action && <div className="mt-6 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <p role="status" className="late working py-24 text-center text-muted">
      {label}
    </p>
  );
}

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  return (
    <div role="status" aria-live="polite" className="no-print pointer-events-none fixed inset-x-0 bottom-[calc(var(--nav-h)+0.75rem)] z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6">
      {toasts.map((t) => (
        <div key={t.id} className="toast pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-xl border border-white/14 bg-(--raise) py-1.5 pr-1.5 pl-4 shadow-2xl shadow-black/60">
          <p className="flex-1 py-2 text-[0.9375rem]">{t.text}</p>
          {t.action && (
            <button
              type="button"
              className="btn font-semibold text-accent"
              onClick={() => {
                t.action!.run();
                dismissToast(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
          <IconButton label="Dismiss" onClick={() => dismissToast(t.id)}>
            <X size={16} />
          </IconButton>
        </div>
      ))}
    </div>
  );
}

/** Only appears when there is something to know: offline, or changes waiting to be saved to the account. */
export function StatusPill() {
  const online = useApp((s) => s.online);
  const pending = useApp((s) => s.pending);
  const signedIn = useApp((s) => Boolean(s.session));
  const waiting = signedIn || !online ? pending : 0;
  if (online && !waiting) return null;
  const changes = waiting ? `${waiting} ${waiting === 1 ? 'change' : 'changes'} ${online ? 'left' : 'waiting'}` : '';
  return (
    <span role="status" className="inline-flex h-8 items-center gap-2 rounded-full border border-white/14 px-3 text-[0.8125rem] whitespace-nowrap text-muted">
      <span className={`size-2 rounded-full ${online ? 'working bg-accent' : 'bg-bad'}`} />
      {online ? 'Saving' : 'Offline'}
      {changes && <span className="hidden lg:inline">{changes}</span>}
    </span>
  );
}
export function SandboxPill() {
  const mock = useApp((s) => s.boot?.mockMode);
  return mock ? (
    <span className="inline-flex h-8 items-center rounded-full border border-accent/40 px-3 text-[0.8125rem] text-accent" title="Sample products. No real payment is taken and nothing is printed.">
      Sandbox
    </span>
  ) : null;
}
