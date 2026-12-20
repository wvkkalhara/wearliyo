import { orderTotal, toCents } from '../../shared/pricing';
import { OrderSchema, type CheckoutCreateRequest, type Order, type OrderStatus, type PublicOrder } from '../../shared/schemas';
import type { z } from 'zod';
import { assetSecret, hmacSha256, sha256Hex, signDesignUrl, timingSafeEqual, toHex } from '../crypto';
import { HttpError, type Env } from '../env';
import { alertAdmins, sendDeliveryCheckIn, sendOrderConfirmation, sendShipped } from '../providers/email';
import { getPayments, type CaptureResult } from '../providers/payments';
import { getPod, type PodOrderState } from '../providers/pod';
import { getStore, transact } from '../rtdb';
import { checkAddress, priceLines, publicOrigin, shippingRates } from './catalog';

export const MAX_POD_RETRIES = 5;
const STALE_MS = 10 * 60_000;

export async function loadOrder(env: Env, id: string): Promise<Order | null> {
  const raw = await getStore(env).get(`orders/${id}`);
  return raw ? OrderSchema.parse(raw) : null;
}
const step = (o: Order, status: OrderStatus, note = '', patch: Partial<Order> = {}): Order => ({
  ...o,
  ...patch,
  status,
  updatedAt: Date.now(),
  timeline: [...o.timeline, { at: Date.now(), status, note }].slice(-60),
});

/** Moves an order only when `allowed` says so. Two callers can never both win. */
async function move(env: Env, id: string, fn: (o: Order) => Order | undefined): Promise<{ committed: boolean; order: Order }> {
  const r = await transact<unknown>(getStore(env), `orders/${id}`, (raw) => {
    if (!raw) throw new HttpError(404, 'order_not_found', 'That order does not exist.');
    return fn(OrderSchema.parse(raw));
  });
  return { committed: r.committed, order: OrderSchema.parse(r.value) };
}

/** The token is derived, so emails can include it without storing it in plain text. */
export async function trackingToken(env: Env, orderId: string): Promise<string> {
  return toHex(await hmacSha256(await assetSecret(env), `track:${orderId}`)).slice(0, 40);
}
export async function tokenOpens(order: Order, token: string | undefined): Promise<boolean> {
  if (!token || !/^[0-9a-f]{40}$/.test(token)) return false;
  const enc = new TextEncoder();
  return timingSafeEqual(enc.encode(await sha256Hex(token)), enc.encode(order.trackingTokenHash));
}

export async function createOrder(env: Env, input: z.output<typeof CheckoutCreateRequest>, uid: string | undefined, origin: string) {
  checkAddress(input.shippingAddress);
  const store = getStore(env);
  const id = `LY${(await sha256Hex(`order:${input.idempotencyKey}`)).slice(0, 12).toUpperCase()}`;
  const requestHash = await sha256Hex(JSON.stringify([input.items, input.email, input.shippingAddress]));
  const token = await trackingToken(env, id);

  const priced = await priceLines(env, input.items);
  const rate = (await shippingRates(env, input.shippingAddress, priced.items))[0]!;
  const now = Date.now();
  const payments = getPayments(env);
  const draft: Order = {
    id,
    ...(uid ? { uid } : {}),
    guestEmailHash: await sha256Hex(input.email.toLowerCase()),
    trackingTokenHash: await sha256Hex(token),
    requestHash,
    email: input.email,
    status: 'pending',
    items: priced.items,
    shippingAddress: input.shippingAddress,
    shippingMethod: rate.id,
    subtotalUsd: priced.subtotalUsd,
    shippingUsd: rate.rateUsd,
    discountUsd: 0,
    totalUsd: orderTotal(priced.subtotalUsd, rate.rateUsd),
    payment: { provider: payments.name, externalOrderId: '', captureId: '', verifiedAt: 0 },
    fulfillment: { provider: getPod(env, input.shippingAddress.countryCode).name, externalOrderId: '', shipmentStatus: '', carrier: '', trackingNumber: '', trackingUrl: '', retries: 0, lastError: '' },
    idempotencyKey: input.idempotencyKey,
    timeline: [{ at: now, status: 'pending', note: 'Waiting for payment' }],
    createdAt: now,
    updatedAt: now,
  };
  const made = await transact<unknown>(store, `orders/${id}`, (existing) => {
    if (!existing) return draft;
    const prev = OrderSchema.parse(existing);
    if (prev.requestHash !== requestHash) throw new HttpError(409, 'key_reused', 'Your bag or address changed. Review your order and try again.');
    if (prev.status !== 'pending') throw new HttpError(409, 'already_paid', 'This order has already been placed.');
    return undefined;
  });
  const order = OrderSchema.parse(made.value);
  // The processor sees the same request id on a retry, so it returns the same payment.
  const pay = await payments.createOrder(order, {
    returnUrl: `${origin}/checkout/return?order=${id}`,
    cancelUrl: `${origin}/checkout?canceled=1`,
  });
  await move(env, id, (o) => (o.payment.externalOrderId === pay.externalOrderId ? undefined : { ...o, payment: { ...o.payment, externalOrderId: pay.externalOrderId }, updatedAt: Date.now() }));
  return { orderId: id, trackingToken: token, approveUrl: pay.approveUrl, totalUsd: order.totalUsd };
}

/** Checks amount, currency and reference before an order is ever treated as paid. */
export async function markPaid(env: Env, orderId: string, capture: CaptureResult): Promise<{ order: Order; firstTime: boolean }> {
  const { committed, order } = await move(env, orderId, (o) => {
    if (!['pending', 'capturing', 'payment_failed'].includes(o.status)) return undefined;
    if (!capture.completed || capture.currency !== 'USD' || toCents(capture.amountUsd) !== toCents(o.totalUsd) || capture.reference !== o.id) return undefined;
    return step(o, 'paid', 'Payment received', { payment: { ...o.payment, captureId: capture.captureId, verifiedAt: Date.now() } });
  });
  if (!committed && ['pending', 'capturing', 'payment_failed'].includes(order.status) && capture.completed) {
    await alertAdmins(env, 'Payment does not match order', `Order ${orderId} expected $${order.totalUsd} USD but the capture was ${capture.amountUsd} ${capture.currency}. It has not been sent to print.`, `mismatch-${orderId}`);
  }
  return { order, firstTime: committed };
}

export async function afterPaid(env: Env, order: Order): Promise<void> {
  const results = await Promise.allSettled([sendOrderConfirmation(env, order, await trackingToken(env, order.id)), fulfill(env, order.id)]);
  for (const r of results) if (r.status === 'rejected') console.error('after payment', order.id, r.reason);
}

export async function captureOrder(env: Env, orderId: string, externalOrderId: string): Promise<{ order: Order; firstTime: boolean }> {
  const claim = await move(env, orderId, (o) => {
    if (o.payment.externalOrderId !== externalOrderId) throw new HttpError(400, 'wrong_payment', 'That payment belongs to another order.');
    const stale = o.status === 'capturing' && Date.now() - o.updatedAt > STALE_MS;
    return o.status === 'pending' || o.status === 'payment_failed' || stale ? step(o, 'capturing') : undefined;
  });
  // Already paid, or another request is capturing it right now.
  if (!claim.committed) return { order: claim.order, firstTime: false };
  try {
    const capture = await getPayments(env).captureOrder(externalOrderId, claim.order);
    if (!capture.completed) throw new HttpError(402, 'payment_pending', 'PayPal is still reviewing this payment. We will email you when it clears.');
    const paid = await markPaid(env, orderId, capture);
    if (paid.order.status === 'capturing') throw new HttpError(409, 'payment_mismatch', 'The payment did not match your order. We have been told and will contact you.');
    return paid;
  } catch (e) {
    await move(env, orderId, (o) => (o.status === 'capturing' ? step(o, 'pending', 'Payment not completed') : undefined));
    throw e;
  }
}

/** Sends a paid order to print. Safe to call repeatedly: the print partner looks orders up by our id. */
export async function fulfill(env: Env, orderId: string): Promise<Order> {
  const claim = await move(env, orderId, (o) => {
    const stale = o.status === 'submitting' && Date.now() - o.updatedAt > STALE_MS;
    return o.status === 'paid' || o.status === 'fulfillment_failed' || stale ? step(o, 'submitting') : undefined;
  });
  if (!claim.committed) return claim.order;
  const { order } = claim;
  try {
    const secret = await assetSecret(env);
    const urls = new Map<string, string>();
    for (const i of order.items) urls.set(i.designId, await signDesignUrl(secret, publicOrigin(env), i.designId));
    const { externalId } = await getPod(env, order.shippingAddress.countryCode).submitOrder(order, urls);
    return (await move(env, orderId, (o) => (o.status === 'submitting' ? step(o, 'submitted', 'Sent to print', { fulfillment: { ...o.fulfillment, externalOrderId: externalId, lastError: '' } }) : undefined))).order;
  } catch (e) {
    return recordPodFailure(env, orderId, e instanceof Error ? e.message : 'Unknown error');
  }
}
export async function recordPodFailure(env: Env, orderId: string, reason: string): Promise<Order> {
  const { committed, order } = await move(env, orderId, (o) =>
    ['shipped', 'delivered', 'refunded', 'canceled', 'pending', 'fulfillment_failed'].includes(o.status)
      ? undefined
      : step(o, 'fulfillment_failed', 'Needs attention', { fulfillment: { ...o.fulfillment, retries: o.fulfillment.retries + 1, lastError: reason.slice(0, 400) } }),
  );
  if (committed) await alertAdmins(env, 'Order could not be sent to print', `Order ${orderId}, attempt ${order.fulfillment.retries}: ${reason}`, `podfail-${orderId}-${order.fulfillment.retries}`);
  return order;
}

const RANK: Partial<Record<OrderStatus, number>> = { paid: 1, submitting: 1, fulfillment_failed: 1, submitted: 2, in_production: 3, shipped: 4, delivered: 5 };

/** Applies a print partner update. Updates only move forward, so late or repeated webhooks are harmless. */
export async function applyPodState(env: Env, orderId: string, s: Partial<PodOrderState> & { status: PodOrderState['status'] }): Promise<Order> {
  if (s.status === 'failed') return recordPodFailure(env, orderId, 'The print partner reported a failure.');
  if (s.status === 'draft') return (await loadOrder(env, orderId))!;
  const target: OrderStatus = s.status;
  const { committed, order } = await move(env, orderId, (o) => {
    if (o.status === 'canceled' || o.status === 'refunded' || !o.payment.captureId) return undefined;
    if (target !== 'canceled' && (RANK[target] ?? 0) <= (RANK[o.status] ?? 0)) return undefined;
    const keep = o.fulfillment;
    return step(o, target, { in_production: 'Being printed', shipped: 'On its way', delivered: 'Delivered', canceled: 'Canceled by the print partner', submitted: 'Sent to print' }[target as string] ?? '', {
      fulfillment: {
        ...keep,
        externalOrderId: s.externalId || keep.externalOrderId,
        shipmentStatus: s.rawStatus ?? target,
        carrier: s.carrier || keep.carrier,
        trackingNumber: s.trackingNumber || keep.trackingNumber,
        trackingUrl: s.trackingUrl || keep.trackingUrl,
      },
    });
  });
  if (committed) {
    if (target === 'shipped') await sendShipped(env, order, await trackingToken(env, orderId)).catch((e) => console.error('shipped email', e));
    if (target === 'delivered') await sendDeliveryCheckIn(env, order).catch((e) => console.error('delivery email', e));
    if (target === 'canceled') await alertAdmins(env, 'The print partner canceled an order', `Order ${orderId} was canceled after payment. Refund the customer or send it again.`, `canceled-${orderId}`);
  }
  return order;
}
export async function markRefunded(env: Env, orderId: string): Promise<void> {
  const before = await loadOrder(env, orderId);
  const { committed, order } = await move(env, orderId, (o) => (o.status === 'refunded' ? undefined : step(o, 'refunded', 'Payment refunded')));
  if (committed && before && ['submitted', 'fulfillment_failed'].includes(before.status) && order.fulfillment.externalOrderId) {
    await getPod(env, order.shippingAddress.countryCode)
      .cancelOrder(order)
      .catch((e) => alertAdmins(env, 'Refunded order is still printing', `Order ${orderId} was refunded but could not be canceled: ${e instanceof Error ? e.message : e}`, `cancel-${orderId}`));
  }
}

/** Runs `work` once per event id. If it throws, the claim is released so the sender can retry. */
export async function once(env: Env, eventId: string, type: string, work: () => Promise<void>): Promise<boolean> {
  const store = getStore(env);
  const path = `webhookEvents/${eventId}`;
  const { committed } = await transact<{ at: number; done?: boolean }>(store, path, (seen) => (seen && (seen.done || Date.now() - seen.at < 120_000) ? undefined : { at: Date.now(), type, done: false }));
  if (!committed) return false;
  try {
    await work();
    await store.set(path, { at: Date.now(), type, done: true });
    return true;
  } catch (e) {
    await store.remove(path).catch(() => undefined);
    throw e;
  }
}

export function toPublicOrder(o: Order): PublicOrder {
  // Internal states read as plain progress to the customer.
  const status: OrderStatus = o.status === 'submitting' || o.status === 'fulfillment_failed' ? 'paid' : o.status;
  return {
    id: o.id,
    status,
    subtotalUsd: o.subtotalUsd,
    shippingUsd: o.shippingUsd,
    discountUsd: o.discountUsd,
    totalUsd: o.totalUsd,
    timeline: o.timeline.filter((t) => !['submitting', 'capturing', 'fulfillment_failed'].includes(t.status)),
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    items: o.items.map(({ productId, slug, title, color, size, quantity, unitPriceUsd, imageUrl }) => ({ productId, slug, title, color, size, quantity, unitPriceUsd, imageUrl })),
    shipTo: { name: o.shippingAddress.name, city: o.shippingAddress.city, countryCode: o.shippingAddress.countryCode },
    tracking: { carrier: o.fulfillment.carrier, number: o.fulfillment.trackingNumber, url: o.fulfillment.trackingUrl },
  };
}
