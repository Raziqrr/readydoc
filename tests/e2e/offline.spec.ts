import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { startUpdatableSite, type UpdatableSite } from '../helpers/updatableSite';

const SAVED_PAGE = '/watermark-id-online/';
const UNSAVED_PAGE = '/crop-pdf/';
/** Longer than the 4 seconds the service worker waits before it serves a saved page. */
const SLOW_PAGE_MS = 7_000;

let site: UpdatableSite;

test.describe.configure({ mode: 'parallel' });
test.beforeEach(async () => {
  site = await startUpdatableSite(resolve('dist'));
});
test.afterEach(async () => {
  await site.close();
});

const open = (page: Page, path: string) => page.goto(`${site.origin}${path}`);

/** Resolves once the service worker controls the page and has saved its files. */
async function waitForServiceWorker(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((done) =>
        navigator.serviceWorker.addEventListener('controllerchange', done, { once: true })
      );
    }
  });
}

async function openSavedPageThenUpdate(page: Page): Promise<void> {
  await open(page, '/');
  await waitForServiceWorker(page);
  await open(page, SAVED_PAGE);

  site.publishNextRelease();
  await page.evaluate(async () => {
    const updated = new Promise((done) =>
      navigator.serviceWorker.addEventListener('controllerchange', done, { once: true })
    );
    await (await navigator.serviceWorker.getRegistration())?.update();
    await updated;
  });

  // Browsers may still hold the old scripts for a while, which hides the problem.
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Network.clearBrowserCache');
}

async function expectToolToWork(page: Page): Promise<void> {
  await page.getByRole('button', { name: /try sample/i }).first().click();
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 15_000 });
}

test('a saved page works offline after an update', async ({ page }) => {
  await openSavedPageThenUpdate(page);
  site.setOffline(true);
  await open(page, SAVED_PAGE);
  await expectToolToWork(page);
});

test('a saved page works on a slow connection after an update', async ({ page }) => {
  await openSavedPageThenUpdate(page);
  site.setPageDelay(SLOW_PAGE_MS);
  await open(page, SAVED_PAGE);
  await expectToolToWork(page);
});

test('a page works after an update once it is opened online', async ({ page }) => {
  await openSavedPageThenUpdate(page);
  await open(page, SAVED_PAGE);
  await expectToolToWork(page);
  site.setOffline(true);
  await open(page, SAVED_PAGE);
  await expectToolToWork(page);
});

test('an unsaved page shows the offline page', async ({ page }) => {
  await open(page, '/');
  await waitForServiceWorker(page);
  site.setOffline(true);
  await open(page, UNSAVED_PAGE);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('No internet connection');
  expect(new URL(page.url()).pathname).toBe(UNSAVED_PAGE);
});

test('the first page a visitor opens works offline', async ({ page }) => {
  await open(page, SAVED_PAGE);
  await waitForServiceWorker(page);
  site.setOffline(true);
  await open(page, SAVED_PAGE);
  await expectToolToWork(page);
});
