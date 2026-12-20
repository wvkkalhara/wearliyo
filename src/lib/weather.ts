import { useSyncExternalStore } from 'react';
import type { Place, Weather } from '@/shared/schemas';
import { api } from './api';
import { kvGet, kvSet } from './offlineDb';

interface Now {
  place: string;
  weather: Weather | null;
  at: number;
  /** Set when the person picks a temperature by hand. */
  manualC: number | null;
  spot: { lat: number; lon: number } | null;
  loading: boolean;
}
let now: Now = { place: '', weather: null, at: 0, manualC: null, spot: null, loading: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<Now>) => {
  now = { ...now, ...patch };
  for (const l of listeners) l();
  void kvSet('weather', { ...now, loading: false }).catch(() => undefined);
};
export const useWeather = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => now);
export const getWeatherNow = () => now;
export const currentTemp = (w: Now = now) => w.manualC ?? w.weather?.feelsC ?? 20;
export const isWet = (w: Now = now) => w.manualC === null && Boolean(w.weather?.wet);

export async function startWeather(): Promise<void> {
  const saved = await kvGet<Now>('weather').catch(() => undefined);
  if (saved) now = { ...saved, loading: false };
  for (const l of listeners) l();
  if (Date.now() - now.at > 30 * 60_000) await refreshWeather();
}
export async function refreshWeather(): Promise<void> {
  set({ loading: true });
  try {
    const r = await api.weather(now.spot ?? undefined);
    set({ weather: r.weather, place: r.place || now.place, at: Date.now(), loading: false });
  } catch {
    // The last known forecast, or a mild default, still gives usable matches.
    set({ loading: false });
  }
}
export async function choosePlace(p: Place): Promise<void> {
  set({ spot: { lat: p.lat, lon: p.lon }, place: p.name, manualC: null });
  await refreshWeather();
}
export const setManualTemp = (c: number | null) => set({ manualC: c });

export async function useMyLocation(): Promise<void> {
  const pos = await new Promise<GeolocationPosition>((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { timeout: 8000, maximumAge: 600_000 }));
  // About 1 km of precision is plenty for weather, and reveals less about where you live.
  set({ spot: { lat: Math.round(pos.coords.latitude * 100) / 100, lon: Math.round(pos.coords.longitude * 100) / 100 }, place: 'Your location', manualC: null });
  await refreshWeather();
}

export const showTemp = (c: number, unit: 'C' | 'F') => `${Math.round(unit === 'F' ? (c * 9) / 5 + 32 : c)}°${unit}`;
export function describe(code: number): string {
  if (code === 0) return 'Clear';
  if (code <= 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code <= 48) return 'Fog';
  if (code <= 57) return 'Drizzle';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow';
  if (code <= 82) return 'Showers';
  if (code <= 86) return 'Snow showers';
  return 'Thunderstorms';
}
