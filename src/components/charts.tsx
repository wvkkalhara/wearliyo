import { useId, useState } from 'react';

export interface Bar {
  label: string;
  value: number;
  note?: string;
  color?: string;
}
/** Horizontal bars with the value written beside each, so nothing depends on colour or hover. */
export function Bars({ data, format = String, label }: { data: Bar[]; format?: (n: number) => string; label: string }) {
  const max = Math.max(1e-9, ...data.map((d) => d.value));
  return (
    <dl aria-label={label} className="space-y-3">
      {data.map((d) => (
        <div key={d.label} className="text-[0.9375rem]">
          <div className="mb-1 flex justify-between gap-3">
            <dt className="truncate">{d.label}</dt>
            <dd className="shrink-0 text-muted tabular-nums">
              {format(d.value)}
              {d.note && ` ${d.note}`}
            </dd>
          </div>
          <div className="h-2 rounded-full bg-white/8">
            <div className="h-full rounded-full" style={{ width: `${Math.max(1, (d.value / max) * 100)}%`, background: d.color ?? 'var(--accent)' }} />
          </div>
        </div>
      ))}
    </dl>
  );
}

export interface Slice {
  label: string;
  value: number;
  color: string;
}
/** Colour wheel of the wardrobe. Each ring segment is the real fabric colour. */
export function ColorRing({ data, unit }: { data: Slice[]; unit: string }) {
  const id = useId();
  const [on, setOn] = useState<string | null>(null);
  const total = data.reduce((s, d) => s + d.value, 0);
  const R = 70;
  const C = 2 * Math.PI * R;
  let at = 0;
  const active = data.find((d) => d.label === on);
  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg viewBox="0 0 180 180" className="w-44 shrink-0" role="img" aria-labelledby={id}>
        <title id={id}>{data.map((d) => `${d.label} ${d.value}`).join(', ')}</title>
        <g transform="rotate(-90 90 90)" fill="none">
          {data.map((d) => {
            const len = (d.value / total) * C;
            const el = <circle key={d.label} cx="90" cy="90" r={R} stroke={d.color} strokeWidth={on === d.label ? 28 : 22} strokeDasharray={`${Math.max(0.5, len - 2)} ${C}`} strokeDashoffset={-at} onPointerEnter={() => setOn(d.label)} onPointerLeave={() => setOn(null)} />;
            at += len;
            return el;
          })}
        </g>
        <circle cx="90" cy="90" r="82" fill="none" stroke="rgb(255 255 255 / .14)" />
        <text x="90" y="88" textAnchor="middle" className="fill-ink font-display text-[28px]">
          {active?.value ?? total}
        </text>
        <text x="90" y="108" textAnchor="middle" className="fill-muted text-[12px]">
          {active?.label ?? unit}
        </text>
      </svg>
      <ul className="grid flex-1 grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
        {data.map((d) => (
          <li key={d.label} className="flex items-center gap-2" onPointerEnter={() => setOn(d.label)} onPointerLeave={() => setOn(null)}>
            <span className="size-3.5 shrink-0 rounded-full border border-white/20" style={{ background: d.color }} />
            <span className="capitalize">{d.label}</span>
            <span className="ml-auto text-muted tabular-nums">{d.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
