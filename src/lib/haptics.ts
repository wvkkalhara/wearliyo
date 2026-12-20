import { getState } from './store';

const patterns = { tick: 8, lock: 16, success: [12, 40, 18], error: [30, 40, 30] };
/** iPhone browsers do not support vibration, so this quietly does nothing there. */
export function buzz(kind: keyof typeof patterns): void {
  if (!getState().prefs.haptics || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  try {
    navigator.vibrate?.(patterns[kind]);
  } catch {
    // Not allowed in this context.
  }
}
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
