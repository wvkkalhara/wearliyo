import { HttpError } from '../../env';
import type { PodProvider } from './types';

/**
 * Seat for a local print shop. To use one:
 *   1. Implement the PodProvider methods below against the shop's API (or an email/WhatsApp job sheet).
 *   2. Add the country codes it serves to REGIONAL_COUNTRIES.
 * Checkout, orders and the storefront need no changes.
 */
export const REGIONAL_COUNTRIES: string[] = []; // for example ['LK']

const offline = async (): Promise<never> => {
  throw new HttpError(501, 'regional_partner_not_configured', 'No local print partner is connected for this country.');
};
export const regionalPartner: PodProvider = {
  name: 'regional',
  listBlanks: offline,
  getBlank: offline,
  shippingRates: offline,
  createMockups: offline,
  getMockups: offline,
  submitOrder: offline,
  getOrder: offline,
  cancelOrder: offline,
};
