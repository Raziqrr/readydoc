import { mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { resolveChromeExecutablePath, startStaticDistServer } from './lib/staticDistServer.mjs';

const DIST_DIR = resolve(process.cwd(), 'dist');
const outArgIdx = process.argv.indexOf('--out-dir');
const OUT_DIR =
  outArgIdx >= 0 && process.argv[outArgIdx + 1]
    ? resolve(process.argv[outArgIdx + 1])
    : process.env.RD_MOBILE_VERIFY_OUT
      ? resolve(process.env.RD_MOBILE_VERIFY_OUT)
      : null;

if (OUT_DIR) {
  mkdirSync(OUT_DIR, { recursive: true });
}

const failures = [];
const summary = [];

function check(condition, message, detail = '') {
  if (!condition) {
    failures.push(`${message}${detail ? ` — ${detail}` : ''}`);
    console.error(`FAIL: ${message}${detail ? ` (${detail})` : ''}`);
  } else {
    summary.push(`PASS: ${message}${detail ? ` (${detail})` : ''}`);
    console.log(`PASS: ${message}${detail ? ` (${detail})` : ''}`);
  }
}

async function saveShot(page, filename) {
  if (!OUT_DIR) return;
  await page.screenshot({ path: join(OUT_DIR, filename), fullPage: false });
}

async function waitForStudioReady(page) {
  await page.waitForSelector('canvas', { timeout: 15000 });
  await page.waitForFunction(
    () => {
      const c = document.querySelector('canvas');
      return Boolean(c && c.width > 300 && c.height > 0);
    },
    { timeout: 15000 }
  );
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  );
}

async function auditOverflow(page, label) {
  const m = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
  check(m.scrollW <= m.innerW + 1, `${label}: no horizontal overflow`, `scrollW=${m.scrollW}, innerW=${m.innerW}`);
}

async function auditTouchTargets(page, label) {
  const tiny = await page.evaluate(() => {
    const out = [];
    const els = document.querySelectorAll('header a, header button, main button, main a, main input, main select, nav button, nav a');
    for (const el of els) {
      if (!(el instanceof HTMLElement)) continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0' || style.pointerEvents === 'none') {
        continue;
      }
      if (el.classList.contains('sr-only')) continue;
      if (el instanceof HTMLInputElement && (el.type === 'hidden' || el.type === 'checkbox' || el.type === 'radio' || el.type === 'file')) {
        continue;
      }
      if (el.closest('dialog:not([open])')) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.width < 23.5 || r.height < 23.5) {
        out.push({
          tag: el.tagName.toLowerCase(),
          text: (el.getAttribute('aria-label') || el.textContent || el.id || '').trim().slice(0, 40),
          w: Math.round(r.width),
          h: Math.round(r.height),
        });
      }
    }
    return out;
  });
  check(
    tiny.length === 0,
    `${label}: 0 controls < 24x24px (WCAG 2.5.8)`,
    tiny.length ? JSON.stringify(tiny.slice(0, 10)) : '0 tiny'
  );
}

async function run() {
  const server = await startStaticDistServer(DIST_DIR);
  const executablePath = resolveChromeExecutablePath();
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });

  const pageErrors = [];
  const consoleErrors = [];

  try {
    // 0. Service Worker precache manifest guard (deduped manifest.webmanifest, no heic-to)
    const swText = readFileSync(join(DIST_DIR, 'sw.js'), 'utf8');
    const swUrls = [...swText.matchAll(/url:`([^`]+)`/g)].map((m) => m[1]);
    const manifestCount = swUrls.filter((u) => u.includes('manifest.webmanifest')).length;
    const heicCount = swUrls.filter((u) => u.includes('heic-to')).length;
    check(manifestCount === 1, 'SW precaches manifest.webmanifest exactly once', `count=${manifestCount}`);
    check(heicCount === 0, 'SW excludes heic-to WASM bundle from precache', `count=${heicCount}`);

    const context = await browser.newContext({
      viewport: { width: 320, height: 740 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!/Failed to load resource.*favicon|sw\.js/i.test(text)) {
          consoleErrors.push(text);
        }
      }
    });

    // 1. Mobile Header & Hamburger Drawer @ 320x740
    await page.goto(`${server.baseUrl}/`, { waitUntil: 'networkidle' });
    const header320 = await page.locator('header').boundingBox();
    check(Boolean(header320 && header320.height <= 58), '320px header <= 58px single row', `h=${Math.round(header320?.height ?? 0)}`);
    await auditOverflow(page, '320px home');

    const specimenBadge = await page.evaluate(() => {
      const spans = Array.from(document.querySelectorAll('span'));
      const vis = spans.find((s) => s.textContent?.trim() === 'SPECIMEN ID' && s.offsetParent !== null);
      return Boolean(vis);
    });
    check(specimenBadge, '320px home shows compact "SPECIMEN ID" label');

    const toggle = page.locator('#rd-nav-toggle');
    await toggle.click();
    await page.waitForTimeout(260);
    const drawerOpen = await page.locator('#rd-nav-drawer').getAttribute('data-open');
    check(drawerOpen === 'true', '320px hamburger drawer opens with data-open="true"');
    const compressLinkVisible = await page.locator('#rd-nav-drawer a', { hasText: 'Compress PDF (< 1 MB)' }).isVisible();
    check(compressLinkVisible, '320px hamburger drawer contains Compress PDF (< 1 MB)');
    await saveShot(page, '01-320-drawer-open.png');

    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const expandedAfterEsc = await toggle.getAttribute('aria-expanded');
    check(expandedAfterEsc === 'false', '320px hamburger drawer closes on Escape');

    await toggle.click();
    await page.waitForTimeout(150);
    await page.setViewportSize({ width: 700, height: 740 });
    await page.waitForTimeout(150);
    const openAfterResize = await page.locator('#rd-nav-drawer').evaluate((el) => el.hasAttribute('open'));
    check(!openAfterResize, 'Hamburger drawer auto-closes when resized >= 640px');

    // 2. Hero Redact Specimen alignment @ 320x740
    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto(`${server.baseUrl}/black-out-pdf-permanently/`, { waitUntil: 'networkidle' });
    await auditOverflow(page, '320px redact landing');
    const statementWrap = await page.evaluate(() => {
      const targetValues = ['4829-7710-9012', '0210-000-21', '$14,820.50'];
      const wrapped = [];
      for (const el of document.querySelectorAll('span')) {
        const t = el.textContent?.trim();
        if (t && targetValues.includes(t)) {
          const rect = el.getBoundingClientRect();
          if (rect.height > 26) wrapped.push({ text: t, h: Math.round(rect.height) });
        }
      }
      return wrapped;
    });
    check(statementWrap.length === 0, '320px redact specimen values stay single-line', JSON.stringify(statementWrap));
    const specimenLayerMatch = await page.evaluate(() => {
      const btn = document.querySelector('[data-rd-sample-trigger="specimen"]');
      const stage = btn?.closest('.flex-col.justify-between')?.querySelector('.aspect-\\[16\\/10\\], .h-\\[252px\\]');
      if (!stage || stage.children.length < 2) return { ok: false, reason: 'stage not found' };
      const a = stage.children[0].getBoundingClientRect();
      const b = stage.children[1].getBoundingClientRect();
      return { ok: Math.abs(a.height - b.height) <= 1 && Math.abs(a.width - b.width) <= 1, aH: Math.round(a.height), bH: Math.round(b.height) };
    });
    check(specimenLayerMatch.ok, '320px redact specimen Original/After heights match exactly', JSON.stringify(specimenLayerMatch));
    await page.locator('[data-rd-sample-trigger="specimen"]').scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    await saveShot(page, '02-320-specimen-redact.png');

    // 2b. 320px Breadcrumb & Guide Copy WCAG 2.5.8 target check across all 6 secondary pages
    const secondaryRoutes = [
      '/about/',
      '/privacy/',
      '/terms/',
      '/check-pdf-redaction/',
      '/guides/',
      '/guides/watermark-id-safely/',
    ];
    for (const route of secondaryRoutes) {
      await page.goto(`${server.baseUrl}${route}`, { waitUntil: 'networkidle' });
      await auditOverflow(page, `320px ${route}`);
      const tinyTargets = await page.evaluate(() => {
        const bad = [];
        for (const el of document.querySelectorAll('nav[aria-label="Breadcrumb"] a, [data-copy-template]')) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && r.height < 23.5) {
            bad.push({ text: (el.textContent || '').trim(), w: Math.round(r.width), h: Math.round(r.height) });
          }
        }
        return bad;
      });
      check(tinyTargets.length === 0, `320px ${route} breadcrumbs & Copy >= 24px tall`, JSON.stringify(tinyTargets));
    }

    // 3. Studio Mobile UX @ 360x740
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`${server.baseUrl}/black-out-pdf-permanently/`, { waitUntil: 'networkidle' });
    await page.locator('[data-rd-sample-trigger="dropzone"]').click();
    await waitForStudioReady(page);
    await auditOverflow(page, '360px studio hide');

    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    const chromeMetrics = await page.evaluate(() => {
      const header = document.querySelector('header')?.getBoundingClientRect();
      const canvas = document.querySelector('canvas')?.getBoundingClientRect();
      const topBar = Array.from(document.querySelectorAll('main div')).find(
        (d) => d.classList.contains('pop-card') && d.getBoundingClientRect().height >= 40 && d.getBoundingClientRect().height <= 64 && d.querySelector('button')?.textContent?.includes('Back')
      )?.getBoundingClientRect();
      return {
        headerH: header?.height ?? 0,
        topBarH: topBar?.height ?? 0,
        headerPlusTop: (header?.height ?? 0) + (topBar?.height ?? 0),
        canvasTop: canvas?.top ?? 0,
      };
    });
    check(
      chromeMetrics.headerPlusTop <= 112,
      '360px header + mobile Studio top bar <= 112px',
      `sum=${Math.round(chromeMetrics.headerPlusTop)}px (header=${Math.round(chromeMetrics.headerH)}, bar=${Math.round(chromeMetrics.topBarH)})`
    );
    check(
      chromeMetrics.canvasTop <= 176,
      '360px total chrome above canvas <= 176px',
      `canvasTop=${Math.round(chromeMetrics.canvasTop)}px`
    );

    const dock = page.locator('nav[aria-label="Studio tools"]');
    check(await dock.isVisible(), '360px MobileBottomDock visible');
    const dockBtns = await dock.locator('button').evaluateAll((els) =>
      els.map((el) => ({
        text: (el.getAttribute('aria-label') || el.textContent || '').trim(),
        h: Math.round(el.getBoundingClientRect().height),
        w: Math.round(el.getBoundingClientRect().width),
      }))
    );
    const smallDock = dockBtns.filter((b) => b.h < 44 || b.w < 44);
    check(smallDock.length === 0, '360px MobileBottomDock targets >= 44x44px', JSON.stringify(dockBtns));

    const mobileTopBarDownload = await page.evaluate(() => {
      const topBar = Array.from(document.querySelectorAll('main div')).find(
        (d) => d.classList.contains('pop-card') && d.offsetParent !== null && d.querySelector('button')?.textContent?.includes('Back')
      );
      if (!topBar) return false;
      return Array.from(topBar.querySelectorAll('button')).some((b) => /download/i.test(b.textContent || ''));
    });
    check(!mobileTopBarDownload, '360px mobile Studio top bar has NO Download button');

    const pageStripCountClosed = await page.locator('section[aria-label="Pages"]').count();
    check(pageStripCountClosed === 0, '360px PageStrip unmounted while MobilePagesSheet closed', `count=${pageStripCountClosed}`);

    // Open Pages sheet & verify single mount + Escape focus return
    const pagesBtn = page.getByRole('button', { name: /Pages/i }).first();
    await pagesBtn.click();
    await page.locator('section[aria-label="Pages"]').waitFor({ state: 'visible', timeout: 5000 });
    const pageStripCountOpen = await page.locator('section[aria-label="Pages"]').count();
    check(pageStripCountOpen === 1, '360px PageStrip mounts exactly once inside MobilePagesSheet', `count=${pageStripCountOpen}`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    const pagesBtnFocused = await pagesBtn.evaluate((el) => el === document.activeElement);
    check(pagesBtnFocused, '360px MobilePagesSheet returns focus to Pages trigger on Escape');

    await saveShot(page, '03-360-studio-hide-dock.png');
    await auditTouchTargets(page, '360px studio hide');

    // Draw 1 box & zoom to 150% -> docked SelectionQuickBar stays on screen
    const canvasBox = await page.locator('canvas').boundingBox();
    if (canvasBox) {
      await page.mouse.move(canvasBox.x + canvasBox.width * 0.2, canvasBox.y + canvasBox.height * 0.3);
      await page.mouse.down();
      await page.mouse.move(canvasBox.x + canvasBox.width * 0.65, canvasBox.y + canvasBox.height * 0.55, { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(200);
    }
    const zoomIn = page.getByRole('button', { name: 'Zoom in preview' });
    await zoomIn.click();
    await zoomIn.click();
    await page.waitForTimeout(200);
    const quickBarBounds360 = await page.evaluate(() => {
      const bar = document.querySelector('[role="toolbar"][aria-label="Selected cover box actions"]');
      if (!bar) return null;
      const r = bar.getBoundingClientRect();
      return { left: Math.round(r.left), right: Math.round(r.right), innerW: window.innerWidth, top: Math.round(r.top), h: Math.round(r.height) };
    });
    check(
      Boolean(quickBarBounds360 && quickBarBounds360.left >= -1 && quickBarBounds360.right <= quickBarBounds360.innerW + 1),
      '360px zoom=150% SelectionQuickBar stays cleanly inside viewport',
      JSON.stringify(quickBarBounds360)
    );
    await saveShot(page, '04-360-zoom150-quickbar.png');

    // 768px tablet zoom=150% docked SelectionQuickBar check
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(200);
    const quickBarBounds768 = await page.evaluate(() => {
      const bar = document.querySelector('[role="toolbar"][aria-label="Selected cover box actions"]');
      if (!bar) return null;
      const r = bar.getBoundingClientRect();
      return { left: Math.round(r.left), right: Math.round(r.right), innerW: window.innerWidth };
    });
    check(
      Boolean(quickBarBounds768 && quickBarBounds768.left >= -1 && quickBarBounds768.right <= quickBarBounds768.innerW + 1),
      '768px tablet zoom=150% SelectionQuickBar stays inside viewport',
      JSON.stringify(quickBarBounds768)
    );

    // 320px keyword search + Watermark tiles + touch targets
    await page.setViewportSize({ width: 320, height: 740 });
    await page.getByRole('button', { name: 'Reset zoom to 100%' }).click().catch(() => {});
    await page.waitForTimeout(150);
    const kwInput = page.locator('input[placeholder*="Find & redact"]');
    await kwInput.scrollIntoViewIfNeeded();
    const kwBox = await kwInput.boundingBox();
    check(Boolean(kwBox && kwBox.width >= 200), '320px keyword search input full-width >= 200px', `w=${Math.round(kwBox?.width ?? 0)}`);
    await saveShot(page, '05-320-keyword-search.png');

    await dock.getByRole('button', { name: 'Watermark' }).click();
    await page.waitForTimeout(250);
    await auditOverflow(page, '320px studio watermark');
    await auditTouchTargets(page, '320px studio watermark');
    await page.getByText('Add watermark layer').scrollIntoViewIfNeeded();
    await saveShot(page, '06-320-watermark-tiles.png');

    // Export tab: compact bottom Download hides cleanly so no duplicate Download button
    await dock.getByRole('button', { name: 'Export' }).click();
    await page.waitForTimeout(250);
    await auditOverflow(page, '320px studio export');
    await auditTouchTargets(page, '320px studio export');
    const compactDockDownload = await dock.locator('button[aria-label^="Download"]').count();
    check(compactDockDownload === 0, '320px Export tab hides compact bottom Download icon (no duplicate)');

    // Virtual keyboard simulation (360x400 + focus #wm-text)
    await dock.getByRole('button', { name: 'Watermark' }).click();
    await page.waitForTimeout(150);
    // A redaction page starts without a watermark, so the text field only exists once a style is picked.
    await page.getByRole('button', { name: /^Tiled grid/i }).filter({ visible: true }).first().click();
    await page.setViewportSize({ width: 360, height: 400 });
    await page.locator('#wm-text').focus();
    await page.waitForTimeout(200);
    const dockHiddenTyping = !(await dock.isVisible());
    check(dockHiddenTyping, '360x400 keyboard sim hides MobileBottomDock while typing');

    await context.close();

    // 4. Desktop 1280x800 smoke & shortcuts check
    const desktopCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const dPage = await desktopCtx.newPage();
    dPage.on('pageerror', (err) => pageErrors.push(`desktop: ${err.message}`));
    await dPage.goto(`${server.baseUrl}/black-out-pdf-permanently/`, { waitUntil: 'networkidle' });
    await dPage.locator('[data-rd-sample-trigger="dropzone"]').click();
    await waitForStudioReady(dPage);
    check(await dPage.locator('section[aria-label="Pages"]').isVisible(), '1280px desktop shows inline PageStrip');
    check(!(await dPage.locator('#rd-nav-toggle').isVisible()), '1280px desktop hides hamburger toggle');
    check(!(await dPage.locator('nav[aria-label="Studio tools"]').isVisible()), '1280px desktop hides MobileBottomDock');
    await dPage.locator('canvas').click({ position: { x: 10, y: 10 } });
    await dPage.keyboard.press('?');
    await dPage.waitForTimeout(180);
    check(await dPage.locator('#rd-shortcuts-title').isVisible(), '1280px desktop `?` opens shortcuts dialog');
    await dPage.keyboard.press('Escape');
    await dPage.waitForTimeout(150);
    check(!(await dPage.locator('#rd-shortcuts-title').isVisible()), '1280px desktop Escape closes shortcuts dialog');
    await saveShot(dPage, '07-1280-desktop-studio.png');
    await desktopCtx.close();

    check(pageErrors.length === 0, 'Zero runtime pageerror exceptions', JSON.stringify(pageErrors));
    check(consoleErrors.length === 0, 'Zero runtime console errors', JSON.stringify(consoleErrors));
  } finally {
    await browser.close();
    await server.close();
  }

  console.log(`\nSummary: ${summary.length} passed, ${failures.length} failed.`);
  if (failures.length > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
