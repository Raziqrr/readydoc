import { beforeEach, describe, expect, it, vi } from 'vitest';
import { commitSavedPages, prepareSavedPages } from '../src/lib/offline/savedPages';

const PAGES = 'pages';
const ORIGIN = 'https://readydoc.test';
const urlOf = (path: string) => new URL(path, ORIGIN).href;

/** The parts of the browser's CacheStorage that saved pages use, held in memory. */
class MemoryCaches {
  readonly stores = new Map<string, Map<string, Response>>();
  /** Makes writes fail, as they do when storage is full. */
  rejectWrite: (cacheName: string, url: string) => boolean = () => false;

  async open(name: string) {
    if (!this.stores.has(name)) this.stores.set(name, new Map());
    const store = this.stores.get(name)!;
    return {
      keys: async () => [...store.keys()].map((url) => ({ url })),
      match: async (url: string) => store.get(urlOf(url))?.clone(),
      delete: async (url: string) => store.delete(urlOf(url)),
      put: async (url: string, response: Response) => {
        if (this.rejectWrite(name, urlOf(url))) throw new Error('QuotaExceededError');
        store.set(urlOf(url), response);
      },
    };
  }

  async delete(name: string) {
    return this.stores.delete(name);
  }
}

let storage: MemoryCaches;
let caches: CacheStorage;

const save = async (path: string, body: string) =>
  (await caches.open(PAGES)).put(path, new Response(body));
const saved = async (path: string) => (await (await caches.open(PAGES)).match(path))?.text();
const prepare = (
  fetchPage: (url: string, init: RequestInit) => Promise<Response> = async () => new Response('new'),
  { maxPages = 50, openPages = [] as string[] } = {}
) => prepareSavedPages({ caches, cacheName: PAGES, fetchPage, openPages, maxPages });
const commit = () => commitSavedPages({ caches, cacheName: PAGES });

beforeEach(() => {
  storage = new MemoryCaches();
  caches = storage as unknown as CacheStorage;
});

describe('saved pages across an update', () => {
  it('serves the old copy until the new worker takes over', async () => {
    await save('/a/', 'old');
    await prepare();
    expect(await saved('/a/')).toBe('old');
    await commit();
    expect(await saved('/a/')).toBe('new');
  });

  it('cleans up after itself', async () => {
    await save('/a/', 'old');
    await prepare();
    await commit();
    expect([...storage.stores.keys()]).toEqual([PAGES]);
    expect([...storage.stores.get(PAGES)!.keys()]).toEqual([urlOf('/a/')]);
  });

  it.each([
    ['cannot be downloaded', async () => Promise.reject(new TypeError('Failed to fetch'))],
    ['returns an error', async () => new Response('gone', { status: 404 })],
    [
      'redirects',
      async () => Object.defineProperty(new Response('elsewhere'), 'redirected', { value: true }),
    ],
  ])('drops only the page that %s', async (_reason, failure) => {
    await save('/bad/', 'old');
    await save('/good/', 'old');
    await prepare((url) => (url === urlOf('/bad/') ? failure() : Promise.resolve(new Response('new'))));
    await commit();
    expect(await saved('/bad/')).toBeUndefined();
    expect(await saved('/good/')).toBe('new');
  });

  it('keeps a page opened while the update installs', async () => {
    await save('/a/', 'old');
    await prepare();
    await save('/opened/', 'opened during install');
    await commit();
    expect(await saved('/opened/')).toBe('opened during install');
  });

  it('drops a page that no longer fits in storage', async () => {
    await save('/a/', 'old');
    storage.rejectWrite = (_name, url) => url === urlOf('/a/');
    await prepare();
    await commit();
    expect(await saved('/a/')).toBeUndefined();
  });

  it('drops a page when the final write fails', async () => {
    await save('/a/', 'old');
    await prepare();
    storage.rejectWrite = () => true;
    await commit();
    expect(await saved('/a/')).toBeUndefined();
  });

  it('still updates when storage is full, without keeping broken pages', async () => {
    await save('/a/', 'old');
    storage.rejectWrite = () => true;
    await expect(prepare()).resolves.toBeUndefined();
    await expect(commit()).resolves.toBeUndefined();
    expect(await saved('/a/')).toBeUndefined();
  });

  it('ignores leftovers from an interrupted install', async () => {
    await save('/a/', 'old');
    await prepare(async () => new Response('interrupted'));
    await prepare(async () => Promise.reject(new TypeError('Failed to fetch')));
    await commit();
    expect(await saved('/a/')).toBeUndefined();
  });

  it('never rejects when storage is unavailable', async () => {
    vi.spyOn(storage, 'open').mockRejectedValue(new Error('SecurityError'));
    await expect(prepare()).resolves.toBeUndefined();
    await expect(commit()).resolves.toBeUndefined();
  });

  it('downloads a few pages at a time, up to the limit, newest first', async () => {
    for (let i = 0; i < 20; i++) await save(`/${i}/`, 'old');
    let active = 0;
    let peak = 0;
    const fetched: string[] = [];
    await prepare(async (url) => {
      fetched.push(url);
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active--;
      return new Response('new');
    }, { maxPages: 12 });
    await commit();
    expect(peak).toBe(5);
    expect(fetched).toHaveLength(12);
    expect(await saved('/19/')).toBe('new');
    expect(await saved('/0/')).toBeUndefined();
  });

  it('saves pages that are open on a first visit', async () => {
    await prepare(undefined, { openPages: [urlOf('/open/?ref=x#section')] });
    await commit();
    expect(await saved('/open/?ref=x')).toBe('new');
  });

  it('refreshes open pages before older saved ones', async () => {
    await save('/open/', 'old');
    await save('/a/', 'old');
    await prepare(undefined, { openPages: [urlOf('/open/')], maxPages: 1 });
    await commit();
    expect(await saved('/open/')).toBe('new');
    expect(await saved('/a/')).toBeUndefined();
  });

  it('asks the server for the current copy', async () => {
    await save('/a/', 'old');
    const fetchPage = vi.fn(async (_url: string, _init: RequestInit) => new Response('new'));
    await prepare(fetchPage);
    expect(fetchPage).toHaveBeenCalledWith(urlOf('/a/'), expect.objectContaining({ cache: 'no-cache' }));
  });
});
