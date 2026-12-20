import type { Order } from '@/shared/schemas';

export type StudioOrder = Omit<Order, 'trackingTokenHash' | 'guestEmailHash' | 'requestHash' | 'idempotencyKey'>;

export interface BagLine {
  productId: string;
  variantId: string;
  quantity: number;
  slug: string;
  title: string;
  color: string;
  size: string;
  imageUrl: string;
  /** Shown while browsing. The server sets the real price at checkout. */
  priceUsd: number;
}
export interface Session {
  uid: string;
  email: string | null;
  /** Guests have an account on this device only. */
  guest: boolean;
  admin: boolean;
}
