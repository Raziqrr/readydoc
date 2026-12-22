import { expect, test } from '@playwright/test';
import { GUIDES } from '../../src/lib/guides';
import { TOOL_LANDINGS } from '../../src/lib/toolPages';

/** Google's "good" limit for Cumulative Layout Shift. */
const MAX_LAYOUT_SHIFT = 0.1;
/** Long enough for the page to paint with fallback fonts and unstyled content, if it is going to. */
const ASSET_DELAY_MS = 400;

const ROUTES = [
  '/',
  '/check-pdf-redaction/',
  `/guides/${GUIDES[0].slug}/`,
  ...TOOL_LANDINGS.map((tool) => `/${tool.slug}/`),
];
const VIEWPORTS = [
  { name: 'desktop', width: 1350, height: 940 },
  { name: 'mobile', width: 390, height: 844 },
];

test.describe.configure({ mode: 'parallel' });

for (const { name, width, height } of VIEWPORTS) {
  for (const route of ROUTES) {
    test(`keeps ${route} still while it loads (${name})`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({
        baseURL,
        viewport: { width, height },
        serviceWorkers: 'block',
      });
      const page = await context.newPage();

      // Late styles and fonts make both known causes of jumping happen on every run.
      await page.route(/\.(css|woff2?)$/, async (request) => {
        await new Promise((resolve) => setTimeout(resolve, ASSET_DELAY_MS));
        await request.continue();
      });
      await page.addInitScript(() => {
        const state = window as Window & { __layoutShift?: number };
        state.__layoutShift = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            state.__layoutShift! += (entry as PerformanceEntry & { value: number }).value;
          }
        }).observe({ type: 'layout-shift', buffered: true });

        // Third-party scripts, such as ads, can force layout as soon as the page has content.
        const forceLayout = () => {
          if (document.querySelector('header')) document.elementFromPoint(50, 50);
          else setTimeout(forceLayout, 5);
        };
        forceLayout();
      });

      const response = await page.goto(route, { waitUntil: 'load' });
      expect(response?.ok()).toBe(true);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(500);

      const shift = await page.evaluate(
        () => (window as Window & { __layoutShift?: number }).__layoutShift
      );
      await context.close();
      expect(shift).toBeLessThan(MAX_LAYOUT_SHIFT);
    });
  }
}
