/**
 * Keeps saved pages in step with the scripts they load.
 *
 * Each release replaces the script files, so a page saved before it asks for files that are gone.
 * `prepareSavedPages` downloads fresh copies while the new service worker installs, leaving the
 * old worker's pages alone. `commitSavedPages` swaps them in when the new worker takes over.
 */

const CONCURRENT_DOWNLOADS = 5;
const DOWNLOAD_TIMEOUT_MS = 15_000;
/** Lists the pages this update covers. Never requested, so it cannot clash with a real page. */
const PAGE_LIST_KEY = '/__saved-pages-list';

export interface SavedPagesOptions {
  caches: CacheStorage;
  /** Cache the pages are served from. */
  cacheName: string;
}

export interface PrepareOptions extends SavedPagesOptions {
  fetchPage: (url: string, init: RequestInit) => Promise<Response>;
  /** Pages open right now. On a first visit they loaded too early to be saved. */
  openPages: string[];
  /** The most pages to download. Older pages beyond this are dropped. */
  maxPages: number;
}

const stagingName = (cacheName: string) => `${cacheName}-next`;

function withoutHash(url: string): string {
  const parsed = new URL(url);
  parsed.hash = '';
  return parsed.href;
}

/** Never rejects: failing to refresh pages must not block the update itself. */
export async function prepareSavedPages(options: PrepareOptions): Promise<void> {
  const { caches, cacheName, fetchPage, openPages, maxPages } = options;
  try {
    await caches.delete(stagingName(cacheName));
    const pages = await caches.open(cacheName);
    const staging = await caches.open(stagingName(cacheName));
    const savedUrls = (await pages.keys()).map((request) => request.url);
    const openUrls = openPages.map(withoutHash);
    // Open pages go last, where the limit below favours them.
    const urls = [...new Set([...savedUrls.filter((url) => !openUrls.includes(url)), ...openUrls])];

    // Written first, so a page missing from staging is known to have failed.
    await staging.put(PAGE_LIST_KEY, new Response(JSON.stringify(urls)));

    const queue = urls.slice(-maxPages);
    const downloadNext = async (): Promise<void> => {
      for (let url = queue.pop(); url !== undefined; url = queue.pop()) {
        await stagePage(staging, url, fetchPage);
      }
    };
    await Promise.all(Array.from({ length: CONCURRENT_DOWNLOADS }, downloadNext));
  } catch {
    // Storage is full or unavailable. Without a page list, commit drops every saved page.
  }
}

async function stagePage(
  staging: Cache,
  url: string,
  fetchPage: PrepareOptions['fetchPage']
): Promise<void> {
  try {
    const response = await fetchPage(url, {
      cache: 'no-cache',
      signal: AbortSignal.timeout?.(DOWNLOAD_TIMEOUT_MS),
    });
    if (response.ok && !response.redirected) await staging.put(url, response);
  } catch {
    // Left out of staging, so commit drops the old copy.
  }
}

/** Never rejects: a rejected activation would not be retried. */
export async function commitSavedPages({ caches, cacheName }: SavedPagesOptions): Promise<void> {
  try {
    const staging = await caches.open(stagingName(cacheName));
    const list = await staging.match(PAGE_LIST_KEY);
    if (list) {
      const pages = await caches.open(cacheName);
      const urls: string[] = await list.json();
      // Pages opened during the install are not listed. They are already new, so they stay.
      await Promise.all(urls.map((url) => replacePage(pages, staging, url)));
    } else {
      await caches.delete(cacheName);
    }
    await caches.delete(stagingName(cacheName));
  } catch {
    // Storage is unavailable, so there is nothing to serve or clean up.
  }
}

/** Removes the old copy first, so a failed write leaves no page rather than a broken one. */
async function replacePage(pages: Cache, staging: Cache, url: string): Promise<void> {
  await pages.delete(url, { ignoreVary: true });
  const fresh = await staging.match(url, { ignoreVary: true });
  if (fresh) await pages.put(url, fresh).catch(() => undefined);
}
