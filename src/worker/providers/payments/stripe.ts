import { toCents } from '../../../shared/pricing';
import { fromHex, hmacSha256, timingSafeEqual } from '../../crypto';
import { HttpError, need, type Env } from '../../env';
import type { CaptureResult, PaymentProvider } from './types';

interface Session {
  id: string;
  url: string | null;
  payment_status: string;
  payment_intent: string | null;
  amount_total: number;
  currency: string;
  client_reference_id: string | null;
}

/** Secondary processor using hosted Checkout. Set PAYMENT_PROVIDER to "stripe" to use it. */
export function stripe(env: Env): PaymentProvider {
  async function api(method: string, path: string, form?: URLSearchParams, idempotencyKey?: string): Promise<Session> {
    const { STRIPE_SECRET_KEY } = need(env, 'STRIPE_SECRET_KEY');
    const res = await fetch(`https://api.stripe.com/v1${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: form,
    });
    if (!res.ok) {
      const e = await res.json<{ error?: { message?: string } }>().catch(() => null);
      throw new HttpError(502, 'stripe_error', e?.error?.message ?? 'Stripe could not start this payment.');
    }
    return res.json<Session>();
  }
  const toResult = (s: Session): CaptureResult => ({
    completed: s.payment_status === 'paid',
    captureId: s.payment_intent ?? '',
    amountUsd: s.amount_total / 100,
    currency: s.currency.toUpperCase(),
    reference: s.client_reference_id ?? '',
  });
  return {
    name: 'stripe',
    async createOrder(order, urls) {
      const f = new URLSearchParams({
        mode: 'payment',
        client_reference_id: order.id,
        customer_email: order.email,
        success_url: `${urls.returnUrl}&token={CHECKOUT_SESSION_ID}`,
        cancel_url: urls.cancelUrl,
      });
      order.items.forEach((i, n) => {
        f.set(`line_items[${n}][quantity]`, String(i.quantity));
        f.set(`line_items[${n}][price_data][currency]`, 'usd');
        f.set(`line_items[${n}][price_data][unit_amount]`, String(toCents(i.unitPriceUsd)));
        f.set(`line_items[${n}][price_data][product_data][name]`, `${i.title}, ${i.color}, ${i.size}`);
      });
      const ship = 'shipping_options[0][shipping_rate_data]';
      f.set(`${ship}[type]`, 'fixed_amount');
      f.set(`${ship}[display_name]`, 'Shipping');
      f.set(`${ship}[fixed_amount][amount]`, String(toCents(order.shippingUsd)));
      f.set(`${ship}[fixed_amount][currency]`, 'usd');
      const s = await api('POST', '/checkout/sessions', f, order.idempotencyKey);
      if (!s.url) throw new HttpError(502, 'stripe_error', 'Stripe did not return a payment page.');
      return { externalOrderId: s.id, approveUrl: s.url };
    },
    async captureOrder(id) {
      return toResult(await api('GET', `/checkout/sessions/${encodeURIComponent(id)}`));
    },
    async verifyWebhook(raw, headers) {
      const { STRIPE_WEBHOOK_SECRET } = need(env, 'STRIPE_WEBHOOK_SECRET');
      const parts = (headers.get('stripe-signature') ?? '').split(',').map((p) => p.trim().split('='));
      const t = parts.find(([k]) => k === 't')?.[1];
      if (!t || !(Math.abs(Date.now() / 1000 - Number(t)) <= 300)) return null;
      const text = new TextDecoder().decode(raw);
      const expected = await hmacSha256(STRIPE_WEBHOOK_SECRET, `${t}.${text}`);
      if (!parts.some(([k, v]) => k === 'v1' && /^[0-9a-f]{64}$/.test(v ?? '') && timingSafeEqual(expected, fromHex(v!)))) return null;
      const e = JSON.parse(text) as { id: string; type: string; data: { object: Session } };
      if (e.type !== 'checkout.session.completed') return { id: e.id, kind: 'other', externalOrderId: '' };
      return { id: e.id, kind: 'captured', externalOrderId: e.data.object.id, capture: toResult(e.data.object) };
    },
  };
}
