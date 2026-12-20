/// <reference lib="webworker" />
import { openDB } from 'idb';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst, StaleWhileRevalidate } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: { url: string; revision: string | null }[] };

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

const ok = new CacheableResponsePlugin({ statuses: [200] });

// Only public pages and files are cached here. Account, checkout, order, admin and wardrobe photo
// requests have no route, so they always go straight to the network.
registerRoute(
  ({ url, sameOrigin }) => sameOrigin && /^\/api\/store\/products(\/[a-z0-9-]+)?$/.test(url.pathname),
  new StaleWhileRevalidate({ cacheName: 'liyo-public-catalog', plugins: [ok, new ExpirationPlugin({ maxEntries: 60 })] }),
);
registerRoute(
  ({ url, sameOrigin, request }) => sameOrigin && request.method === 'GET' && (url.pathname.startsWith('/media/store/') || url.pathname.startsWith('/samples/')),
  new StaleWhileRevalidate({ cacheName: 'liyo-public-images', plugins: [ok, new ExpirationPlugin({ maxEntries: 160, maxAgeSeconds: 30 * 86400, purgeOnQuotaError: true })] }),
);
registerRoute(
  ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/assets/'),
  new CacheFirst({ cacheName: 'liyo-public-assets', plugins: [ok, new ExpirationPlugin({ maxEntries: 80, purgeOnQuotaError: true })] }),
);

const shell = createHandlerBoundToURL('/index.html');
const pages = new NetworkFirst({ cacheName: 'liyo-public-pages', networkTimeoutSeconds: 3, plugins: [ok, new ExpirationPlugin({ maxEntries: 40, maxAgeSeconds: 7 * 86400 })] });
// Public pages carry product data from the server, so a fresh copy is preferred. The rest open instantly from the shell.
registerRoute(
  new NavigationRoute(
    async (options) => {
      const isPublic = /^\/(shop|guides|legal)(\/|$)/.test(new URL(options.request.url).pathname);
      if (!isPublic) return shell(options);
      try {
        return (await pages.handle(options)) ?? (await shell(options));
      } catch {
        return shell(options);
      }
    },
    { denylist: [/^\/api\//, /^\/media\//, /^\/feeds\//, /^\/\.well-known\//, /\.(xml|txt|md|json|webmanifest)$/] },
  ),
);

/** Photos shared from the phone's gallery land here and open the wardrobe. */
registerRoute(
  '/share-target',
  async ({ request }) => {
    try {
      const photos = (await request.formData()).getAll('photos').filter((f): f is File => f instanceof File && f.type.startsWith('image/'));
      const db = await openDB('liyo');
      if (db.objectStoreNames.contains('shared')) for (const f of photos.slice(0, 10)) await db.add('shared', f);
      db.close();
    } catch (e) {
      console.error('share failed', e);
    }
    return Response.redirect('/wardrobe?shared=1', 303);
  },
  'POST',
);

self.addEventListener('sync', ((event: ExtendableEvent & { tag: string }) => {
  if (event.tag !== 'liyo-sync') return;
  event.waitUntil(
    // The open app holds the sign-in, so it does the sending. If it is closed, changes go when it next opens.
    self.clients.matchAll({ type: 'window' }).then((all) => all.forEach((c) => c.postMessage('liyo-sync'))),
  );
}) as EventListener);

self.addEventListener('message', (e) => {
  if (e.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
