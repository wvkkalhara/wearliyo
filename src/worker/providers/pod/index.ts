import { isMock, type Env } from '../../env';
import { mockPod } from './mock';
import { printful } from './printful';
import { printify } from './printify';
import { REGIONAL_COUNTRIES, regionalPartner } from './regional-partner';
import type { PodProvider } from './types';

/** Chooses the print partner, routing to a local one when it serves the destination country. */
export function getPod(env: Env, countryCode?: string): PodProvider {
  if (isMock(env)) return mockPod;
  if (countryCode && REGIONAL_COUNTRIES.includes(countryCode)) return regionalPartner;
  return env.POD_PROVIDER === 'printify' ? printify(env) : printful(env);
}
/**
 * For choosing garments and making mockups. Adding a Printful key switches this to the real catalogue,
 * while orders and payments stay in the sandbox until MOCK_MODE is "false".
 */
export function getCatalogPod(env: Env): PodProvider {
  return isMock(env) && env.PRINTFUL_API_KEY ? printful(env) : getPod(env);
}
export type { PodProvider, PodOrderState } from './types';
