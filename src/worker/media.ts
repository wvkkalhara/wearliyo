import type { Env } from './env';

/**
 * Photos, artwork and mockups live in R2. Until R2 is switched on for the Cloudflare account this keeps them
 * in KV behind the same interface, and once the bucket is bound it still finds anything saved before.
 */
const PREFIX = 'media:';
interface Meta {
  contentType?: string;
  size: number;
  etag: string;
}

async function bytesOf(value: unknown): Promise<ArrayBuffer> {
  return new Response(value as BodyInit).arrayBuffer();
}

function fromKv(kv: KVNamespace) {
  const shape = (key: string, meta: Meta | null) => ({ key, size: meta?.size ?? 0, httpEtag: `"${meta?.etag ?? key}"`, httpMetadata: { contentType: meta?.contentType } });
  return {
    async get(key: string) {
      const { value, metadata } = await kv.getWithMetadata<Meta>(PREFIX + key, 'arrayBuffer');
      if (!value) return null;
      return { ...shape(key, metadata), size: value.byteLength, body: new Response(value).body!, arrayBuffer: async () => value };
    },
    async head(key: string) {
      const { value, metadata } = await kv.getWithMetadata<Meta>(PREFIX + key, 'stream');
      await value?.cancel();
      return value ? shape(key, metadata) : null;
    },
    async put(key: string, value: unknown, options?: R2PutOptions) {
      const data = await bytesOf(value);
      const contentType = (options?.httpMetadata as R2HTTPMetadata | undefined)?.contentType;
      const meta: Meta = { contentType, size: data.byteLength, etag: crypto.randomUUID().slice(0, 13) };
      await kv.put(PREFIX + key, data, { metadata: meta });
      return shape(key, meta);
    },
    async delete(keys: string | string[]) {
      await Promise.all([keys].flat().map((k) => kv.delete(PREFIX + k)));
    },
    async list({ prefix = '', cursor }: { prefix?: string; cursor?: string } = {}) {
      const page = await kv.list<Meta>({ prefix: PREFIX + prefix, cursor });
      const objects = page.keys.map((k) => shape(k.name.slice(PREFIX.length), k.metadata ?? null));
      return page.list_complete ? { objects, truncated: false as const } : { objects, truncated: true as const, cursor: page.cursor };
    },
  };
}

export function withMedia(env: Env): Env {
  const kv = fromKv(env.APP_KV);
  const r2 = env.MEDIA_BUCKET as R2Bucket | undefined;
  const bucket = !r2
    ? kv
    : {
        get: async (k: string) => (await r2.get(k)) ?? kv.get(k),
        head: async (k: string) => (await r2.head(k)) ?? kv.head(k),
        put: (k: string, v: Parameters<R2Bucket['put']>[1], o?: R2PutOptions) => r2.put(k, v, o),
        delete: async (k: string | string[]) => void (await Promise.all([r2.delete(k), kv.delete(k)])),
        list: async (o: R2ListOptions) => {
          const page = await r2.list(o);
          if (o.cursor) return page;
          const old = await kv.list({ prefix: o.prefix });
          return { ...page, objects: [...page.objects, ...old.objects] };
        },
      };
  return { ...env, MEDIA_BUCKET: bucket as unknown as R2Bucket };
}
