import { HttpError } from '../../env';
import type { PaymentProvider } from './types';

const notConnected = async (): Promise<never> => {
  throw new HttpError(501, 'processor_not_configured', 'Verifone (2Checkout) is not connected. Use PayPal or Stripe.');
};
/** Seat for Verifone (2Checkout). Implements the shared interface and refuses clearly until it is connected. */
export const verifone: PaymentProvider = { name: 'verifone', createOrder: notConnected, captureOrder: notConnected, verifyWebhook: notConnected };
