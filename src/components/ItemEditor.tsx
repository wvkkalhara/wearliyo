import { Shirt, Sparkles, Trash2, WashingMachine } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '@/lib/api';
import { useMoney } from '@/lib/currency';
import { buildAround } from '@/lib/match';
import { editItem, logWear, putItem, removeItem, toast, useApp } from '@/lib/store';
import { CATEGORY_DEFAULTS } from '@/shared/guessTags';
import { colorName, neutralityOf, suggestPairings } from '@/shared/colorHarmony';
import { seasonsFor } from '@/shared/sampleCatalog';
import { CATEGORIES, FITS, PATTERNS, type Category, type WardrobeItem } from '@/shared/schemas';
import { GarmentImage, PadToggle } from './Garment';
import { Field, Sheet } from './ui';

export const CATEGORY_NAMES: Record<Category, string> = { top: 'Tops', bottom: 'Bottoms', onepiece: 'Dresses', outerwear: 'Layers', shoes: 'Shoes', accessory: 'Accessories' };
export const CATEGORY_ONE: Record<Category, string> = { top: 'Top', bottom: 'Bottom', onepiece: 'Dress or jumpsuit', outerwear: 'Layer', shoes: 'Shoes', accessory: 'Accessory' };
const FORMALITY = ['Gym', 'Casual', 'Smart casual', 'Dressy', 'Black tie'];
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export function ItemDetail({ item, onClose }: { item: WardrobeItem; onClose?: () => void }) {
  const go = useNavigate();
  const { money } = useMoney();
  const signedIn = useApp((s) => Boolean(s.session));
  const online = useApp((s) => s.online);
  const [busy, setBusy] = useState(false);
  const save = (patch: Partial<WardrobeItem>) => void editItem(item.id, patch);
  const cost = item.purchasePriceUsd && item.wearCount ? item.purchasePriceUsd / item.wearCount : null;

  const retag = async () => {
    setBusy(true);
    try {
      const { item: next } = await api.retag(item.id);
      await putItem(next, false);
      toast('Tags updated from the photo.');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="pad relative aspect-square rounded-md">
        <GarmentImage piece={{ ...item, source: 'closet' }} size="photo" className="absolute inset-0 size-full p-6" eager />
        <PadToggle className="absolute top-1 right-1 !text-(--pad-ink)" />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          className="btn btn-main"
          onClick={() => {
            buildAround(item.id);
            onClose?.();
            void go('/match');
          }}
        >
          <Shirt size={18} /> Build an outfit
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => void logWear([item.id]).then(() => toast('Logged as worn today.'))}>
          Wore it today
        </button>
      </div>

      <dl className="mt-5 grid grid-cols-3 gap-3 border-y border-line py-4 text-sm">
        <div>
          <dt className="text-muted">Worn</dt>
          <dd className="mt-0.5 text-lg tabular-nums">{item.wearCount} {item.wearCount === 1 ? 'time' : 'times'}</dd>
        </div>
        <div>
          <dt className="text-muted">Cost per wear</dt>
          <dd className="mt-0.5 text-lg tabular-nums">{cost === null ? 'Not yet' : money(cost)}</dd>
        </div>
        <div>
          <dt className="text-muted">Last worn</dt>
          <dd className="mt-0.5 text-lg">{item.lastWornAt ? new Date(item.lastWornAt).toLocaleDateString('en', { day: 'numeric', month: 'short' }) : 'Never'}</dd>
        </div>
      </dl>

      <button type="button" className="btn btn-quiet mt-4 w-full" aria-pressed={item.inLaundry} onClick={() => save({ inLaundry: !item.inLaundry })}>
        <WashingMachine size={18} /> {item.inLaundry ? 'Back from the laundry' : 'Put in the laundry'}
      </button>
      {item.inLaundry && <p className="mt-2 text-sm text-muted">Skipped in matches until it is clean.</p>}

      <div className="mt-6 space-y-4">
        <Field label="Name">
          <input key={item.title} className="field" defaultValue={item.title} maxLength={80} enterKeyHint="done" onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== item.title && save({ title: e.target.value.trim() })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type">
            <select
              className="field"
              value={item.category}
              onChange={(e) => {
                const category = e.target.value as Category;
                const d = CATEGORY_DEFAULTS[category];
                save({ category, subCategory: d.sub, formality: d.formality, tempRangeC: { min: d.min, max: d.max }, seasons: seasonsFor(d.min, d.max) });
              }}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_ONE[c]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Fit">
            <select className="field" value={item.fit} onChange={(e) => save({ fit: e.target.value as WardrobeItem['fit'] })}>
              {FITS.map((f) => (
                <option key={f} value={f}>
                  {cap(f)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Pattern">
            <select className="field" value={item.pattern} onChange={(e) => save({ pattern: e.target.value as WardrobeItem['pattern'] })}>
              {PATTERNS.map((f) => (
                <option key={f} value={f}>
                  {cap(f)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Main colour">
            <span className="flex items-center gap-2">
              <input
                key={item.hexColors[0]}
                type="color"
                className="h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-white/14 bg-canvas p-1"
                defaultValue={item.hexColors[0]}
                onBlur={(e) => {
                  if (e.target.value === item.hexColors[0]) return;
                  const hexColors = [e.target.value, ...item.hexColors.slice(1)];
                  save({ hexColors, primaryColors: [...new Set(hexColors.map(colorName))].slice(0, 4), neutrality: neutralityOf(hexColors) });
                }}
              />
              <span>{cap(colorName(item.hexColors[0]!))}</span>
            </span>
          </Field>
        </div>
        <Field label={`How dressy: ${FORMALITY[Math.round(item.formality) - 1]}`}>
          <input type="range" className="h-11 w-full accent-(--accent)" min={1} max={5} step={0.5} value={item.formality} onChange={(e) => save({ formality: Number(e.target.value) })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Comfortable from (°C)">
            <input key={item.tempRangeC.min} className="field" type="number" min={-40} max={49} defaultValue={item.tempRangeC.min} onBlur={(e) => range(Number(e.target.value), item.tempRangeC.max)} />
          </Field>
          <Field label="Up to (°C)">
            <input key={item.tempRangeC.max} className="field" type="number" min={-39} max={55} defaultValue={item.tempRangeC.max} onBlur={(e) => range(item.tempRangeC.min, Number(e.target.value))} />
          </Field>
        </div>
        <Field label="What you paid (USD)" hint="Only used to work out cost per wear.">
          <input
            key={item.purchasePriceUsd}
            className="field"
            inputMode="decimal"
            placeholder="0.00"
            defaultValue={item.purchasePriceUsd ?? ''}
            onBlur={(e) => {
              const n = Number(e.target.value);
              if (e.target.value && n >= 0 && n <= 1_000_000 && n !== item.purchasePriceUsd) save({ purchasePriceUsd: n });
            }}
          />
        </Field>
        <Field label="Notes">
          <textarea key={item.notes} className="field" maxLength={500} defaultValue={item.notes ?? ''} placeholder="Runs small, needs a button replaced" onBlur={(e) => e.target.value !== (item.notes ?? '') && save({ notes: e.target.value })} />
        </Field>
      </div>

      <h3 className="mt-8 font-display text-xl">Colours that work with it</h3>
      <ul className="mt-3 space-y-2">
        {suggestPairings(item.hexColors[0]!).slice(0, 4).map((p) => (
          <li key={p.name} className="flex items-start gap-3 text-[0.9375rem]">
            <span className="mt-0.5 size-6 shrink-0 rounded-full border border-white/14" style={{ background: p.hex }} />
            <span>
              {cap(p.name)} <span className="text-muted">{p.reason}</span>
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-8 flex flex-wrap gap-2 border-t border-line pt-4">
        {signedIn && item.imageKey && (
          <button type="button" className="btn btn-quiet" disabled={busy || !online} onClick={() => void retag()}>
            <Sparkles size={18} /> {busy ? 'Reading photo' : 'Read tags from photo again'}
          </button>
        )}
        <button
          type="button"
          className="btn btn-bad"
          onClick={() => {
            onClose?.();
            void removeItem(item.id);
          }}
        >
          <Trash2 size={18} /> Delete
        </button>
      </div>
    </div>
  );

  function range(min: number, max: number) {
    if (!(min < max)) return toast('The first temperature has to be lower than the second.');
    if (min !== item.tempRangeC.min || max !== item.tempRangeC.max) save({ tempRangeC: { min, max }, seasons: seasonsFor(min, max) });
  }
}

export function ItemSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const item = useApp((s) => s.items.find((i) => i.id === id));
  return (
    <Sheet open={Boolean(item)} onClose={onClose} title={item?.title ?? 'Piece'}>
      {item && <ItemDetail key={item.id} item={item} onClose={onClose} />}
    </Sheet>
  );
}
