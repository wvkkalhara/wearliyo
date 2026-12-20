import { useState } from 'react';
import { useMoney } from '@/lib/currency';
import { productImage } from '@/shared/sampleCatalog';
import type { PublicProduct } from '@/shared/schemas';
import { PadToggle, Tilt } from './Garment';
import { Go } from './ui';

export const colorsOf = (p: PublicProduct) => [...new Map(p.variants.map((v) => [v.color, v.colorHex])).entries()].map(([name, hex]) => ({ name, hex }));
export const sizesOf = (p: PublicProduct) => [...new Set(p.variants.map((v) => v.size))];

export function ProductCard({ product, eager }: { product: PublicProduct; eager?: boolean }) {
  const { money } = useMoney();
  const colors = colorsOf(product);
  const [color, setColor] = useState(colors[0]!.name);
  const varies = product.variants.some((v) => v.priceUsd !== product.priceUsd);
  const to = `/shop/${product.slug}`;
  return (
    <article className="group">
      <Tilt className="relative">
        <Go to={to} className="pad block aspect-4/5 rounded-md" aria-label={product.title}>
          <img
            src={productImage(product, color)}
            alt={product.mockupAlts[0] ?? product.title}
            width={600}
            height={750}
            loading={eager ? 'eager' : 'lazy'}
            fetchPriority={eager ? 'high' : 'auto'}
           
            className="size-full object-contain p-[9%]"
          />
        </Go>
        <PadToggle className="absolute top-1 right-1 hidden !text-(--pad-ink) opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 lg:grid" />
      </Tilt>
      <div className="mt-3 gap-3 lg:flex lg:items-baseline lg:justify-between">
        <h3 className="min-w-0 text-[0.9375rem] leading-snug">
          <Go to={to} className="hover:underline hover:underline-offset-4">
            {product.title}
          </Go>
        </h3>
        <p className="shrink-0 text-[0.9375rem] text-muted tabular-nums">
          {varies && 'From '}
          {money(product.priceUsd)}
        </p>
      </div>
      <div className="-ml-2.5 flex">
        {colors.map((c) => (
          <button key={c.name} type="button" aria-label={`Show in ${c.name}`} aria-pressed={c.name === color} onClick={() => setColor(c.name)} className="group/s grid size-10 place-items-center">
            <span className="size-4.5 rounded-full border border-white/25 ring-offset-2 ring-offset-canvas group-aria-pressed/s:ring-1 group-aria-pressed/s:ring-ink" style={{ background: c.hex }} />
          </button>
        ))}
      </div>
    </article>
  );
}
