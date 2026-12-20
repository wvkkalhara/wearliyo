import { importX509 } from 'jose';
import { brand } from '../../../config/brand.config';
import { money } from '../../../shared/pricing';
import { fromBase64, isPaypalCertUrl, paypalSignedMessage } from '../../crypto';
import { HttpError, need, type Env } from '../../env';
import type { CaptureResult, PaymentEvent, PaymentProvider } from './types';

interface PpCapture {
  id: string;
  status: string;
  custom_id?: string;
  invoice_id?: string;
  amount: { value: string; currency_code: string };
  supplementary_data?: { related_ids?: { order_id?: string } };
}
interface PpOrder {
  id: string;
  status: string;
  links?: { rel: string; href: string }[];
  purchase_units?: { custom_id?: string; payments?: { captures?: PpCapture[] } }[];
}

let token: { value: string; expires: number; client: string } | null = null;
const certCache = new Map<string, string>();

export function paypal(env: Env): PaymentProvider {
  const base = env.PAYPAL_ENV === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';

  async function accessToken(): Promise<string> {
    const s = need(env, 'PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET');
    const client = `${base}:${s.PAYPAL_CLIENT_ID}`;
    if (token && token.client === client && token.expires > Date.now() + 60_000) return token.value;
    const res = await fetch(`${base}/v1/oauth2/token`, {
      method: 'POST',
      headers: { Authorization: `Basic ${btoa(`${s.PAYPAL_CLIENT_ID}:${s.PAYPAL_CLIENT_SECRET}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=client_credentials',
    });
    if (!res.ok) throw new HttpError(502, 'paypal_auth_failed', 'PayPal rejected the store credentials.');
    const json = await res.json<{ access_token: string; expires_in: number }>();
    token = { value: json.access_token, expires: Date.now() + json.expires_in * 1000, client };
    return token.value;
  }
  async function api(method: string, path: string, body?: unknown, requestId?: string): Promise<Response> {
    return fetch(base + path, {
      method,
      headers: {
        Authorization: `Bearer ${await accessToken()}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
        ...(requestId ? { 'PayPal-Request-Id': requestId } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }
  const toResult = (o: PpOrder): CaptureResult => {
    const unit = o.purchase_units?.[0];
    const c = unit?.payments?.captures?.[0];
    return {
      completed: c?.status === 'COMPLETED',
      captureId: c?.id ?? '',
      amountUsd: Number(c?.amount.value ?? 0),
      currency: c?.amount.currency_code ?? '',
      reference: c?.custom_id ?? unit?.custom_id ?? '',
    };
  };

  async function selfVerify(raw: Uint8Array<ArrayBuffer>, h: Headers, webhookId: string): Promise<boolean> {
    const id = h.get('paypal-transmission-id');
    const time = h.get('paypal-transmission-time');
    const sig = h.get('paypal-transmission-sig');
    const certUrl = h.get('paypal-cert-url');
    if (!id || !time || !sig || !certUrl || !isPaypalCertUrl(certUrl)) return false;
    let pem = certCache.get(certUrl) ?? (await env.APP_KV.get(`ppcert:${certUrl}`));
    if (!pem) {
      const res = await fetch(certUrl, { redirect: 'manual' });
      if (!res.ok) throw new Error('certificate unavailable');
      pem = await res.text();
      await env.APP_KV.put(`ppcert:${certUrl}`, pem, { expirationTtl: 86400 });
    }
    certCache.set(certUrl, pem);
    const key = await importX509(pem, 'RS256');
    return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, fromBase64(sig), new TextEncoder().encode(paypalSignedMessage(id, time, webhookId, raw)));
  }
  async function postbackVerify(raw: Uint8Array, h: Headers, webhookId: string): Promise<boolean> {
    const res = await api('POST', '/v1/notifications/verify-webhook-signature', {
      auth_algo: h.get('paypal-auth-algo'),
      cert_url: h.get('paypal-cert-url'),
      transmission_id: h.get('paypal-transmission-id'),
      transmission_sig: h.get('paypal-transmission-sig'),
      transmission_time: h.get('paypal-transmission-time'),
      webhook_id: webhookId,
      webhook_event: JSON.parse(new TextDecoder().decode(raw)),
    });
    return res.ok && (await res.json<{ verification_status: string }>()).verification_status === 'SUCCESS';
  }

  return {
    name: 'paypal',
    async createOrder(order, urls) {
      const a = order.shippingAddress;
      const usd = (v: number) => ({ currency_code: 'USD', value: money(v) });
      const res = await api(
        'POST',
        '/v2/checkout/orders',
        {
          intent: 'CAPTURE',
          purchase_units: [
            {
              reference_id: order.id,
              custom_id: order.id,
              invoice_id: order.id,
              description: `${brand.name} order ${order.id}`,
              amount: { ...usd(order.totalUsd), breakdown: { item_total: usd(order.subtotalUsd), shipping: usd(order.shippingUsd), discount: usd(order.discountUsd) } },
              items: order.items.map((i) => ({
                name: i.title.slice(0, 120),
                sku: i.sku,
                description: `${i.color}, ${i.size}`,
                quantity: String(i.quantity),
                unit_amount: usd(i.unitPriceUsd),
                category: 'PHYSICAL_GOODS',
              })),
              shipping: {
                name: { full_name: a.name },
                address: {
                  address_line_1: a.address1,
                  address_line_2: a.address2 || undefined,
                  admin_area_2: a.city,
                  admin_area_1: a.stateCode || undefined,
                  postal_code: a.zip || undefined,
                  country_code: a.countryCode,
                },
              },
            },
          ],
          payment_source: {
            paypal: {
              experience_context: {
                brand_name: brand.name,
                shipping_preference: 'SET_PROVIDED_ADDRESS',
                user_action: 'PAY_NOW',
                return_url: urls.returnUrl,
                cancel_url: urls.cancelUrl,
              },
            },
          },
        },
        order.idempotencyKey,
      );
      const json = await res.json<PpOrder & { details?: { description?: string }[] }>();
      const approveUrl = json.links?.find((l) => l.rel === 'payer-action' || l.rel === 'approve')?.href;
      if (!res.ok || !approveUrl) {
        throw new HttpError(502, 'paypal_error', json.details?.[0]?.description ?? 'PayPal could not start this payment. Check the delivery address and try again.');
      }
      return { externalOrderId: json.id, approveUrl };
    },
    async captureOrder(externalOrderId, order) {
      const path = `/v2/checkout/orders/${encodeURIComponent(externalOrderId)}`;
      const res = await api('POST', `${path}/capture`, {}, `cap-${order.idempotencyKey}`);
      const json = await res.json<PpOrder & { details?: { issue?: string; description?: string }[] }>();
      if (res.ok) return toResult(json);
      const issue = json.details?.[0]?.issue;
      if (issue === 'ORDER_ALREADY_CAPTURED') {
        const again = await api('GET', path);
        if (again.ok) return toResult(await again.json<PpOrder>());
      }
      if (issue === 'ORDER_NOT_APPROVED') throw new HttpError(402, 'not_approved', 'The payment was not approved in PayPal. You have not been charged.');
      if (issue === 'INSTRUMENT_DECLINED') throw new HttpError(402, 'declined', 'PayPal declined that payment method. Choose another one and try again.');
      throw new HttpError(502, 'paypal_error', json.details?.[0]?.description ?? 'PayPal could not complete this payment.');
    },
    async verifyWebhook(raw, headers) {
      const { PAYPAL_WEBHOOK_ID } = need(env, 'PAYPAL_WEBHOOK_ID');
      if (!isPaypalCertUrl(headers.get('paypal-cert-url') ?? '')) return null;
      let ok: boolean;
      try {
        ok = await selfVerify(raw, headers, PAYPAL_WEBHOOK_ID);
      } catch {
        // The certificate could not be fetched or read, so ask PayPal directly.
        ok = await postbackVerify(raw, headers, PAYPAL_WEBHOOK_ID);
      }
      return ok ? parsePaypalEvent(JSON.parse(new TextDecoder().decode(raw))) : null;
    },
  };
}

export function parsePaypalEvent(e: { id: string; event_type: string; resource?: PpCapture }): PaymentEvent {
  const r = e.resource;
  const kinds: Record<string, PaymentEvent['kind']> = {
    'CHECKOUT.ORDER.APPROVED': 'approved',
    'PAYMENT.CAPTURE.COMPLETED': 'captured',
    'PAYMENT.CAPTURE.REFUNDED': 'refunded',
    'PAYMENT.CAPTURE.REVERSED': 'refunded',
    'PAYMENT.CAPTURE.DENIED': 'denied',
  };
  const kind = kinds[e.event_type] ?? 'other';
  return {
    id: e.id,
    kind,
    externalOrderId: kind === 'approved' ? (r?.id ?? '') : (r?.supplementary_data?.related_ids?.order_id ?? ''),
    capture:
      kind === 'approved' || kind === 'other' || !r
        ? undefined
        : {
            completed: kind === 'captured',
            captureId: r.id,
            amountUsd: Number(r.amount?.value ?? 0),
            currency: r.amount?.currency_code ?? '',
            reference: r.custom_id ?? r.invoice_id ?? '',
          },
  };
}
