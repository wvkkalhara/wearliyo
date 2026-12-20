import { flushSync } from 'react-dom';
import { themes, type ThemeId } from '@/config/themes';
import { buzz, calm } from './haptics';
import { getState, setPrefs } from './store';

/** Puts a theme on the page and remembers it for the next first paint. */
export function paintTheme(id: ThemeId): void {
  document.documentElement.dataset.theme = id;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', themes[id].canvas);
  document.querySelector('meta[name=color-scheme]')?.setAttribute('content', themes[id].dark ? 'dark' : 'light');
  try {
    localStorage.setItem('theme', id);
  } catch {
    // Private windows can refuse storage. The choice still lasts for this visit.
  }
}

/** Changes the theme. The new colour spreads out from where the person tapped. `also` runs in the same change. */
export function chooseTheme(id: ThemeId, from?: { clientX: number; clientY: number; currentTarget: Element }, also?: () => void): void {
  if (getState().prefs.theme === id) return also?.();
  buzz('lock');
  const change = () => {
    setPrefs({ theme: id, padTheme: themes[id].dark ? 'slate' : 'alabaster' });
    paintTheme(id);
    also?.();
  };
  if (!document.startViewTransition || calm()) return change();
  const root = document.documentElement;
  const box = from?.currentTarget.getBoundingClientRect();
  // Keyboard presses have no pointer position, so start from the middle of the button.
  const x = from?.clientX || (box ? box.left + box.width / 2 : innerWidth / 2);
  const y = from?.clientY || (box ? box.top + box.height / 2 : innerHeight / 2);
  root.style.setProperty('--from', `${x}px ${y}px`);
  root.style.setProperty('--reach', `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`);
  root.classList.add('theming');
  void document.startViewTransition(() => flushSync(change)).finished.finally(() => root.classList.remove('theming'));
}
