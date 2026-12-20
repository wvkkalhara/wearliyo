import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { Empty, Go, Loading, usePage } from '@/components/ui';
import { brand } from '@/config/brand.config';
import { api } from '@/lib/api';
import { usd } from '@/lib/currency';
import { kvGet, kvSet } from '@/lib/offlineDb';
import { useApp } from '@/lib/store';
import type { OrderStatus, PublicOrder } from '@/shared/schemas';

export const STATUS: Record<OrderStatus, string> = {
  pending: 'Waiting for payment',
  capturing: 'Confirming payment',
  paid: 'Paid',
  submitting: 'Being sent to print',
  submitted: 'Waiting to print',
  in_production: 'Being printed',
  shipped: 'On its way',
  delivered: 'Delivered',
  fulfillment_failed: 'Delayed, we are looking into it',
  canceled: 'Cancelled',
  refunded: 'Refunded',
  payment_failed: 'Payment failed',
};
const day = (t: number) => new Date(t).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' });

export default function Orders() {
  const { orderId } = useParams();
  return orderId ? <One key={orderId} id={orderId} /> : <All />;
}

function All() {
  usePage('Orders');
  const session = useApp((s) => s.session);
  const [orders, setOrders] = useState<PublicOrder[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    void (async () => {
      // Guest orders open with the link token kept on this device.
      const tokens = (await kvGet<Record<string, string>>('orderTokens')) ?? {};
      try {
        const mine = session ? (await api.orders()).orders : [];
        const rest = Object.entries(tokens).filter(([id]) => !mine.some((o) => o.id === id));
        const guest = await Promise.all(rest.map(([id, t]) => api.order(id, t).then((r) => r.order, () => null)));
        setOrders([...mine, ...guest.filter((o): o is PublicOrder => o !== null && o.status !== 'pending')].sort((a, b) => b.createdAt - a.createdAt));
      } catch (e) {
        setError((e as Error).message);
      }
    })();
  }, [session?.uid]);
  if (error) return <Empty title="Your orders did not load">{error}</Empty>;
  if (!orders) return <Loading />;
  if (!orders.length)
    return (
      <Empty title="No orders yet" action={<Go to="/shop" className="btn btn-main">See the shop</Go>}>
        Ordered on another device? Open the link in your confirmation email, or sign in.
      </Empty>
    );
  return (
    <div className="mx-auto max-w-3xl pt-2 lg:pt-0">
      <h1 className="title mb-6">Orders</h1>
      <ul className="border-t border-line">
        {orders.map((o) => (
          <li key={o.id} className="border-b border-line">
            <Go to={`/orders/${o.id}`} className="flex items-center gap-4 py-4 hover:bg-white/3 active:opacity-70">
              <span className="pad size-16 shrink-0 rounded-md p-1">
                <img src={o.items[0]?.imageUrl} alt="" className="size-full object-contain" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{o.items.map((i) => i.title).join(', ')}</span>
                <span className="block text-sm text-muted">{day(o.createdAt)}</span>
              </span>
              <span className="text-right text-sm">
                {STATUS[o.status]}
                <span className="block text-muted tabular-nums">{usd(o.totalUsd)}</span>
              </span>
            </Go>
          </li>
        ))}
      </ul>
    </div>
  );
}

function One({ id }: { id: string }) {
  usePage(`Order ${id}`);
  const { state } = useLocation();
  const session = useApp((s) => s.session?.uid);
  const [order, setOrder] = useState<PublicOrder | null>(null);
  const [error, setError] = useState('');
  const mock = useApp((s) => s.boot?.mockMode);
  useEffect(() => {
    let live = true;
    const load = async () => {
      const tokens = (await kvGet<Record<string, string>>('orderTokens')) ?? {};
      const fromLink = /^#t=([0-9a-f]{40})$/.exec(location.hash)?.[1];
      if (fromLink) {
        await kvSet('orderTokens', { ...tokens, [id]: fromLink });
        // Take the key out of the address bar so it is not shared by accident.
        history.replaceState(history.state, '', location.pathname);
      }
      try {
        const r = await api.order(id, fromLink ?? tokens[id]);
        if (live) setOrder(r.order);
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    };
    void load();
    const t = setInterval(() => document.visibilityState === 'visible' && void load(), 30_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [id, session]);
  if (error && !order)
    return (
      <Empty title="This order did not open" action={<Go to="/account" className="btn btn-main">Sign in</Go>}>
        {error}
      </Empty>
    );
  if (!order) return <Loading />;
  return (
    <div className="mx-auto max-w-3xl pt-2 lg:pt-0">
      <h1 className="title">{state?.fresh ? 'Thank you, your order is in' : STATUS[order.status]}</h1>
      <p className="mt-2 text-muted">
        Order {order.id}, placed {day(order.createdAt)}.{state?.fresh && !mock && ' We have emailed you a link to this page.'}
      </p>
      {order.tracking.number && (
        <p className="panel mt-6 p-4">
          {order.tracking.carrier || 'Tracking'} {order.tracking.number}
          {order.tracking.url && (
            <a href={order.tracking.url} rel="noopener noreferrer" target="_blank" className="link ml-3">
              Follow the parcel
            </a>
          )}
        </p>
      )}
      <ol className="mt-8 space-y-4 border-l border-white/16 pl-6">
        {[...order.timeline].reverse().map((t, i) => (
          <li key={`${t.at}-${t.status}`} className="relative">
            <span aria-hidden className={`absolute top-1.5 -left-[1.82rem] size-2.5 rounded-full ${i === 0 ? 'bg-accent' : 'bg-white/35'}`} />
            <p>{STATUS[t.status as OrderStatus] ?? t.status}</p>
            <p className="text-sm text-muted">{new Date(t.at).toLocaleString('en', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</p>
          </li>
        ))}
      </ol>
      <ul className="mt-10 border-t border-line">
        {order.items.map((i) => (
          <li key={`${i.productId}-${i.color}-${i.size}`} className="flex items-center gap-4 border-b border-line py-4">
            <span className="pad size-18 shrink-0 rounded-md p-1">
              <img src={i.imageUrl} alt="" className="size-full object-contain" />
            </span>
            <span className="flex-1">
              {i.title}
              <span className="block text-sm text-muted">
                {i.color}, {i.size}
                {i.quantity > 1 && `, ${i.quantity} of them`}
              </span>
            </span>
            <span className="tabular-nums">{usd(i.unitPriceUsd * i.quantity)}</span>
          </li>
        ))}
      </ul>
      <dl className="mt-4 lg:ml-auto lg:max-w-xs space-y-1.5">
        {[
          ['Subtotal', order.subtotalUsd],
          ['Shipping', order.shippingUsd],
          ['Total', order.totalUsd],
        ].map(([k, v]) => (
          <div key={k} className="flex justify-between last:text-lg">
            <dt className="text-muted">{k}</dt>
            <dd className="tabular-nums">{usd(v as number)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-8 text-muted">
        Shipping to {order.shipTo.name}, {order.shipTo.city}. Something wrong? Write to{' '}
        <a className="link" href={`mailto:${brand.supportEmail}?subject=Order ${order.id}`}>
          {brand.supportEmail}
        </a>
        .
      </p>
    </div>
  );
}
