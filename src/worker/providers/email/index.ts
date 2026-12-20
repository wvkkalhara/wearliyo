import { brand } from '../../../config/brand.config';
import { money } from '../../../shared/pricing';
import type { Order } from '../../../shared/schemas';
import { randomId } from '../../crypto';
import { isMock, need, type Env } from '../../env';
import { getStore } from '../../rtdb';
import { publicOrigin } from '../../services/catalog';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function layout(heading: string, body: string): string {
  const t = brand.theme;
  return `<!doctype html><html><body style="margin:0;background:${t.padLight};font-family:Helvetica,Arial,sans-serif;color:#18181b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff">
<tr><td style="background:${t.canvas};color:${t.ink};padding:22px 32px;font-size:20px">${esc(brand.name)}</td></tr>
<tr><td style="padding:32px"><h1 style="font-size:24px;font-weight:normal;margin:0 0 16px">${esc(heading)}</h1>${body}</td></tr>
<tr><td style="padding:20px 32px;border-top:1px solid #e4e4e0;font-size:13px;color:#6b6b70">Questions? Write to ${esc(brand.supportEmail)}.</td></tr>
</table></td></tr></table></body></html>`;
}
const button = (href: string, label: string) =>
  `<p style="margin:24px 0"><a href="${esc(href)}" style="background:${brand.theme.canvas};color:${brand.theme.ink};padding:13px 22px;text-decoration:none;display:inline-block">${esc(label)}</a></p>`;

async function send(env: Env, to: string, subject: string, html: string, key: string): Promise<void> {
  if (isMock(env)) {
    await getStore(env).set(`adminLogs/${randomId('mail')}`, { at: Date.now(), kind: 'email', message: `Sandbox email, not sent: ${subject}` });
    return;
  }
  const { RESEND_API_KEY } = need(env, 'RESEND_API_KEY');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({ from: env.EMAIL_FROM || `${brand.name} <orders@${brand.domain}>`, to: [to], reply_to: brand.supportEmail, subject, html }),
  });
  await res.body?.cancel();
  if (!res.ok) throw new Error(`Email provider returned ${res.status}`);
}

/** The tracking token sits after the # so it never reaches server logs or referrers. */
export const orderUrl = (env: Env, orderId: string, token?: string) => `${publicOrigin(env)}/orders/${orderId}${token ? `#t=${token}` : ''}`;

export async function sendOrderConfirmation(env: Env, o: Order, token: string) {
  const line = 'padding:8px 0;border-bottom:1px solid #eee';
  const rows = o.items
    .map(
      (i) =>
        `<tr><td style="${line}">${esc(i.title)}<br><span style="color:#6b6b70;font-size:13px">${esc(i.color)}, ${esc(i.size)}, quantity ${i.quantity}</span></td><td align="right" style="${line}">$${money(i.unitPriceUsd * i.quantity)}</td></tr>`,
    )
    .join('');
  const totals = `<tr><td style="padding:8px 0">Shipping</td><td align="right">$${money(o.shippingUsd)}</td></tr><tr><td style="padding:8px 0"><strong>Total (USD)</strong></td><td align="right"><strong>$${money(o.totalUsd)}</strong></td></tr>`;
  const body = `<p>We have your payment and your pieces are going to print. You will get a tracking link when they ship.</p><table width="100%" cellpadding="0" cellspacing="0" style="font-size:15px">${rows}${totals}</table>${button(orderUrl(env, o.id, token), 'View your order')}`;
  await send(env, o.email, `Order ${o.id} is confirmed`, layout('Your order is confirmed', body), `confirm-${o.id}`);
}
export async function sendShipped(env: Env, o: Order, token: string) {
  const f = o.fulfillment;
  const body = `<p>${f.carrier ? `${esc(f.carrier)} has your parcel.` : 'Your parcel has left the print studio.'}${f.trackingNumber ? ` Tracking number ${esc(f.trackingNumber)}.` : ''}</p>${button(f.trackingUrl || orderUrl(env, o.id, token), 'Track your parcel')}`;
  await send(env, o.email, `Order ${o.id} has shipped`, layout('Your order is on its way', body), `shipped-${o.id}`);
}
export async function sendDeliveryCheckIn(env: Env, o: Order) {
  const body = `<p>The carrier says your order was delivered. If anything is damaged, misprinted or wrong, reply with a photo within ${brand.returnPolicyDays} days and we will replace it or refund you.</p>`;
  await send(env, o.email, `Did order ${o.id} arrive safely?`, layout('Did everything arrive as it should?', body), `delivered-${o.id}`);
}
/** Tells every admin that something needs a person. Failing to send never breaks the order itself. */
export async function alertAdmins(env: Env, subject: string, message: string, key: string) {
  await getStore(env)
    .set(`adminLogs/${randomId('alert')}`, { at: Date.now(), kind: 'alert', message: `${subject}: ${message}`.slice(0, 500) })
    .catch((e) => console.error('admin log failed', e));
  const admins = (env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const to of admins) {
    const body = `<p>${esc(message)}</p>${button(`${publicOrigin(env)}/admin/orders`, 'Open the studio')}`;
    await send(env, to, `[${brand.name}] ${subject}`, layout(subject, body), key).catch((e) => console.error('alert email failed', e));
  }
}
