import { HttpError, need, type Env } from '../../env';

export interface TryOnRequest {
  personImageUrl: string;
  garmentImageUrl: string;
  category: 'top' | 'bottom' | 'onepiece' | 'outerwear';
}
export interface TryOnProvider {
  start(req: TryOnRequest): Promise<{ jobId: string }>;
  status(jobId: string): Promise<{ state: 'pending' | 'done' | 'failed'; imageUrl?: string }>;
}

/**
 * Virtual try-on is off by default and no route or screen uses it yet. To connect one, set VTON_ENABLED
 * to "true" and point VTON_ENDPOINT at a service that accepts POST {person, garment, category} and GET /{jobId}.
 * It handles photos of people, so add consent wording and a per-person daily limit first.
 */
export function getTryOn(env: Env): TryOnProvider {
  if (env.VTON_ENABLED !== 'true') throw new HttpError(404, 'feature_disabled', 'Virtual try-on is not available.');
  const s = need(env, 'VTON_ENDPOINT', 'VTON_API_KEY');
  const headers = { Authorization: `Bearer ${s.VTON_API_KEY}`, 'Content-Type': 'application/json' };
  const call = async <T>(path: string, init: RequestInit): Promise<T> => {
    const res = await fetch(s.VTON_ENDPOINT + path, { ...init, headers });
    if (!res.ok) throw new HttpError(502, 'vton_error', 'Virtual try-on failed.');
    return res.json<T>();
  };
  return {
    start: (r) => call('', { method: 'POST', body: JSON.stringify({ person: r.personImageUrl, garment: r.garmentImageUrl, category: r.category }) }),
    status: (id) => call(`/${encodeURIComponent(id)}`, { method: 'GET' }),
  };
}
