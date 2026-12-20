import { OrderSchema, type Order, type OrderStatus } from '../shared/schemas';
import { isMock, type Env } from './env';
import { alertAdmins } from './providers/email';
import { getCatalogPod, getPod } from './providers/pod';
import { getStore } from './rtdb';
import { parseProduct } from './services/catalog';
import { refreshFx } from './services/misc';
import { afterPaid, applyPodState, captureOrder, fulfill, MAX_POD_RETRIES } from './services/orders';
import { ingestMockups } from './services/studio';

const BATCH = 15;
const DAY = 86_400_000;

async function byStatus(env: Env, status: OrderStatus): Promise<Order[]> {
  const rows = await getStore(env).query<unknown>('orders', { orderBy: 'status', equalTo: status });
  return Object.values(rows)
    .map((r) => OrderSchema.parse(r))
    .sort((a, b) => a.updatedAt - b.updatedAt);
}

/** Runs every four hours. Each job is separate, so one failing partner never blocks the others. */
export async function runCron(env: Env): Promise<void> {
  const job = async (name: string, work: () => Promise<unknown>) => {
    try {
      await work();
    } catch (e) {
      console.error(`cron ${name} failed`, e);
    }
  };
  const now = Date.now();

  await job('fx', () => refreshFx(env));

  // Payments that were interrupted between approval and our own record of them.
  await job('captures', async () => {
    for (const o of (await byStatus(env, 'capturing')).filter((x) => now - x.updatedAt > 15 * 60_000).slice(0, BATCH)) {
      await job(`capture ${o.id}`, async () => {
        const r = await captureOrder(env, o.id, o.payment.externalOrderId);
        if (r.firstTime) await afterPaid(env, r.order);
      });
    }
  });

  // Paid orders that never reached the print partner.
  await job('retries', async () => {
    const waiting = [...(await byStatus(env, 'paid')), ...(await byStatus(env, 'submitting')), ...(await byStatus(env, 'fulfillment_failed'))].filter((o) => now - o.updatedAt > 10 * 60_000);
    for (const o of waiting.slice(0, BATCH)) {
      if (o.fulfillment.retries < MAX_POD_RETRIES) await job(`fulfil ${o.id}`, () => fulfill(env, o.id));
      else if (now - o.updatedAt < DAY) await alertAdmins(env, 'An order is stuck', `Order ${o.id} failed ${o.fulfillment.retries} times and is no longer retried automatically. Last error: ${o.fulfillment.lastError}`, `stuck-${o.id}`);
    }
  });

  if (!isMock(env)) {
    // Backup for missed webhooks.
    await job('poll', async () => {
      const open = [...(await byStatus(env, 'submitted')), ...(await byStatus(env, 'in_production')), ...(await byStatus(env, 'shipped'))].filter((o) => now - o.createdAt < 90 * DAY);
      for (const o of open.slice(0, BATCH)) {
        await job(`poll ${o.id}`, async () => applyPodState(env, o.id, await getPod(env, o.shippingAddress.countryCode).getOrder(o)));
      }
    });
  }
  {
    await job('mockups', async () => {
      const drafts = Object.values(await getStore(env).query<unknown>('products', { orderBy: 'status', equalTo: 'draft' })).map(parseProduct);
      for (const p of drafts) {
        if (!p?.mockupTaskId) continue;
        await job(`mockup ${p.id}`, async () => {
          const r = await getCatalogPod(env).getMockups(p.mockupTaskId!);
          if (r.status === 'completed') await ingestMockups(env, p, r);
        });
      }
    });
  }

  // Unpaid orders hold a name and address, so they are removed after a week. Old event records go after 60 days.
  await job('cleanup', async () => {
    const store = getStore(env);
    for (const o of (await byStatus(env, 'pending')).filter((x) => now - x.createdAt > 7 * DAY).slice(0, 50)) await store.remove(`orders/${o.id}`);
    for (const root of ['webhookEvents', 'aiLogs', 'adminLogs']) {
      const old = await store.query<unknown>(root, { orderBy: 'at', endAt: now - 60 * DAY, limitToFirst: 100 });
      for (const id of Object.keys(old)) await store.remove(`${root}/${id}`);
    }
  });
}
