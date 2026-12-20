import { Hono } from 'hono';
import type { AppContext } from '../auth';
import { sha256Hex, verifyPrintfulSignature, verifyPrintifySignature } from '../crypto';
import { HttpError, need, type Env } from '../env';
import { readLimited } from '../http';
import { getPayments, type PaymentEvent } from '../providers/payments';
import { getPod } from '../providers/pod';
import { cleanUrl, mapPrintfulStatus, parseMockupTask, type PfMockupTask } from '../providers/pod/printful';
import { getStore } from '../rtdb';
import { parseProduct } from '../services/catalog';
import { afterPaid, applyPodState, captureOrder, loadOrder, markPaid, markRefunded, once, recordPodFailure } from '../services/orders';
import { ingestMockups, updateStock } from '../services/studio';

export const webhookRoutes = new Hono<AppContext>();
const MAX = 512 * 1024;
const unsigned = () => new HttpError(401, 'bad_signature', 'Signature missing or invalid.');

export async function handlePayment(env: Env, e: PaymentEvent): Promise<void> {
  if (e.kind === 'approved') {
    // The shopper approved the payment but never came back to the site. Finish it for them.
    const rows = await getStore(env).query<{ id: string; status: string }>('orders', { orderBy: 'status', equalTo: 'pending' });
    const hit = Object.values(rows).find((o) => (o as unknown as { payment?: { externalOrderId?: string } }).payment?.externalOrderId === e.externalOrderId);
    if (!hit) return;
    const r = await captureOrder(env, hit.id, e.externalOrderId);
    if (r.firstTime) await afterPaid(env, r.order);
    return;
  }
  const id = e.capture?.reference;
  if (!id || !/^LY[0-9A-F]{12}$/.test(id) || !(await loadOrder(env, id))) return;
  if (e.kind === 'captured') {
    const r = await markPaid(env, id, e.capture!);
    if (r.firstTime) await afterPaid(env, r.order);
  } else if (e.kind === 'refunded') {
    await markRefunded(env, id);
  }
}

async function paymentHook(env: Env, raw: Uint8Array<ArrayBuffer>, headers: Headers): Promise<void> {
  const event = await getPayments(env).verifyWebhook(raw, headers);
  if (!event) throw unsigned();
  await once(env, `pay-${(await sha256Hex(event.id)).slice(0, 40)}`, event.kind, () => handlePayment(env, event));
}
webhookRoutes.post('/paypal', async (c) => {
  await paymentHook(c.env, await readLimited(c.req.raw, MAX), c.req.raw.headers);
  return c.json({ ok: true });
});
webhookRoutes.post('/stripe', async (c) => {
  await paymentHook(c.env, await readLimited(c.req.raw, MAX), c.req.raw.headers);
  return c.json({ ok: true });
});

interface PfEvent {
  type: string;
  occurred_at: string;
  data: unknown;
}
export async function handlePrintful(env: Env, e: PfEvent): Promise<void> {
  if (e.type === 'catalog_stock_updated') {
    return updateStock(env, e.data as { catalog_variant_id: number; availability: string }[]);
  }
  if (e.type === 'mockup_task_finished') {
    const task = e.data as PfMockupTask;
    const rows = await getStore(env).query<unknown>('products', { orderBy: 'status', equalTo: 'draft' });
    const p = Object.values(rows)
      .map(parseProduct)
      .find((x) => x?.mockupTaskId === String(task.id));
    if (p && task.status === 'completed') await ingestMockups(env, p, parseMockupTask(task));
    return;
  }
  const data = e.data as { reason?: string; order?: { id: number; external_id: string; status: string }; shipment?: { tracking_number?: string; tracking_url?: string } };
  const id = data.order?.external_id ?? '';
  // Orders made by hand in the Printful dashboard have no matching id here.
  if (!/^LY[0-9A-F]{12}$/.test(id) || !(await loadOrder(env, id))) return;
  const base = { externalId: String(data.order!.id), rawStatus: data.order!.status };
  switch (e.type) {
    case 'order_failed':
      await recordPodFailure(env, id, data.reason ?? 'Printful reported a failure.');
      return;
    case 'shipment_sent':
    case 'shipment_delivered': {
      const tracking = { trackingNumber: data.shipment?.tracking_number ?? '', trackingUrl: cleanUrl(data.shipment?.tracking_url) };
      await applyPodState(env, id, { ...base, ...tracking, status: e.type === 'shipment_sent' ? 'shipped' : 'delivered' });
      return;
    }
    case 'order_canceled':
      await applyPodState(env, id, { ...base, status: 'canceled' });
      return;
    case 'order_created':
    case 'order_updated':
      await applyPodState(env, id, { ...base, status: mapPrintfulStatus(data.order!.status) });
  }
}
webhookRoutes.post('/printful', async (c) => {
  const raw = await readLimited(c.req.raw, MAX);
  const { PRINTFUL_WEBHOOK_SECRET } = need(c.env, 'PRINTFUL_WEBHOOK_SECRET');
  if (!(await verifyPrintfulSignature(raw, c.req.header('x-pf-webhook-signature') ?? null, PRINTFUL_WEBHOOK_SECRET))) throw unsigned();
  const e = JSON.parse(new TextDecoder().decode(raw)) as PfEvent;
  // Printful changes the "retries" count on each delivery, so the key comes from the parts that stay the same.
  const key = (await sha256Hex(JSON.stringify([e.type, e.occurred_at, e.data]))).slice(0, 40);
  await once(c.env, `pf-${key}`, e.type, () => handlePrintful(c.env, e));
  return c.json({ ok: true });
});

webhookRoutes.post('/printify', async (c) => {
  const raw = await readLimited(c.req.raw, MAX);
  const { PRINTIFY_WEBHOOK_SECRET } = need(c.env, 'PRINTIFY_WEBHOOK_SECRET');
  if (!(await verifyPrintifySignature(raw, c.req.header('x-pfy-signature') ?? null, PRINTIFY_WEBHOOK_SECRET))) throw unsigned();
  const e = JSON.parse(new TextDecoder().decode(raw)) as { id: string; type: string; resource: { id: string } };
  await once(c.env, `pfy-${(await sha256Hex(e.id)).slice(0, 40)}`, e.type, async () => {
    // Printify sends only its own id, so read the current state back from its API.
    for (const status of ['submitted', 'in_production', 'shipped']) {
      const rows = await getStore(c.env).query<{ id: string; fulfillment?: { externalOrderId?: string } }>('orders', { orderBy: 'status', equalTo: status });
      const hit = Object.values(rows).find((o) => o.fulfillment?.externalOrderId === e.resource.id);
      const order = hit && (await loadOrder(c.env, hit.id));
      if (order) {
        await applyPodState(c.env, order.id, await getPod(c.env, order.shippingAddress.countryCode).getOrder(order));
        return;
      }
    }
  });
  return c.json({ ok: true });
});
