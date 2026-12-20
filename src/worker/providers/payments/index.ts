import { HttpError, isMock, type Env } from '../../env';
import { paypal } from './paypal';
import { stripe } from './stripe';
import type { PaymentProvider } from './types';
import { verifone } from './verifone-2co';

/** Sandbox processor: sends the shopper to a page in this app where they approve a pretend payment. */
const mockPayments: PaymentProvider = {
  name: 'mock',
  async createOrder(order, urls) {
    const externalOrderId = `MOCKPAY-${order.id}`;
    return { externalOrderId, approveUrl: `${urls.returnUrl}&token=${externalOrderId}&sandbox=1` };
  },
  async captureOrder(externalOrderId, order) {
    if (externalOrderId !== `MOCKPAY-${order.id}`) throw new HttpError(400, 'wrong_payment', 'That payment belongs to another order.');
    return { completed: true, captureId: `MOCKCAP-${order.id}`, amountUsd: order.totalUsd, currency: 'USD', reference: order.id };
  },
  async verifyWebhook() {
    return null;
  },
};

export function getPayments(env: Env): PaymentProvider {
  if (isMock(env)) return mockPayments;
  if (env.PAYMENT_PROVIDER === 'stripe') return stripe(env);
  if (env.PAYMENT_PROVIDER === 'verifone') return verifone;
  return paypal(env);
}
export type { CaptureResult, PaymentEvent, PaymentProvider } from './types';
