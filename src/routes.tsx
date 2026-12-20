import { lazy, type ComponentType } from 'react';

type Loader = () => Promise<{ default: ComponentType }>;
const table: [pattern: RegExp, path: string, load: Loader][] = [
  [/^\/$/, '/', () => import('./pages/Home')],
  [/^\/wardrobe/, '/wardrobe', () => import('./pages/Wardrobe')],
  [/^\/match/, '/match', () => import('./pages/Match')],
  [/^\/lookbook/, '/lookbook', () => import('./pages/Lookbook')],
  [/^\/packing/, '/packing', () => import('./pages/Packing')],
  [/^\/stats/, '/stats', () => import('./pages/Stats')],
  [/^\/stylist/, '/stylist', () => import('./pages/Stylist')],
  [/^\/shop\/.+/, '/shop/:slug', () => import('./pages/ProductDetail')],
  [/^\/shop/, '/shop', () => import('./pages/Shop')],
  [/^\/guides/, '/guides/:slug?', () => import('./pages/Guides')],
  [/^\/bag/, '/bag', () => import('./pages/Bag')],
  [/^\/checkout/, '/checkout/:step?', () => import('./pages/Checkout')],
  [/^\/orders/, '/orders/:orderId?', () => import('./pages/Orders')],
  [/^\/legal/, '/legal/:slug', () => import('./pages/Legal')],
  [/^\/account/, '/account', () => import('./pages/Account')],
  [/^\/admin/, '/admin/:tab?', () => import('./pages/Admin')],
];
export const routes = table.map(([, path, load]) => ({ path, Page: lazy(load) }));

const started = new Set<string>();
export function preload(to: string): void {
  const hit = table.find(([p]) => p.test(to));
  if (!hit || started.has(hit[1])) return;
  started.add(hit[1]);
  void hit[2]().catch(() => started.delete(hit[1]));
}
