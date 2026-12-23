import { execSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import http from 'node:http';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const ROOT_DIR = process.cwd();
const DIST_DIR = join(ROOT_DIR, 'dist');
const OUT_DIR = join(ROOT_DIR, 'screenshots');

const DESKTOP_VIEWPORT = { width: 1280, height: 800 };
const MOBILE_VIEWPORT = { width: 390, height: 844 };

const UI_PATH_PREFIXES = [
  'src/components/',
  'src/pages/',
  'src/layouts/',
  'src/styles/',
  'src/lib/guides.ts',
  'src/lib/toolPages.ts',
  'src/lib/presets.ts',
  'public/',
  'astro.config.',
  'scripts/capture-ui-screenshots.mjs',
];

const MOBILE_PAGE_ROUTES = new Set([
  '/',
  '/watermark-id-online/',
  '/black-out-pdf-permanently/',
  '/compress-pdf-under-1mb/',
  '/check-pdf-redaction/',
  '/guides/',
  '/guides/watermark-id-safely/',
  '/about/',
  '/privacy/',
  '/terms/',
  '/403/',
  '/404.html',
  '/500/',
  '/offline/',
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function parseCliArgs(argv) {
  const args = new Set(argv.slice(2));
  return {
    strict: args.has('--strict'),
    onlyIfUiChanged: args.has('--only-if-ui-changed'),
    skipBuildIfPresent: args.has('--no-build'),
  };
}

function hasRecentUiChanges() {
  try {
    const working = execSync('git status --porcelain', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const diffPrev = execSync('git diff --name-only HEAD~1..HEAD', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const changed = [
      ...working
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => line.slice(3).trim()),
      ...diffPrev.split(/\r?\n/).filter(Boolean),
    ];
    return changed.some((file) =>
      UI_PATH_PREFIXES.some((prefix) => file.replace(/\\/g, '/').startsWith(prefix))
    );
  } catch {
    return true;
  }
}

function resolveBrowserExecutable() {
  const fromEnv = process.env.PLAYWRIGHT_CHROME_PATH;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;

  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  for (const path of candidates) {
    if (existsSync(path)) return path;
  }
  return undefined;
}

function discoverDistRoutes(dir) {
  const routes = [];
  function walk(current) {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const fullPath = join(current, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith('.html')) {
        const rel = relative(dir, fullPath).replace(/\\/g, '/');
        if (rel === 'index.html') {
          routes.push('/');
        } else if (rel.endsWith('/index.html')) {
          routes.push('/' + rel.slice(0, -'index.html'.length));
        } else {
          routes.push('/' + rel);
        }
      }
    }
  }
  walk(dir);
  return routes.sort((a, b) => (a === '/' ? -1 : b === '/' ? 1 : a.localeCompare(b)));
}

function routeToSlug(route) {
  if (route === '/') return 'home';
  return route
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.html$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '__');
}

function startStaticServer(rootDir) {
  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    let pathname = decodeURIComponent(reqUrl.pathname);
    if (pathname.endsWith('/')) pathname += 'index.html';

    const candidate = resolve(rootDir, '.' + pathname);
    if (!candidate.startsWith(resolve(rootDir))) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    let filePath = candidate;
    if (existsSync(filePath) && statSync(filePath).isDirectory()) {
      filePath = join(filePath, 'index.html');
    }

    let statusCode = 200;
    if (!existsSync(filePath)) {
      const withHtml = filePath + '.html';
      if (existsSync(withHtml)) {
        filePath = withHtml;
      } else {
        filePath = join(rootDir, '404.html');
        statusCode = 404;
      }
    }

    if (!existsSync(filePath)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const mime = MIME_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(statusCode, { 'Content-Type': mime });
    res.end(readFileSync(filePath));
  });

  return new Promise((resolvePromise) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolvePromise({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function createTrackedContext(browser, viewport) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
    acceptDownloads: true,
  });
  const errors = [];
  const page = await context.newPage();
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  return { context, page, errors };
}

async function captureState(page, outPath, { category, title, route, viewport, errors, fullPage = false }) {
  mkdirSync(dirname(outPath), { recursive: true });
  await page.waitForTimeout(140);
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    scrollHeight: document.documentElement.scrollHeight,
  }));
  await page.screenshot({ path: outPath, fullPage });
  const relPath = relative(OUT_DIR, outPath).replace(/\\/g, '/');
  return {
    category,
    title,
    route,
    viewport: `${viewport.width}x${viewport.height}`,
    file: relPath,
    overflowPx: Math.max(0, metrics.scrollWidth - metrics.innerWidth),
    errors: errors.splice(0, errors.length),
  };
}

async function captureAllRoutes(browser, baseUrl, routes) {
  const records = [];

  const desktop = await createTrackedContext(browser, DESKTOP_VIEWPORT);
  try {
    for (const route of routes) {
      desktop.errors.length = 0;
      const slug = routeToSlug(route);
      await desktop.page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
      records.push(
        await captureState(desktop.page, join(OUT_DIR, 'pages', 'desktop', `${slug}.png`), {
          category: 'page-desktop',
          title: `Desktop: ${route}`,
          route,
          viewport: DESKTOP_VIEWPORT,
          errors: desktop.errors,
          fullPage: true,
        })
      );
    }
  } finally {
    await desktop.context.close();
  }

  const mobile = await createTrackedContext(browser, MOBILE_VIEWPORT);
  try {
    for (const route of routes) {
      if (!MOBILE_PAGE_ROUTES.has(route)) continue;
      mobile.errors.length = 0;
      const slug = routeToSlug(route);
      await mobile.page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
      records.push(
        await captureState(mobile.page, join(OUT_DIR, 'pages', 'mobile', `${slug}.png`), {
          category: 'page-mobile',
          title: `Mobile: ${route}`,
          route,
          viewport: MOBILE_VIEWPORT,
          errors: mobile.errors,
          fullPage: true,
        })
      );
    }
  } finally {
    await mobile.context.close();
  }

  return records;
}

async function dragOnLocator(page, locator, dxFracStart, dyFracStart, dxFracEnd, dyFracEnd) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Target locator has no bounding box');
  const sx = box.x + box.width * dxFracStart;
  const sy = box.y + box.height * dyFracStart;
  const ex = box.x + box.width * dxFracEnd;
  const ey = box.y + box.height * dyFracEnd;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(ex, ey, { steps: 6 });
  await page.mouse.up();
}

async function captureInteractions(browser, baseUrl) {
  const records = [];
  const sampleImagePath = join(DIST_DIR, 'og-card.png');

  // 1. Desktop Workspace interactions
  const desktop = await createTrackedContext(browser, DESKTOP_VIEWPORT);
  const { page, errors } = desktop;

  const snap = async (filename, title, route = '/') =>
    captureState(page, join(OUT_DIR, 'interactions', filename), {
      category: 'interaction',
      title,
      route,
      viewport: DESKTOP_VIEWPORT,
      errors,
      fullPage: false,
    });

  try {
    await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
    records.push(await snap('01-intake-watermark.png', 'Intake · Watermark Split Preview'));

    const slider = page.locator('input[type="range"]').first();
    await slider.fill('18');
    records.push(await snap('02-intake-slider-scrubbed.png', 'Intake · Before/After Slider Scrubbed (18%)'));

    await page.getByRole('tab', { name: 'Redact' }).click();
    records.push(await snap('03-intake-redact-tab.png', 'Intake · Redact Tab'));

    await page.getByRole('tab', { name: 'Compress' }).click();
    records.push(await snap('04-intake-compress-tab.png', 'Intake · Compress Cap Tiles'));

    // Reset to Watermark tab and open Sample ID Studio
    await page.getByRole('tab', { name: 'Watermark' }).click();
    await page.getByRole('button', { name: /Try sample ID/i }).click();
    await page.locator('aside[aria-label="Properties"]').waitFor({ state: 'visible' });
    records.push(await snap('05-studio-watermark-sample-id.png', 'Studio · Loaded Sample ID (3-Column)'));

    // Recipient chip + Tiled style + back to Cross-line drag
    await page.getByRole('button', { name: 'Bank KYC' }).click();
    await page.locator('#wm-style').selectOption('tiled');
    records.push(await snap('06-studio-watermark-tiled-and-recipient.png', 'Studio · Recipient Preset + Tiled Grid'));

    await page.locator('#wm-style').selectOption('palang');
    const wmCanvas = page.locator('[aria-label="Document canvas — drag to move watermark"]');
    await wmCanvas.waitFor({ state: 'visible' });
    await dragOnLocator(page, wmCanvas, 0.35, 0.35, 0.55, 0.55);
    records.push(await snap('07-studio-watermark-dragged.png', 'Studio · Dragged Cross-Line Position'));

    // Multi-page: add 2nd card via file input, toggle "Marking p.1 only", inspect muted page 2 pill
    if (existsSync(sampleImagePath)) {
      await page.locator('input[type="file"]').setInputFiles(sampleImagePath);
      await page.getByRole('button', { name: /Mark: All pages/i }).waitFor({ state: 'visible' });
      await page.getByRole('button', { name: /Mark: All pages/i }).click();
      await page.locator('[aria-label="Pages"] img').nth(1).click();
      records.push(
        await snap(
          '08-studio-multipage-p1-only-muted-pill.png',
          'Studio · Marking p.1 Only + Muted Page Recovery Bar'
        )
      );
      const showOnPageBtn = page.getByRole('button', { name: 'Show on page' });
      if (await showOnPageBtn.isVisible()) {
        await showOnPageBtn.click();
        records.push(await snap('09-studio-unmuted-page2-toast.png', 'Studio · Show on Page Action + Toast'));
      }
    }

    // Switch to Hide & Crop: draw box -> floating mini-bar -> Blur -> tiny drag hint
    await page.getByRole('tab', { name: 'Hide & Crop' }).click();
    const redactCanvas = page.locator('[aria-label="Interactive cover box surface"]');
    await redactCanvas.waitFor({ state: 'visible' });
    await dragOnLocator(page, redactCanvas, 0.25, 0.35, 0.58, 0.45);
    records.push(await snap('10-studio-draw-box-minibar.png', 'Studio · Cover Box + Floating Mini-Bar'));

    // Blur button inside floating mini-bar
    await page.locator('[aria-label="Delete selected box"]').locator('..').getByRole('button', { name: 'Blur' }).click();
    records.push(await snap('11-studio-box-blur-applied.png', 'Studio · Block Blur Cover Box'));

    // Tiny drag micro-hint (< MIN_BOX_SIZE)
    await dragOnLocator(page, redactCanvas, 0.1, 0.1, 0.104, 0.104);
    records.push(await snap('12-studio-tiny-box-feedback-hint.png', 'Studio · Micro-Drag Hint (No Silent Vanish)'));

    // Crop mode + apply crop toast
    // Prefix match: the button title carries a shortcut hint, e.g. "Crop page area (C)"
    await page.locator('[title^="Crop page area"]').click();
    await page.locator('[aria-label="Interactive crop surface"]').waitFor({ state: 'visible' });
    records.push(await snap('13-studio-crop-overlay.png', 'Studio · 8-Handle Snipping Crop Overlay'));

    await page.getByRole('button', { name: 'Apply crop' }).first().click();
    records.push(await snap('14-studio-crop-applied-toast.png', 'Studio · Crop Applied Toast + Cropped Badge'));

    // Export tab locked inspect mode + custom KB + filename preview + verified Download receipt
    await page.getByRole('tab', { name: 'Export' }).click();
    await page.getByRole('button', { name: /^Cap size$/i }).click();
    await page.locator('#custom-kb').fill('250');
    await page.locator('#custom-kb').blur();
    records.push(await snap('15-studio-export-locked-preview.png', 'Studio · Locked Export Preview + Output Name'));

    await page.locator('aside[aria-label="Properties"]').getByRole('button', { name: /^Download /i }).click();
    await page.locator('aside[aria-label="Properties"]').getByText(/No copyable text or metadata/i).waitFor({
      state: 'visible',
      timeout: 20000,
    });
    records.push(await snap('16-studio-export-clean-receipt.png', 'Studio · Export Verified Clean Sticky Receipt'));

    // Back discard confirmation guard
    await page.getByRole('button', { name: 'Back' }).first().click();
    records.push(await snap('17-studio-back-discard-guard.png', 'Studio · Back Button Discard Confirmation'));
    await page.getByRole('button', { name: /Discard & leave/i }).click();

    // Load Leaky Sample PDF on /black-out-pdf-permanently/ -> Auto PII + Keyword Redact + Clear + Undo
    await page.goto(`${baseUrl}/black-out-pdf-permanently/`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /Try sample PDF/i }).click();
    await page.getByRole('button', { name: /Hide all/i }).waitFor({ state: 'visible', timeout: 15000 });
    records.push(await snap('18-studio-pii-auto-detected.png', 'Studio · Auto PII Ghost Outlines Detected', '/black-out-pdf-permanently/'));

    await page.getByLabel('Find and redact phrase across PDF pages').fill('Alex Morgan');
    await page.getByRole('button', { name: 'Redact all' }).click();
    await page.getByText(/Covered \d+ match/i).waitFor({ state: 'visible' });
    records.push(await snap('19-studio-keyword-redact-all.png', 'Studio · Keyword Search Redact All Match', '/black-out-pdf-permanently/'));

    await page.getByRole('button', { name: 'Clear page' }).click();
    records.push(await snap('20-studio-clear-and-undo-toast.png', 'Studio · Clear Page Toast (Ctrl+Z Available)', '/black-out-pdf-permanently/'));

    // Leak Checker (/check-pdf-redaction/)
    await page.goto(`${baseUrl}/check-pdf-redaction/`, { waitUntil: 'networkidle' });
    records.push(await snap('21-leakcheck-empty.png', 'Leak Checker · Initial Drop State', '/check-pdf-redaction/'));

    await page.getByRole('button', { name: /Test with leaky sample PDF/i }).click();
    await page.getByText(/Leaks Detected/i).waitFor({ state: 'visible', timeout: 15000 });
    records.push(await snap('22-leakcheck-leaky-report.png', 'Leak Checker · Leaky PDF Audit Report', '/check-pdf-redaction/'));

    await page.getByRole('button', { name: /Fix & Flatten Now/i }).click();
    await page.locator('aside[aria-label="Properties"]').waitFor({ state: 'visible' });
    records.push(await snap('23-leakcheck-fix-in-studio.png', 'Leak Checker · Open in FIX LEAKS Studio', '/check-pdf-redaction/'));
  } finally {
    await desktop.context.close();
  }

  // 2. Mobile Studio & Intake interactions (390x844)
  const mobile = await createTrackedContext(browser, MOBILE_VIEWPORT);
  try {
    mobile.errors.length = 0;
    await mobile.page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
    records.push(
      await captureState(mobile.page, join(OUT_DIR, 'interactions', '24-mobile-intake.png'), {
        category: 'interaction',
        title: 'Mobile · Intake Split Studio (390x844)',
        route: '/',
        viewport: MOBILE_VIEWPORT,
        errors: mobile.errors,
        fullPage: false,
      })
    );

    await mobile.page.getByRole('button', { name: /Try sample ID/i }).click();
    await mobile.page.locator('aside[aria-label="Properties"]').waitFor({ state: 'visible' });
    records.push(
      await captureState(mobile.page, join(OUT_DIR, 'interactions', '25-mobile-studio-watermark.png'), {
        category: 'interaction',
        title: 'Mobile · Studio Watermark Workspace',
        route: '/',
        viewport: MOBILE_VIEWPORT,
        errors: mobile.errors,
        fullPage: false,
      })
    );
  } finally {
    await mobile.context.close();
  }

  return records;
}

function buildHtmlGallery(manifest) {
  const esc = (s) =>
    String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const cards = manifest.items
    .map(
      (item, idx) => `
      <article class="card" data-category="${esc(item.category)}" data-search="${esc((item.title + ' ' + item.route).toLowerCase())}">
        <a href="${esc(item.file)}" target="_blank" class="thumb-wrap">
          <img src="${esc(item.file)}" loading="lazy" alt="${esc(item.title)}" />
        </a>
        <div class="meta">
          <div class="row">
            <span class="badge">${esc(item.category)}</span>
            <span class="dim">${esc(item.viewport)}</span>
          </div>
          <h3>${idx + 1}. ${esc(item.title)}</h3>
          <p class="route">${esc(item.route)}</p>
          <div class="status-row">
            <span class="${item.errors.length === 0 ? 'ok' : 'err'}">${item.errors.length} errors</span>
            <span class="${item.overflowPx === 0 ? 'ok' : 'warn'}">${item.overflowPx === 0 ? 'No overflow' : `+${item.overflowPx}px overflow`}</span>
          </div>
        </div>
      </article>`
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>ReadyDoc UI Screenshot Gallery (${esc(manifest.generatedAt)})</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #eef5ff; color: #0f172a; }
    header { position: sticky; top: 0; z-index: 10; background: #fff; border-bottom: 1.5px solid #0f172a; padding: 14px 20px; display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; }
    h1 { margin: 0; font-size: 18px; }
    .controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    button { border: 1.5px solid #0f172a; background: #fff; border-radius: 10px; padding: 6px 12px; font-weight: 700; cursor: pointer; }
    button.active { background: #55abff; box-shadow: 0 2px 0 #0f172a; }
    input[type="search"] { border: 1.5px solid #93c5fd; border-radius: 10px; padding: 6px 10px; min-width: 220px; }
    main { max-width: 1440px; margin: 20px auto; padding: 0 20px; display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 16px; }
    .card { border: 1.5px solid #0f172a; border-radius: 14px; background: #fff; box-shadow: 0 3px 0 #0f172a; overflow: hidden; display: flex; flex-direction: column; }
    .thumb-wrap { display: block; background: #e2efff; border-bottom: 1px solid #cfe2fb; max-height: 240px; overflow: hidden; }
    .thumb-wrap img { width: 100%; height: 220px; object-fit: cover; object-position: top; display: block; }
    .meta { padding: 12px; display: flex; flex-direction: column; gap: 6px; }
    .row, .status-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 11px; }
    .badge { background: #e2efff; color: #155ec2; padding: 2px 8px; border-radius: 6px; font-weight: 700; }
    .dim, .route { color: #475569; margin: 0; font-size: 12px; word-break: break-all; }
    h3 { margin: 0; font-size: 14px; }
    .ok { color: #15803d; font-weight: 700; }
    .warn { color: #b45309; font-weight: 700; }
    .err { color: #b91c1c; font-weight: 700; }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>ReadyDoc UI Snapshots · ${manifest.summary.total} captures</h1>
      <small>Interactions: ${manifest.summary.interactions} · Desktop pages: ${manifest.summary.desktopPages} · Mobile pages: ${manifest.summary.mobilePages} · Console errors: ${manifest.summary.totalErrors} · Overflow issues: ${manifest.summary.overflowCount}</small>
    </div>
    <div class="controls">
      <button type="button" class="active" data-filter="all">All</button>
      <button type="button" data-filter="interaction">Interactions</button>
      <button type="button" data-filter="page-desktop">Desktop Pages</button>
      <button type="button" data-filter="page-mobile">Mobile Pages</button>
      <input id="filter-search" type="search" placeholder="Filter route or title…" />
    </div>
  </header>
  <main id="grid">${cards}</main>
  <script>
    const buttons = Array.from(document.querySelectorAll('[data-filter]'));
    const searchInput = document.getElementById('filter-search');
    let activeCat = 'all';
    function applyFilter() {
      const q = (searchInput.value || '').trim().toLowerCase();
      for (const el of document.querySelectorAll('.card')) {
        const catOk = activeCat === 'all' || el.dataset.category === activeCat;
        const textOk = !q || el.dataset.search.includes(q);
        el.style.display = catOk && textOk ? 'flex' : 'none';
      }
    }
    for (const btn of buttons) {
      btn.addEventListener('click', () => {
        activeCat = btn.dataset.filter;
        buttons.forEach((b) => b.classList.toggle('active', b === btn));
        applyFilter();
      });
    }
    searchInput.addEventListener('input', applyFilter);
  </script>
</body>
</html>`;
}

async function main() {
  const opts = parseCliArgs(process.argv);

  if (opts.onlyIfUiChanged && !hasRecentUiChanges()) {
    console.log('No UI files changed; skipping screenshot capture.');
    return;
  }

  if (!existsSync(DIST_DIR) && !opts.skipBuildIfPresent) {
    console.log('dist/ not found; running build first...');
    const res = spawnSync(process.execPath, [join(ROOT_DIR, 'node_modules', 'astro', 'bin', 'astro.mjs'), 'build'], {
      stdio: 'inherit',
    });
    if (res.status !== 0) process.exit(res.status ?? 1);
  }

  if (!existsSync(DIST_DIR)) {
    throw new Error('dist/ directory is missing. Run "npm run build" first.');
  }

  rmSync(OUT_DIR, { recursive: true, force: true });
  mkdirSync(OUT_DIR, { recursive: true });

  const routes = discoverDistRoutes(DIST_DIR);
  const { server, baseUrl } = await startStaticServer(DIST_DIR);
  const executablePath = resolveBrowserExecutable();
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });

  try {
    console.log(`Capturing ${routes.length} built routes + Studio interactions from ${baseUrl}...`);
    const interactionItems = await captureInteractions(browser, baseUrl);
    const pageItems = await captureAllRoutes(browser, baseUrl, routes);
    const items = [...interactionItems, ...pageItems];

    const summary = {
      total: items.length,
      interactions: interactionItems.length,
      desktopPages: pageItems.filter((i) => i.category === 'page-desktop').length,
      mobilePages: pageItems.filter((i) => i.category === 'page-mobile').length,
      totalErrors: items.reduce((sum, i) => sum + i.errors.length, 0),
      overflowCount: items.filter((i) => i.overflowPx > 0).length,
    };

    const manifest = {
      generatedAt: new Date().toISOString(),
      summary,
      items,
    };

    writeFileSync(join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
    writeFileSync(join(OUT_DIR, 'index.html'), buildHtmlGallery(manifest));

    console.log(
      `Saved ${summary.total} screenshots (${summary.interactions} interactions, ${summary.desktopPages} desktop pages, ${summary.mobilePages} mobile pages) to screenshots/index.html`
    );
    if (summary.overflowCount > 0) {
      for (const item of items.filter((i) => i.overflowPx > 0)) {
        console.warn(`OVERFLOW (+${item.overflowPx}px): ${item.viewport} ${item.route} (${item.title})`);
      }
    }
    if (summary.totalErrors > 0) {
      for (const item of items.filter((i) => i.errors.length > 0)) {
        console.error(`CONSOLE ERRORS (${item.route} / ${item.title}):`, item.errors);
      }
    }

    if (opts.strict && summary.totalErrors > 0) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    await new Promise((resolveClose) => server.close(resolveClose));
  }
}

await main();
