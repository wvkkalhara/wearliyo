import { brand } from '../../config/brand.config';
import type { Place, Weather } from '../../shared/schemas';
import { HttpError, type Env } from '../env';
import { cachedJson } from '../http';
import { getStore, transact } from '../rtdb';

interface OpenMeteo {
  current?: { temperature_2m: number; apparent_temperature: number; precipitation: number; weather_code: number };
  daily?: { time: string[]; temperature_2m_min: (number | null)[]; temperature_2m_max: (number | null)[]; precipitation_sum: (number | null)[]; weather_code: (number | null)[] };
}

export async function getWeather(env: Env, lat: number, lon: number): Promise<Weather> {
  // Rounding to ~11 km keeps the cache useful and avoids storing anyone's exact location.
  const la = lat.toFixed(1);
  const lo = lon.toFixed(1);
  return cachedJson(env, `wx:${la},${lo}`, 1800, async () => {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&current=temperature_2m,apparent_temperature,precipitation,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto&forecast_days=16`;
    const res = await fetch(url).catch(() => null);
    if (!res?.ok) throw new HttpError(503, 'weather_unavailable', 'The forecast is unavailable. Set the temperature yourself for now.');
    const j = await res.json<OpenMeteo>();
    const daily = (j.daily?.time ?? []).flatMap((date, i) => {
      const minC = j.daily!.temperature_2m_min[i];
      const maxC = j.daily!.temperature_2m_max[i];
      if (minC == null || maxC == null) return [];
      return [{ date, minC, maxC, rainMm: j.daily!.precipitation_sum[i] ?? 0, code: j.daily!.weather_code[i] ?? 0 }];
    });
    return {
      tempC: j.current?.temperature_2m ?? daily[0]?.maxC ?? 20,
      feelsC: j.current?.apparent_temperature ?? j.current?.temperature_2m ?? 20,
      wet: (j.current?.precipitation ?? 0) > 0 || (daily[0]?.rainMm ?? 0) >= 2,
      code: j.current?.weather_code ?? 0,
      daily,
    };
  });
}

export async function findPlaces(env: Env, q: string): Promise<Place[]> {
  return cachedJson(env, `geo:${q.toLowerCase()}`, 86400, async () => {
    const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`).catch(() => null);
    if (!res?.ok) throw new HttpError(503, 'search_unavailable', 'Place search is unavailable right now.');
    const j = await res.json<{ results?: { name: string; admin1?: string; country?: string; latitude: number; longitude: number }[] }>();
    return (j.results ?? []).map((r) => ({ name: r.admin1 && r.admin1 !== r.name ? `${r.name}, ${r.admin1}` : r.name, country: r.country ?? '', lat: r.latitude, lon: r.longitude }));
  });
}

export interface FxRates {
  rates: Record<string, number>;
  updatedAt: number;
  /** True when live rates could not be loaded and these are only a rough guide. */
  approximate: boolean;
}
const FALLBACK: Record<string, number> = { USD: 1, EUR: 0.9, GBP: 0.77, AUD: 1.5, CAD: 1.38, LKR: 305 };

export async function refreshFx(env: Env): Promise<FxRates> {
  const res = await fetch('https://open.er-api.com/v6/latest/USD').catch(() => null);
  const j = res?.ok ? await res.json<{ result: string; rates: Record<string, number> }>().catch(() => null) : null;
  const ok = j?.result === 'success' && brand.displayCurrencies.every((c) => Number(j.rates[c]) > 0);
  const fx: FxRates = {
    rates: Object.fromEntries(brand.displayCurrencies.map((c) => [c, ok ? j!.rates[c]! : FALLBACK[c]!])),
    updatedAt: Date.now(),
    approximate: !ok,
  };
  await env.APP_KV.put('fx', JSON.stringify(fx), { expirationTtl: ok ? 6 * 3600 : 600 });
  return fx;
}
export async function getFx(env: Env): Promise<FxRates> {
  return (await env.APP_KV.get<FxRates>('fx', 'json')) ?? refreshFx(env);
}

export const DAILY = { uploads: 40, matches: 120, aiChat: 20 };
interface Quota {
  uploadsToday?: number;
  matchesToday?: number;
  aiChatToday?: number;
  lastResetDate: string;
}
/** Daily allowance held in an atomic counter, so parallel requests cannot slip past it. */
export async function useQuota(env: Env, uid: string, kind: keyof typeof DAILY): Promise<void> {
  const field = `${kind}Today` as 'uploadsToday' | 'matchesToday' | 'aiChatToday';
  const today = new Date().toISOString().slice(0, 10);
  await transact<Quota>(getStore(env), `users/${uid}/quota`, (q) => {
    const base: Quota = q?.lastResetDate === today ? q : { lastResetDate: today };
    const used = base[field] ?? 0;
    if (used >= DAILY[kind]) throw new HttpError(429, 'daily_limit', `You have used today's ${DAILY[kind]} ${{ uploads: 'uploads', matches: 'online matches', aiChat: 'stylist messages' }[kind]}. They reset at midnight UTC.`);
    return { ...base, [field]: used + 1 };
  });
}


