import { Minus, Plus, X } from 'lucide-react';
import { Empty, Go, IconButton, usePage } from '@/components/ui';
import { useMoney, usd } from '@/lib/currency';
import { setQuantity, useApp } from '@/lib/store';
import type { BagLine } from '@/lib/types';

export function BagLines({ lines, edit }: { lines: BagLine[]; edit?: boolean }) {
  const { money } = useMoney();
  return (
    <ul className="border-t border-line">
      {lines.map((l) => (
        <li key={`${l.productId}-${l.variantId}`} className="flex gap-4 border-b border-line py-4">
          <Go to={`/shop/${l.slug}`} className={`pad shrink-0 rounded-md p-1.5 ${edit ? 'h-28 w-24' : 'h-18 w-15'}`}>
            <img src={l.imageUrl} alt={l.title} className="size-full object-contain" />
          </Go>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <Go to={`/shop/${l.slug}`} className="hover:underline hover:underline-offset-4">
                {l.title}
              </Go>
              <span className="shrink-0 tabular-nums">{money(l.priceUsd * l.quantity)}</span>
            </div>
            <p className="text-sm text-muted">
              {l.color}, {l.size}
              {!edit && l.quantity > 1 && `, ${l.quantity} of them`}
            </p>
            {edit && (
              <div className="mt-2 -ml-2 flex items-center">
                <IconButton label={`One fewer ${l.title}`} onClick={() => setQuantity(l.productId, l.variantId, l.quantity - 1)}>
                  <Minus size={16} />
                </IconButton>
                <span className="w-6 text-center tabular-nums" aria-live="polite">
                  {l.quantity}
                </span>
                <IconButton label={`One more ${l.title}`} disabled={l.quantity >= 10} onClick={() => setQuantity(l.productId, l.variantId, l.quantity + 1)}>
                  <Plus size={16} />
                </IconButton>
                <IconButton label={`Remove ${l.title}`} className="ml-auto" onClick={() => setQuantity(l.productId, l.variantId, 0)}>
                  <X size={17} />
                </IconButton>
              </div>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function Bag() {
  usePage('Bag');
  const bag = useApp((s) => s.bag);
  const { money, converted } = useMoney();
  const total = bag.reduce((n, l) => n + l.priceUsd * l.quantity, 0);
  if (!bag.length)
    return (
      <Empty title="Your bag is empty" action={<Go to="/shop" className="btn btn-main">See the shop</Go>}>
        Pieces you add stay here, even offline.
      </Empty>
    );
  return (
    <div className="mx-auto max-w-5xl pt-2 lg:pt-0">
      <h1 className="title mb-6">Bag</h1>
      <div className="grid items-start gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <BagLines lines={bag} edit />
        <div className="sticky bottom-(--nav-h) -mx-4 border-t border-line bg-canvas/96 px-4 py-4 backdrop-blur lg:top-8 lg:bottom-auto lg:mx-0 lg:border-t lg:px-0">
          <p className="flex justify-between text-lg">
            Subtotal <span className="tabular-nums">{money(total)}</span>
          </p>
          <p className="mt-1 text-sm text-muted">
            Shipping is worked out from your address.{converted && ` You pay ${usd(total)} in US dollars.`}
          </p>
          <Go to="/checkout" className="btn btn-main mt-4 w-full !min-h-12">
            Check out
          </Go>
        </div>
      </div>
    </div>
  );
}
