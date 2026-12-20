import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { brand } from '@/config/brand.config';
import { THEME_IDS, themes, type ThemeId } from '@/config/themes';
import { setWearer } from '@/lib/match';
import { useApp } from '@/lib/store';
import { chooseTheme } from '@/lib/theme';
import type { Suits } from '@/shared/schemas';
import { SignIn } from './SignIn';
import { ThemeArt } from './ThemeArt';
import { ThemeCards } from './ThemePicker';

/** Screens of the app itself. Shop links, guides, orders and legal pages open straight away. */
const ASK_ON = /^\/(wardrobe|match|lookbook|stylist|packing|stats)?\/?$/;
const seen = (): boolean => {
  try {
    return Boolean(localStorage.getItem('welcomed'));
  } catch {
    return true;
  }
};

export function useWelcome(path: string): { open: boolean; close: () => void } {
  const [done, setDone] = useState(seen);
  const known = useApp((s) => Boolean(s.session) || s.items.length > 0);
  const close = () => {
    try {
      localStorage.setItem('welcomed', '1');
    } catch {
      // It will simply ask again next time.
    }
    setDone(true);
  };
  // Someone who already keeps clothes here, or has just signed in, is past this.
  useEffect(() => {
    if (known && !done) close();
  }, [known, done]);
  return { open: !done && !known && ASK_ON.test(path), close };
}

type Step = 'who' | 'colour' | 'sign-in';

/** First visit: who it is for, any colour they like, then sign in. */
export function Welcome({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<Step>('who');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
    box.current?.scrollTo(0, 0);
  }, [step]);
  useEffect(() => {
    document.documentElement.style.overflow = 'hidden';
    return () => void (document.documentElement.style.overflow = '');
  }, []);
  return (
    <div ref={box} role="dialog" aria-modal="true" aria-labelledby="welcome-title" tabIndex={-1} className="fixed inset-0 z-45 overflow-y-auto overscroll-contain bg-canvas outline-none">
      {step === 'who' && <Who onPick={() => setStep('colour')} />}
      {step === 'colour' && <Colour onBack={() => setStep('who')} onNext={() => setStep('sign-in')} />}
      {step === 'sign-in' && <Join onBack={() => setStep('colour')} onDone={onDone} />}
    </div>
  );
}

const SIDES: { label: string; wearer: Suits; theme: ThemeId }[] = [
  { label: 'Girl', wearer: 'girl', theme: 'ribbon' },
  { label: 'Boy', wearer: 'boy', theme: 'cloud' },
];
/** Every colour is always offered. The answer only changes which ones come first. */
const ORDER: Record<Suits, readonly ThemeId[]> = {
  any: THEME_IDS,
  girl: ['ribbon', 'moon', 'hibiscus', 'sun', 'cloud', 'leaf', 'night'],
  boy: ['cloud', 'night', 'leaf', 'sun', 'moon', 'hibiscus', 'ribbon'],
};

function Top({ title }: { title: string }) {
  return (
    <header className="px-5 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-5 text-center lg:pt-8 lg:pb-7">
      <p className="font-display text-xl tracking-wide">{brand.name}</p>
      <h1 id="welcome-title" className="mt-3 font-display text-[clamp(1.75rem,1.3rem+2vw,3rem)] leading-tight">
        {title}
      </h1>
    </header>
  );
}

/** Two halves, each already in its own world. Stacked for thumbs on phones, side by side on computers. */
function Who({ onPick }: { onPick: () => void }) {
  const pick = (id: ThemeId, wearer: Suits) => (e: MouseEvent<HTMLButtonElement>) => {
    setWearer(wearer);
    chooseTheme(id, e, onPick);
  };
  return (
    <div className="flex h-dvh min-h-120 flex-col">
      <Top title="Who is this wardrobe for?" />
      <div className="flex min-h-0 flex-1 flex-col gap-3 px-3 lg:flex-row lg:gap-4 lg:px-6">
        {SIDES.map(({ label, wearer, theme }) => (
          <button key={theme} type="button" data-theme={theme} data-pad="alabaster" onClick={pick(theme, wearer)} className="pad relative min-h-0 flex-1 overflow-hidden rounded-[1.75rem] text-left transition-transform duration-150 active:scale-[0.985]">
            <ThemeArt theme={theme} hero />
            <span className="absolute bottom-4 left-4 rounded-full bg-main px-7 py-2.5 font-display text-[clamp(1.5rem,1.1rem+1.6vw,2.5rem)] leading-tight text-on-main lg:bottom-7 lg:left-7 lg:px-9">{label}</span>
          </button>
        ))}
      </div>
      <div className="grid place-items-center px-5 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] lg:py-4">
        <button type="button" className="btn btn-bare" onClick={() => (setWearer('any'), onPick())}>
          Skip this
        </button>
      </div>
    </div>
  );
}

function Colour({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  const wearer = useApp((s) => s.prefs.wearer);
  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col">
      <Top title="Pick any colour you like" />
      <div className="flex-1 px-4 pb-4 lg:px-8">
        <ThemeCards order={ORDER[wearer]} className="grid-cols-2 lg:grid-cols-4 lg:gap-4 lg:[&>button]:h-60! lg:[&>button]:first:col-span-2" />
      </div>
      <div className="sticky bottom-0 flex gap-2 border-t border-line bg-canvas px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:justify-center lg:px-8">
        <button type="button" className="btn btn-quiet" onClick={onBack}>
          Back
        </button>
        <button type="button" className="btn btn-main flex-1 lg:max-w-xs" onClick={onNext}>
          Continue
        </button>
      </div>
    </div>
  );
}

function Join({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const theme = useApp((s) => s.prefs.theme);
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[7fr_5fr]">
      <div className="pad relative h-[32svh] min-h-52 overflow-hidden rounded-b-[2rem] lg:sticky lg:top-0 lg:h-dvh lg:rounded-none" data-pad={themes[theme].dark ? 'slate' : 'alabaster'}>
        <ThemeArt theme={theme} hero />
        <p className="absolute top-8 left-10 hidden font-display text-3xl tracking-wide lg:block">{brand.name}</p>
      </div>
      <div className="mx-auto w-full max-w-md px-5 pt-4 pb-[calc(2rem+env(safe-area-inset-bottom))] lg:self-center lg:py-10">
        <div className="mb-4 -ml-2 flex items-center justify-between">
          <button type="button" className="btn btn-bare" onClick={onBack}>
            Back
          </button>
          <button type="button" className="btn btn-bare" onClick={onDone}>
            Look around first
          </button>
        </div>
        <SignIn guest={false} titleId="welcome-title" />
      </div>
    </div>
  );
}
