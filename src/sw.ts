/// <reference lib="webworker" />
import { clientsClaim } from '@vite-pwa/workbox-swkit/core';
import { ExpirationPlugin } from '@vite-pwa/workbox-swkit/expiration';
import {
  cleanupOutdatedCaches,
  precacheAndRoute,
  PrecacheFallbackPlugin,
} from '@vite-pwa/workbox-swkit/precaching';
import { registerRoute } from '@vite-pwa/workbox-swkit/routing';
import { NetworkFirst } from '@vite-pwa/workbox-swkit/strategies';
import { commitSavedPages, prepareSavedPages } from './lib/offline/savedPages';

declare const self: ServiceWorkerGlobalScope & {
  /** Replaced at build time with the files listed in `astro.config.mjs`. */
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

const PAGES_CACHE = 'readydoc-pages';
const MAX_PAGES = 50;
const SECONDS_PER_DAY = 24 * 60 * 60;

self.skipWaiting();
clientsClaim();

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const openTabs = await self.clients
        .matchAll({ type: 'window', includeUncontrolled: true })
        .catch(() => []);
      await prepareSavedPages({
        caches,
        cacheName: PAGES_CACHE,
        fetchPage: (url, init) => fetch(url, init),
        openPages: openTabs.map((tab) => tab.url),
        maxPages: MAX_PAGES,
      });
    })()
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(commitSavedPages({ caches, cacheName: PAGES_CACHE }));
});

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

registerRoute(
  ({ request, sameOrigin }) => sameOrigin && request.mode === 'navigate',
  new NetworkFirst({
    cacheName: PAGES_CACHE,
    networkTimeoutSeconds: 4,
    plugins: [
      new ExpirationPlugin({ maxEntries: MAX_PAGES, maxAgeSeconds: 7 * SECONDS_PER_DAY }),
      new PrecacheFallbackPlugin({ fallbackURL: '/offline/' }),
    ],
  })
);
