/// <reference lib="webworker" />
import { clientsClaim } from '@vite-pwa/workbox-swkit/core';
import { ExpirationPlugin } from '@vite-pwa/workbox-swkit/expiration';
import { cleanupOutdatedCaches, precacheAndRoute } from '@vite-pwa/workbox-swkit/precaching';
import { registerRoute } from '@vite-pwa/workbox-swkit/routing';
import { NetworkFirst } from '@vite-pwa/workbox-swkit/strategies';

declare const self: ServiceWorkerGlobalScope & {
  /** Replaced at build time with the files listed in `astro.config.mjs`. */
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

const PAGES_CACHE = 'readydoc-pages';
const SECONDS_PER_DAY = 24 * 60 * 60;

self.skipWaiting();
clientsClaim();

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

registerRoute(
  ({ request, sameOrigin }) => sameOrigin && request.mode === 'navigate',
  new NetworkFirst({
    cacheName: PAGES_CACHE,
    networkTimeoutSeconds: 4,
    plugins: [new ExpirationPlugin({ maxEntries: 50, maxAgeSeconds: 7 * SECONDS_PER_DAY })],
  })
);
