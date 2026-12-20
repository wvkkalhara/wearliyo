import type { Order } from '../../../shared/schemas';

export interface CaptureResult {
  completed: boolean;
  captureId: string;
  amountUsd: number;
  currency: string;
  /** Our own order id, echoed back by the processor. */
  reference: string;
}
export interface PaymentEvent {
  id: string;
  kind: 'approved' | 'captured' | 'refunded' | 'denied' | 'other';
  externalOrderId: string;
  capture?: CaptureResult;
}
export interface PaymentProvider {
  name: 'paypal' | 'stripe' | 'verifone' | 'mock';
  createOrder(order: Order, urls: { returnUrl: string; cancelUrl: string }): Promise<{ externalOrderId: string; approveUrl: string }>;
  captureOrder(externalOrderId: string, order: Order): Promise<CaptureResult>;
  /** Returns null when the signature is missing or wrong. */
  verifyWebhook(rawBody: Uint8Array<ArrayBuffer>, headers: Headers): Promise<PaymentEvent | null>;
}
