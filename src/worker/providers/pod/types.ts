import type { Address, Order, ShippingRate, Variant } from '../../../shared/schemas';

export interface Blank {
  id: string;
  name: string;
  brand: string;
  kind: string;
  image: string;
  colors: { name: string; hex: string }[];
}
export interface BlankDetail extends Blank {
  technique: string;
  placement: string;
  printArea: { widthIn: number; heightIn: number };
  composition: string;
  gsm: number;
  variants: Omit<Variant, 'priceUsd' | 'sku' | 'id'>[];
  sizeChart: { size: string; chestCm: number; lengthCm: number }[];
}
export interface RateItem {
  externalVariantId: number;
  quantity: number;
}
export interface MockupResult {
  status: 'pending' | 'completed' | 'failed';
  images: { externalVariantId: number; url: string; view: string }[];
  error?: string;
}
export interface PodOrderState {
  externalId: string;
  status: 'draft' | 'submitted' | 'in_production' | 'shipped' | 'delivered' | 'canceled' | 'failed';
  carrier: string;
  trackingNumber: string;
  trackingUrl: string;
  rawStatus: string;
}
export interface PodProvider {
  name: 'printful' | 'printify' | 'regional' | 'mock';
  listBlanks(): Promise<Blank[]>;
  getBlank(id: string): Promise<BlankDetail>;
  shippingRates(to: Pick<Address, 'countryCode' | 'stateCode' | 'zip'>, items: RateItem[]): Promise<ShippingRate[]>;
  createMockups(blankId: string, variantIds: number[], designUrl: string, placement: string, technique: string): Promise<string>;
  getMockups(taskId: string): Promise<MockupResult>;
  /** Creates the order if it does not exist yet, then confirms it. Safe to call again after a failure. */
  submitOrder(order: Order, designUrls: Map<string, string>): Promise<{ externalId: string }>;
  getOrder(order: Order): Promise<PodOrderState>;
  cancelOrder(order: Order): Promise<void>;
}
