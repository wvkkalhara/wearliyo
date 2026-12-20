import { CloudRain, LocateFixed, Thermometer } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Place } from '@/shared/schemas';
import { api } from '@/lib/api';
import { toast, useApp } from '@/lib/store';
import { settle } from '@/lib/match';
import { choosePlace, currentTemp, describe, isWet, refreshWeather, setManualTemp, showTemp, useMyLocation as locateMe, useWeather } from '@/lib/weather';
import { Field, Sheet } from './ui';

export function PlaceSearch({ onPick, label = 'Find a place' }: { onPick: (p: Place) => void; label?: string }) {
  const [q, setQ] = useState('');
  const [places, setPlaces] = useState<Place[]>([]);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (q.trim().length < 2) {
      setPlaces([]);
      setNote('');
      return;
    }
    let live = true;
    const t = setTimeout(async () => {
      try {
        const r = await api.places(q.trim());
        if (!live) return;
        setPlaces(r.places);
        setNote(r.places.length ? '' : 'No place by that name. Try a nearby city.');
      } catch (e) {
        if (live) setNote((e as Error).message);
      }
    }, 280);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);
  return (
    <div>
      <Field label={label} hint={note}>
        <input className="field" type="search" value={q} placeholder="City" autoComplete="off" enterKeyHint="search" onChange={(e) => setQ(e.target.value)} />
      </Field>
      <ul className="mt-1">
        {places.map((p) => (
          <li key={`${p.lat},${p.lon}`}>
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left hover:bg-white/5"
              onClick={() => {
                onPick(p);
                setQ('');
              }}
            >
              {p.name} <span className="text-muted">{p.country}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function WeatherButton({ className = '' }: { className?: string }) {
  const w = useWeather();
  const unit = useApp((s) => s.prefs.tempUnit);
  const [open, setOpen] = useState(false);
  const temp = currentTemp(w);
  const known = w.manualC !== null || w.weather;
  const close = () => {
    setOpen(false);
    settle();
  };
  return (
    <>
      <button type="button" className={`btn btn-quiet !px-3 ${className}`} onClick={() => setOpen(true)}>
        {isWet(w) ? <CloudRain size={18} /> : <Thermometer size={18} />}
        {known ? showTemp(temp, unit) : 'Set weather'}
        {w.manualC === null && w.place && <span className="max-w-28 truncate text-muted">{w.place}</span>}
      </button>
      <Sheet open={open} onClose={close} title="Weather" desktop="center" width="28rem">
        {w.weather && w.manualC === null && (
          <p className="mb-5">
            {describe(w.weather.code)}
            {w.place && ` in ${w.place}`}. Feels like {showTemp(w.weather.feelsC, unit)}.
          </p>
        )}
        <Field label={`Dress for ${showTemp(temp, unit)}`}>
          <input type="range" className="h-11 w-full accent-(--accent)" min={-15} max={42} value={Math.round(temp)} onChange={(e) => setManualTemp(Number(e.target.value))} />
        </Field>
        {w.manualC !== null && (
          <button
            type="button"
            className="btn btn-quiet mb-4"
            onClick={() => {
              setManualTemp(null);
              void refreshWeather();
            }}
          >
            Use the real weather
          </button>
        )}
        <PlaceSearch onPick={(p) => void choosePlace(p)} />
        <button type="button" className="btn btn-quiet mt-3 w-full" onClick={() => void locateMe().catch(() => toast('Your location is blocked for this site. Search for your city instead.'))}>
          <LocateFixed size={18} /> Use my location
        </button>
      </Sheet>
    </>
  );
}
