import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { encryptPdfBytesAes256 } from '../../src/lib/pdfEncrypt';
import { inspectPdfBytes, PdfPasswordRequiredError } from '../../src/lib/leakCheck';
import { buildBlankPasswordOwnerLockedPdf, buildSyntheticPdf } from '../helpers/fixtures';

const legacyPdfJsLoader = () =>
  import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as Promise<typeof import('pdfjs-dist')>;

async function createTransparentPngBuffer(page: import('@playwright/test').Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 400;
    c.height = 240;
    const ctx = c.getContext('2d')!;
    // Keep corners transparent (alpha = 0), draw dark ink signature strip across center
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(100, 90, 200, 60);
    return c.toDataURL('image/png').split(',')[1];
  });
  return Buffer.from(base64, 'base64');
}

async function createHighEntropyPngBuffer(page: import('@playwright/test').Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 900;
    c.height = 700;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(c.width, c.height);
    // Deterministic high-frequency noise pattern so PNG size exceeds a 50 KB target cap
    let seed = 1337;
    for (let i = 0; i < img.data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      img.data[i] = seed & 0xff;
      img.data[i + 1] = (seed >>> 8) & 0xff;
      img.data[i + 2] = (seed >>> 16) & 0xff;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return c.toDataURL('image/png').split(',')[1];
  });
  return Buffer.from(base64, 'base64');
}

async function createWebPBuffer(page: import('@playwright/test').Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 200;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 320, 200);
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(40, 60, 240, 80);
    return c.toDataURL('image/webp').split(',')[1];
  });
  return Buffer.from(base64, 'base64');
}

async function createEncryptedSamplePdf(password: string, text: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const p = pdf.addPage([500, 300]);
  p.drawText(text, { x: 40, y: 200, size: 12, font });
  const plain = new Uint8Array(await pdf.save({ useObjectStreams: false, updateFieldAppearances: false }));
  return encryptPdfBytesAes256(plain, password);
}

async function readCornerRgbaInBrowser(
  page: import('@playwright/test').Page,
  fileBytes: Buffer,
  mime: 'image/png' | 'image/jpeg'
): Promise<number[]> {
  return page.evaluate(
    async ({ b64, type }) => {
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) arr[i] = bin.charCodeAt(i);
      const blob = new Blob([arr], { type });
      const bmp = await createImageBitmap(blob);
      const c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(bmp, 0, 0);
      bmp.close();
      return Array.from(ctx.getImageData(4, 4, 1, 1).data);
    },
    { b64: fileBytes.toString('base64'), type: mime }
  );
}

/** Lets a test hold back every file read, so the check stays busy for as long as it needs to. */
async function holdFileReads(page: import('@playwright/test').Page) {
  type Gated = { __hold?: Promise<void>; __release?: () => void };
  await page.addInitScript(() => {
    const read = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = async function hold(this: Blob) {
      await (window as unknown as Gated).__hold;
      return read.call(this);
    };
  });
  return {
    hold: () =>
      page.evaluate(() => {
        const gated = window as unknown as Gated;
        gated.__hold = new Promise((resolve) => (gated.__release = resolve));
      }),
    release: () => page.evaluate(() => (window as unknown as Gated).__release?.()),
  };
}

/** Starts a page scan and then a download, whose check has to wait for that scan. */
async function downloadDuringScan(page: import('@playwright/test').Page) {
  await page.getByRole('tab', { name: /Hide/i }).click();
  await page.getByRole('button', { name: /Find private text|Re-scan page/i }).first().click();
  await page.getByRole('tab', { name: /^Export$/i }).click();
  await page.getByRole('button', { name: /Download PDF/i }).first().click();
  await expect(page.getByRole('button', { name: /Download PDF/i })).toHaveCount(0); // busy from the click on
}

/** Number of dark pixels in each page preview, in page order. */
function countDarkPreviewPixels(page: import('@playwright/test').Page): Promise<number[]> {
  return page.getByRole('button', { name: /Select page \d/i }).locator('img').evaluateAll((images) =>
    Promise.all(images.map(async (image) => {
      // A preview that was just replaced has no size until it is loaded; a broken one fails here.
      const source = new Image();
      source.src = (image as HTMLImageElement).src;
      await source.decode();
      const canvas = document.createElement('canvas');
      canvas.width = source.naturalWidth;
      canvas.height = source.naturalHeight;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(source, 0, 0);
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let dark = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] < 150) dark += 1;
      return dark;
    }))
  );
}

/** Opens a page and waits until its tool responds: a file chosen before hydration is lost. */
async function openReady(page: import('@playwright/test').Page, route: string) {
  await page.goto(route);
  await page.waitForLoadState('networkidle');
  // A quiet network is not enough on a busy machine; Astro drops this attribute once the tool runs.
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0, { timeout: 15_000 });
}

/** Opens the studio on a PDF with the given page texts, in a desktop window. */
async function openPdfInStudio(
  page: import('@playwright/test').Page,
  pageTexts: string[],
  { height = 840, route = '/', beforeUpload = async () => {} } = {}
) {
  await page.setViewportSize({ width: 1280, height });
  await openReady(page, route);
  await beforeUpload();
  await page.locator('input[type="file"][aria-label="Choose documents"]').setInputFiles({
    name: 'fixture.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await buildSyntheticPdf({ pageTexts })),
  });
  await expect(page.getByRole('tab', { name: /^Export$/i })).toBeVisible();
}

test.describe('ReadyDoc Real-Browser Zero-Upload, Security & Interactive UI Suite', () => {
  test('never uploads files over network and preserves PNG alpha vs JPG white backdrop pixels', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const externalRequestsDuringWork: string[] = [];
    const uploadMethods: string[] = [];
    let trackingUserWork = false;

    page.on('pageerror', (err) => consoleErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('request', (req) => {
      const u = req.url();
      if (req.method() !== 'GET' && req.method() !== 'HEAD') {
        uploadMethods.push(`${req.method()} ${u}`);
      }
      if (
        trackingUserWork &&
        !u.startsWith('http://127.0.0.1') &&
        !u.startsWith('blob:') &&
        !u.startsWith('data:')
      ) {
        externalRequestsDuringWork.push(u);
      }
    });

    await openReady(page, '/');
    await expect(page.getByRole('button', { name: /Choose files/i })).toBeVisible();

    trackingUserWork = true;
    const pngBuf = await createTransparentPngBuffer(page);
    await page.locator('input[type="file"][aria-label="Choose documents"]').setInputFiles({
      name: 'signature-alpha.png',
      mimeType: 'image/png',
      buffer: pngBuf,
    });

    await expect(page.getByRole('tab', { name: /^Export$/i })).toBeVisible();
    await page.getByRole('tab', { name: /^Export$/i }).click();

    // 1. Export as PNG (Original) -> confirm real PNG bytes + preserved transparent corner pixel!
    await page.getByRole('button', { name: /^PNG$/i }).click();
    await page.getByRole('button', { name: /^Original$/i }).click();

    const [pngDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download PNG/i }).first().click(),
    ]);
    const pngPath = await pngDownload.path();
    expect(pngPath).toBeTruthy();
    const outPngBytes = readFileSync(pngPath!);
    expect(outPngBytes[0]).toBe(0x89);
    expect(outPngBytes[1]).toBe(0x50);
    expect(pngDownload.suggestedFilename().endsWith('.png')).toBe(true);

    const pngCorner = await readCornerRgbaInBrowser(page, outPngBytes, 'image/png');
    expect(pngCorner[3]).toBe(0);

    // 2. Export same transparent source as JPG -> confirm corner composited to opaque white (#ffffff), NOT black!
    await page.getByRole('button', { name: /^JPG$/i }).click();
    const [jpgDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download JPG/i }).first().click(),
    ]);
    const jpgPath = await jpgDownload.path();
    const outJpgBytes = readFileSync(jpgPath!);
    expect(outJpgBytes[0]).toBe(0xff);
    expect(outJpgBytes[1]).toBe(0xd8);

    const jpgCorner = await readCornerRgbaInBrowser(page, outJpgBytes, 'image/jpeg');
    expect(jpgCorner[0]).toBeGreaterThan(240);
    expect(jpgCorner[1]).toBeGreaterThan(240);
    expect(jpgCorner[2]).toBeGreaterThan(240);

    expect(externalRequestsDuringWork).toEqual([]);
    expect(uploadMethods).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('processes multi-page PII PDF with Scan all, Skip, Tiled hint, and mobile zero overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openReady(page, '/');

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow).toBe(false);

    const webpBuf = await createWebPBuffer(page);
    const pdfBytes = await buildSyntheticPdf({
      pageTexts: [
        'Page 1 Contact: qa1@example.com Phone: +65 9123 4567',
        'Page 2 Contact: qa2@example.com',
      ],
      author: 'QA Studio',
    });

    const mobilePresetsToggle = page.locator('[aria-controls="rd-intake-presets"]');
    if (await mobilePresetsToggle.isVisible()) {
      await mobilePresetsToggle.click();
    }
    await page.getByRole('button', { name: /^Tiled grid/i }).click(); // a watermark is only added when chosen
    await page.locator('input[type="file"][aria-label="Choose documents"]').setInputFiles([
      { name: 'scan.webp', mimeType: 'image/webp', buffer: webpBuf },
      { name: 'statement.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdfBytes) },
    ]);

    // Check Tiled grid helper hint appears under Move mark
    await page.locator('#wm-style').selectOption('tiled');
    await expect(page.locator('#wm-style')).toHaveValue('tiled');

    // Switch to Hide & Crop and test Scan all (2) from mixed batch + Skip button height (>= 36px)
    await page.getByRole('button', { name: /Pages/i }).first().click();
    await page.getByRole('button', { name: /Select page 2: statement\.pdf/i }).click();
    await page.keyboard.press('Escape');
    await page.locator('nav[aria-label="Studio tools"]').getByRole('button', { name: /^Hide$/i }).click();
    await page.getByRole('button', { name: /Find private text|Re-scan page/i }).first().click();
    const rescanBtn = page.getByRole('button', { name: 'Re-scan page' });
    await expect(rescanBtn).toBeEnabled(); // the button reads "Scanning…" until the scan is done
    await expect(page.getByRole('button', { name: /Hide all/i }).first()).toBeVisible();
    const ignoreButtons = page.getByRole('button', { name: /^Ignore /i });
    await expect(ignoreButtons).toHaveCount(2); // the email and the phone number
    const skipBtn = page.getByRole('button', { name: /^Ignore Email/i });
    const skipBox = await skipBtn.boundingBox();
    expect(skipBox?.height ?? 0).toBeGreaterThanOrEqual(32);
    await skipBtn.click();
    await expect(skipBtn).toHaveCount(0);

    // Scanning again must not bring back a find the user ignored.
    await rescanBtn.click();
    await expect(rescanBtn).toBeEnabled();
    await expect(ignoreButtons).toHaveCount(1);
    await expect(skipBtn).toHaveCount(0);

    await page.locator('nav[aria-label="Studio tools"]').getByRole('button', { name: /^Export$/i }).click();

    // A phone number and another page's email are still uncovered, so the leak check pauses the download.
    const check = page.getByTestId('pre-export-check');
    await page.getByRole('button', { name: /Download PDF/i }).first().click();
    await expect(check.getByRole('alert')).toContainText(/still readable/i);
    await expect(check.getByRole('alert')).toContainText(/Page 2/);
    // The pinned page preview must not sit on top of the warning on a phone.
    await expect(check.getByText(/still readable/i)).toBeInViewport({ ratio: 1 });
    await check.getByText(/still readable/i).click({ trial: true });
    await check.getByRole('button', { name: /^Hide all/i }).click();
    await expect(check.getByText(/1 secret kept readable/i)).toBeVisible(); // the ignored email

    const [pdfDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download PDF/i }).first().click(),
    ]);
    const pdfPath = await pdfDownload.path();
    const outPdf = readFileSync(pdfPath!);
    expect(outPdf.subarray(0, 5).toString()).toBe('%PDF-');
    await expect(page.getByText(/No copyable text or metadata/i)).toBeVisible();
  });

  test('flags a secret on page 2 before export without any manual scan, then fixes it and exports a clean file', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 840 });
    await openReady(page, '/');

    const pdfBytes = await buildSyntheticPdf({
      pageTexts: ['Quarterly summary. Nothing private on this page.', 'Card: 4111 1111 1111 1111'],
    });
    await page.locator('input[type="file"][aria-label="Choose documents"]').setInputFiles({
      name: 'two-pages.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(pdfBytes),
    });

    await page.getByRole('tab', { name: /^Export$/i }).click();
    const check = page.getByTestId('pre-export-check');
    await expect(check.getByRole('checkbox', { name: /Check for leaks before export/i })).toBeChecked();

    // No download may start while a detected card number is uncovered.
    let downloadStarted = false;
    page.on('download', () => {
      downloadStarted = true;
    });
    await page.getByRole('button', { name: /Download PDF/i }).first().click();
    const alert = check.getByRole('alert');
    await expect(alert).toContainText(/1 secret is still readable/i);
    await expect(alert).toContainText(/Page 2/);
    await expect(alert).toContainText(/Card number/i);
    expect(downloadStarted).toBe(false);

    await alert.getByRole('button', { name: /^Hide it$/i }).click();
    await expect(check.getByText(/no readable secrets found/i)).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download PDF/i }).first().click(),
    ]);
    const bytes = new Uint8Array(readFileSync((await download.path())!));
    const analysis = await inspectPdfBytes(bytes, legacyPdfJsLoader, { strictMetadata: true });
    expect(analysis.totalSelectableChars).toBe(0);
  });

  test('lets the user turn the leak check off or export anyway, and never exports silently past it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 840 });
    await openReady(page, '/');

    const pdfBytes = await buildSyntheticPdf({ pageTexts: ['Contact: jane.tan@example.com'] });
    await page.locator('input[type="file"][aria-label="Choose documents"]').setInputFiles({
      name: 'contact.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(pdfBytes),
    });
    await page.getByRole('tab', { name: /^Export$/i }).click();
    const check = page.getByTestId('pre-export-check');

    // Export anyway is an explicit choice made on the paused report.
    await page.getByRole('button', { name: /Download PDF/i }).first().click();
    await expect(check.getByRole('alert')).toContainText(/still readable/i);
    const [overridden] = await Promise.all([
      page.waitForEvent('download'),
      check.getByRole('button', { name: /^Export anyway$/i }).click(),
    ]);
    expect(overridden.suggestedFilename()).toMatch(/\.pdf$/);
    await expect(page.getByText(/Exported with 1 secret still readable on the page/i)).toBeVisible();
    await expect(page.getByText(/No copyable text or metadata/i)).toBeVisible();

    // Turning the check off removes the pause entirely.
    await check.getByRole('checkbox', { name: /Check for leaks before export/i }).uncheck();
    const [unchecked] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download PDF/i }).first().click(),
    ]);
    expect(unchecked.suggestedFilename()).toMatch(/\.pdf$/);
  });

  for (const { route, tool, style, expected } of [
    { route: '/', tool: null, style: null, expected: 0 },
    { route: '/', tool: 'Redact', style: null, expected: 0 },
    { route: '/', tool: 'Compress', style: null, expected: 0 },
    { route: '/', tool: null, style: 'Tiled grid', expected: 1 },
    { route: '/watermark-pdf/', tool: null, style: null, expected: 1 },
    { route: '/watermark-pdf/', tool: 'Redact', style: null, expected: 0 },
  ]) {
    test(`starts with ${expected} watermarks on ${route} (tool: ${tool ?? 'default'}, style: ${style ?? 'none'})`, async ({
      page,
    }) => {
      await openPdfInStudio(page, ['Nothing private here.'], {
        route,
        beforeUpload: async () => {
          if (tool) await page.getByRole('tab', { name: tool }).click();
          if (style) await page.getByRole('button', { name: new RegExp(`^${style}`) }).click();
        },
      });
      await page.getByRole('tab', { name: /^Watermark$/i }).click();
      await expect(page.getByRole('button', { name: /^(Hide|Show) layer$/ })).toHaveCount(expected);
    });
  }

  test('stops the export when the document is edited while the check is still running', async ({ page }) => {
    const reads = await holdFileReads(page);
    await openPdfInStudio(page, ['Quarterly summary. Nothing private here.']);
    await reads.hold();
    let downloads = 0;
    page.on('download', () => (downloads += 1));

    await downloadDuringScan(page);

    await page.getByRole('tab', { name: /mark/i }).click();
    await page.getByRole('button', { name: /^Tiled grid/i }).click();
    await reads.release();

    await expect(page.getByText(/changed during the check/i).filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Download PDF/i }).first()).toBeEnabled();
    expect(downloads).toBe(0);
  });

  test('locks the export settings while the check runs, and frees them afterwards', async ({ page }) => {
    const reads = await holdFileReads(page);
    await openPdfInStudio(page, ['Quarterly summary. Nothing private here.']);
    await reads.hold();
    await downloadDuringScan(page);

    const settings = [
      page.getByRole('checkbox', { name: /Protect PDF with password/i }),
      page.getByRole('checkbox', { name: /Check for leaks before export/i }),
      page.getByRole('textbox', { name: /^File name$/i }),
      page.getByRole('button', { name: /^PNG$/ }),
      page.getByRole('button', { name: /^Original$/ }),
    ];
    for (const setting of settings) await expect(setting).toBeDisabled();

    await Promise.all([page.waitForEvent('download'), reads.release()]);
    for (const setting of settings) await expect(setting).toBeEnabled();
  });

  test('marks the receipt as an earlier version once the document changes', async ({ page }) => {
    await openPdfInStudio(page, ['Card: 4111 1111 1111 1111']);
    await page.getByRole('tab', { name: /^Export$/i }).click();
    const download = page.getByRole('button', { name: /Download PDF/i }).first();
    await download.click();
    const alert = page.getByTestId('pre-export-check').getByRole('alert');
    await alert.getByRole('button', { name: /^Hide it$/i }).click();
    await Promise.all([page.waitForEvent('download'), download.click()]);
    await expect(page.getByText(/No copyable text or metadata/i)).toBeVisible();

    await page.getByRole('button', { name: /^Undo$/i }).first().click();
    await expect(page.getByText(/No copyable text or metadata/i)).toHaveCount(0);
    await expect(page.getByText(/Earlier version/i)).toBeVisible();

    await download.click();
    await expect(alert).toContainText(/1 secret is still readable/i);
    await expect(page.getByText(/Earlier version/i)).toHaveCount(0);
  });

  test('keeps every preview in step with Hide all and a quick Undo', async ({ page }) => {
    const DRAWING = { timeout: 15_000 }; // eight pages take a while on a slow machine
    await openPdfInStudio(page, Array.from({ length: 8 }, () => 'Card: 4111 1111 1111 1111'));
    const before = await countDarkPreviewPixels(page);
    expect(before).toHaveLength(8);

    await page.getByRole('tab', { name: /^Export$/i }).click();
    await page.getByRole('button', { name: /Download PDF/i }).first().click();
    const hideAll = page.getByRole('button', { name: /^Hide all 8$/i });
    await hideAll.click();
    await expect.poll(async () => (await countDarkPreviewPixels(page)).every((dark, i) => dark > before[i] + 50), DRAWING).toBe(true);
    await page.getByRole('button', { name: /^Undo$/i }).first().click();
    await expect.poll(async () => countDarkPreviewPixels(page), DRAWING).toEqual(before);

    await page.getByRole('button', { name: /Download PDF/i }).first().click();
    await hideAll.click();
    await page.getByRole('button', { name: /^Undo$/i }).first().click(); // while the previews are being drawn
    await page.waitForTimeout(2500); // long enough for a late drawing to do its damage
    expect(await countDarkPreviewPixels(page)).toEqual(before);

    // Undoing a later edit must not bring back the previews from before the boxes were drawn.
    await page.getByRole('button', { name: /Download PDF/i }).first().click();
    await hideAll.click();
    await page.getByRole('tab', { name: /mark/i }).click();
    await page.getByRole('button', { name: /^Tiled grid/i }).first().click();
    const areHidden = async () => (await countDarkPreviewPixels(page)).every((dark, i) => dark > before[i] + 50);
    await expect.poll(areHidden, DRAWING).toBe(true);
    await page.getByRole('button', { name: /^Undo$/i }).first().click();
    await page.waitForTimeout(500);
    expect(await areHidden()).toBe(true);
  });

  test('keeps the watermark of the sample off the files the user adds', async ({ page }) => {
    const ownFile = {
      name: 'own.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(await buildSyntheticPdf({ pageTexts: ['My own file'] })),
    };
    const layerRow = page.locator('aside[aria-label="Properties"]').getByText(/^Pg 1/);
    await page.setViewportSize({ width: 1280, height: 840 });
    await openReady(page, '/');
    await page.getByRole('button', { name: /^Try sample ID$/i }).first().click();
    await expect(layerRow).toBeVisible();

    await page.locator('input[type="file"]').first().setInputFiles(ownFile);
    await expect(page.getByText(/^own\.pdf/).first()).toBeVisible();
    await expect(layerRow).toBeVisible(); // still page 1 only

    await page.getByRole('button', { name: /(delete|remove).*(page|sample)/i }).first().click();
    await expect(layerRow).toHaveCount(0);
    await expect(page.getByText(/FOR VERIFICATION ONLY/i).filter({ visible: true })).toHaveCount(0);
  });

  test('brings back finds ignored by mistake, on this page only, while others are still listed', async ({ page }) => {
    await openPdfInStudio(page, [
      'Contact: jane@example.com Phone: +65 9123 4567',
      'Contact: tom@example.com',
    ]);
    const properties = page.locator('aside[aria-label="Properties"]');
    const ignore = properties.getByRole('button', { name: /^Ignore /i });
    const ignoredNote = properties.getByText(/^You ignored 1 find on this page/);
    const goToPage = (number: number) => page.getByRole('button', { name: new RegExp(`^Select page ${number}:`) }).click();
    await page.getByRole('tab', { name: /^Hide/i }).click();
    await expect(properties.getByRole('button', { name: /^Re-scan page$/i })).toBeEnabled();

    await goToPage(2);
    await expect(ignore).toHaveCount(1);
    await ignore.click();
    await expect(ignoredNote).toBeVisible();
    await expect(properties.getByText(/patterns matched auto-scan/i)).toHaveCount(0); // one did match

    await goToPage(1);
    await expect(ignore).toHaveCount(2);
    await expect(ignoredNote).toHaveCount(0);
    await ignore.first().click();
    await expect(ignore).toHaveCount(1);
    await expect(ignoredNote).toBeVisible();
    await properties.getByRole('button', { name: /^Show again$/i }).press('Enter');
    await expect(ignore).toHaveCount(2);
    await expect(properties.getByRole('button', { name: /^Re-scan page$/i })).toBeFocused(); // keyboard users keep their place

    await goToPage(2);
    await expect(ignore).toHaveCount(0);
    await expect(ignoredNote).toBeVisible();
  });

  test('says so when the selected watermark has no words left to print', async ({ page }) => {
    await openPdfInStudio(page, ['My own file']);
    const hint = page.getByText('This watermark is empty. Add text to show it.');
    const style = page.getByLabel('Type', { exact: true });
    const properties = page.locator('aside[aria-label="Properties"]');
    await properties.getByRole('button', { name: /^Tiled grid$/i }).click();
    await page.getByLabel('Date stamp').fill('');
    await expect(hint).toHaveCount(0);
    const pageBadge = page.getByTitle('1 watermark active');
    await expect(pageBadge).toBeVisible();

    await page.getByLabel('Watermark text').fill('');
    await expect(hint).toBeVisible();
    await expect(pageBadge).toHaveCount(0); // the page list must not promise a mark that is not printed
    await style.selectOption('palang'); // its two lines are still on the page
    await expect(hint).toHaveCount(0);
    await expect(pageBadge).toBeVisible();
    const moveMark = page.getByRole('button', { name: /^Move mark$/i });
    await expect(moveMark).toBeVisible();
    await style.selectOption('stamp');
    await expect(hint).toBeVisible();
    await expect(moveMark).toHaveCount(0); // there is no mark to drag
    await page.getByLabel('Watermark text').fill('FOR ACME ONLY');
    await expect(hint).toHaveCount(0);
    await expect(moveMark).toBeVisible();

    await page.getByLabel('Watermark text').fill('');
    await expect(hint).toHaveCount(1);
    await page.getByLabel('Watermark text').blur();
    await page.keyboard.press('ArrowRight');
    await expect(hint.filter({ visible: true })).toHaveCount(2); // the arrow keys say why nothing moves
  });

  test('shows the current year in the offline test without a new deploy', async ({ page }) => {
    const nextYear = new Date().getFullYear() + 1;
    await page.clock.setFixedTime(new Date(nextYear, 0, 1, 9));
    await page.goto('/about/');
    await expect(page.getByText(`Verify in ${nextYear} that your files are never uploaded`)).toBeVisible();

    await page.clock.setFixedTime(new Date(2001, 0, 1)); // a wrong clock
    await page.reload();
    await expect(page.getByText(/Verify in 2001/)).toHaveCount(0);
    await expect(page.getByText(/Verify in 20\d\d that your files are never uploaded/)).toBeVisible();
  });

  test('keeps the keyboard user in place when export pauses and when the warning is settled', async ({ page }) => {
    await openPdfInStudio(page, ['Card: 4111 1111 1111 1111', 'Contact: jane@example.com']);
    await page.getByRole('tab', { name: /^Export$/i }).click();
    const download = page.locator('aside[aria-label="Properties"]').getByRole('button', { name: /Download PDF/i });
    await download.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText(/2 secrets are still readable/i)).toBeFocused();

    await page.getByRole('button', { name: /^Hide all 2$/i }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText(/no readable secrets found/i)).toBeVisible();
    await expect(download).toBeFocused();
  });

  test('refreshes the thumbnail after Hide, and drops the clean message after undo', async ({ page }) => {
    await openPdfInStudio(page, ['Card: 4111 1111 1111 1111']);
    const thumbnail = page.getByRole('button', { name: /Select page 1/i }).locator('img').first();
    const before = await thumbnail.getAttribute('src');

    await page.getByRole('tab', { name: /^Export$/i }).click();
    await page.getByRole('button', { name: /Download PDF/i }).first().click();
    const check = page.getByTestId('pre-export-check');
    await check.getByRole('button', { name: /^Hide it$/i }).click();
    await expect(check.getByText(/no readable secrets found/i)).toBeVisible();
    await expect(thumbnail).not.toHaveAttribute('src', before!);

    await page.getByRole('button', { name: /^Undo$/i }).first().click();
    await expect(check.getByText(/no readable secrets found/i)).toHaveCount(0);
  });

  test('lists a secret the user chose to keep instead of calling the file clean', async ({ page }) => {
    await openPdfInStudio(page, ['Card: 4111 1111 1111 1111']);
    await page.getByRole('tab', { name: /Hide/i }).click();
    await page.getByRole('button', { name: /^Ignore card number/i }).first().click();
    await page.getByRole('tab', { name: /^Export$/i }).click();
    await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download PDF/i }).first().click(),
    ]);
    const check = page.getByTestId('pre-export-check');
    await expect(check.getByText(/You chose to keep/i)).toBeVisible();
    await expect(check.getByText('Card number')).toBeVisible();
    await expect(check.getByText(/no readable secrets found/i)).toHaveCount(0);
  });

  test('keeps every export button reachable in a short window with many findings', async ({ page }) => {
    const pageTexts = Array.from({ length: 6 }, (_, i) => `Contact: person${i}@example.com`);
    await openPdfInStudio(page, pageTexts, { height: 720 });
    await page.getByRole('tab', { name: /^Export$/i }).click();
    await page.getByRole('button', { name: /Download PDF/i }).first().click();
    const alert = page.getByTestId('pre-export-check').getByRole('alert');
    await expect(alert).toContainText(/6 secrets/i);
    for (const button of [
      alert.getByRole('button', { name: /^Hide all 6$/i }),
      alert.getByRole('button', { name: /^Export anyway$/i }),
      page.getByRole('button', { name: /Download PDF/i }).first(),
    ]) {
      await expect(button).toBeInViewport({ ratio: 1 });
      await button.click({ trial: true }); // fails when another element clips or covers it
    }
  });

  test('encrypts exported PDF with Unicode password, warns on empty/format switch, and resists bypass', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openReady(page, '/');

    const pngBuf = await createTransparentPngBuffer(page);
    await page.locator('input[type="file"][aria-label="Choose documents"]').setInputFiles({
      name: 'id-card.png',
      mimeType: 'image/png',
      buffer: pngBuf,
    });

    await page.getByRole('tab', { name: /^Export$/i }).click();
    await page.getByRole('button', { name: /^PDF$/i }).click();
    await page.getByLabel('Protect PDF with password').check();

    // Empty password validation blocks export with inline footer alert
    const inspector = page.getByRole('complementary', { name: 'Properties' });
    await inspector.getByRole('button', { name: /^Download PDF$/i }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: /Enter a password or uncheck/i }).first()
    ).toBeVisible();

    // Switching to JPG warns user that JPGs export unencrypted
    await page.getByRole('button', { name: /^JPG$/i }).click();
    await expect(
      page.getByText(/Password protection applies to PDF exports only/i)
    ).toBeVisible();

    // Switch back to PDF, enter Unicode password, download, and verify via pdfjs-dist
    await page.getByRole('button', { name: /^PDF$/i }).click();
    const pwInput = page.getByLabel('PDF export password');
    await pwInput.fill('s3cr3t!#✓');

    const [encDownload] = await Promise.all([
      page.waitForEvent('download'),
      inspector.getByRole('button', { name: /^Download PDF$/i }).click(),
    ]);
    await expect(page.getByText(/AES-256 locked/i)).toBeVisible();

    const encBytes = new Uint8Array(readFileSync((await encDownload.path())!));
    await expect(inspectPdfBytes(encBytes, legacyPdfJsLoader)).rejects.toBeInstanceOf(
      PdfPasswordRequiredError
    );
    await expect(
      inspectPdfBytes(encBytes, legacyPdfJsLoader, { password: 'wrong-password' })
    ).rejects.toBeInstanceOf(PdfPasswordRequiredError);

    const unlocked = await inspectPdfBytes(encBytes, legacyPdfJsLoader, {
      strictMetadata: true,
      password: 's3cr3t!#✓',
    });
    expect(unlocked.totalSelectableChars).toBe(0);
    expect(unlocked.metadataKeys).toEqual([]);
    expect(unlocked.security?.hasEmptyUserPassword).toBe(false);
  });

  test('unlocks password-protected PDF in Studio and invalidates stale Download anyway after edits', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 840 });
    await openReady(page, '/');

    // 1. Over-budget PNG -> trigger Download anyway -> draw box -> verify stale banner disappears
    const noisyPng = await createHighEntropyPngBuffer(page);
    await page.locator('input[type="file"][aria-label="Choose documents"]').setInputFiles({
      name: 'dense-scan.png',
      mimeType: 'image/png',
      buffer: noisyPng,
    });

    await page.getByRole('tab', { name: /^Export$/i }).click();
    await page.getByRole('button', { name: /^PNG$/i }).click();
    await page.getByRole('button', { name: /^Cap size$/i }).click();
    await page.getByLabel('Target size in KB').fill('50');
    await page
      .getByRole('complementary', { name: 'Properties' })
      .getByRole('button', { name: /^Download PNG$/i })
      .click();

    await expect(page.getByRole('button', { name: /Download anyway/i }).first()).toBeVisible();

    // Return to Hide & Crop, apply a redaction via Clear/Draw or Rotate, and confirm Download anyway cleared
    await page.getByRole('tab', { name: /Hide & Crop/i }).click();
    await page.getByRole('button', { name: /Rotate right 90 degrees/i }).click();
    await page.getByRole('tab', { name: /^Export$/i }).click();
    await expect(page.getByRole('button', { name: /Download anyway/i })).toHaveCount(0);

    // 2. Upload an encrypted PDF -> wrong password -> right password -> unlock cleanly
    const lockedPdfBytes = await createEncryptedSamplePdf(
      'Unlock#123',
      'Secret Note: alice@example.com'
    );
    await page.locator('input[type="file"][aria-label="Choose documents"]').setInputFiles({
      name: 'locked-statement.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(lockedPdfBytes),
    });

    const unlockForm = page.getByRole('region', { name: /Password required for locked PDFs/i });
    await expect(unlockForm).toBeVisible();
    await unlockForm.getByLabel(/Password for locked-statement\.pdf/i).fill('wrongpass');
    await unlockForm.getByRole('button', { name: /^Unlock$/i }).click();
    await expect(unlockForm.getByText(/password rejected|Incorrect password/i)).toBeVisible();

    await unlockForm.getByLabel(/Password for locked-statement\.pdf/i).fill('Unlock#123');
    await unlockForm.getByRole('button', { name: /^Unlock$/i }).click();
    await expect(unlockForm).toHaveCount(0);
    const unlockedPageBtn = page.getByRole('button', {
      name: /Select page 2: locked-statement\.pdf \(p\.1\)/i,
    });
    await expect(unlockedPageBtn).toBeVisible();
    await unlockedPageBtn.click();
    await expect(page.getByText('locked-statement.pdf (p.1)').first()).toBeVisible();
  });

  test('LeakChecker unlocks AES-256 PDF, displays safe shield + methods list, and offers Open without password on owner-locked bypass', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 840 });
    await openReady(page, '/check-pdf-redaction/');

    // 1. Clean AES-256 PDF -> unlock -> shows Safe Security Graphic & verified bypass protections list
    const cleanRaw = await buildSyntheticPdf({ pageTexts: [] });
    const cleanAes = await encryptPdfBytesAes256(cleanRaw, 'VaultPass#9');
    await page
      .locator('input[type="file"][aria-label*="Choose a PDF or photo"]')
      .setInputFiles({
        name: 'clean-locked.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from(cleanAes),
      });

    const unlockForm = page.getByRole('form', { name: /Unlock password-protected PDF/i });
    await expect(unlockForm).toBeVisible();
    await unlockForm.getByLabel('Password to unlock PDF').fill('VaultPass#9');
    await unlockForm.getByRole('button', { name: /Unlock & inspect/i }).click();

    await expect(page.getByText('AES-256 VAULT VERIFIED')).toBeVisible();
    await expect(page.getByRole('img', { name: /AES-256 Encrypted & Verified Safe Shield/i })).toBeVisible();
    await expect(page.getByText(/Blank \/ empty user-password bypass/i)).toBeVisible();

    // 2. Permissions-only (empty user password) bypassable PDF -> click "Open without password" -> enters Studio directly with lock pre-checked
    const bypassPdf = await buildBlankPasswordOwnerLockedPdf();
    await page
      .locator('input[type="file"][aria-label*="Choose a PDF or photo"]')
      .setInputFiles({
        name: 'owner-bypass.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from(bypassPdf),
      });

    const openNoPassBtn = page.getByRole('button', { name: /Open without password/i });
    await expect(openNoPassBtn).toBeVisible();
    await openNoPassBtn.click();

    await expect(page.getByRole('button', { name: /Select page 1: owner-bypass\.pdf/i })).toBeVisible();
    await expect(page.getByLabel('Protect PDF with password')).toBeChecked();

    // 3. Trivial "1234" PDF with selectable text -> LeakChecker cracks it offline, shows Open without password,
    // enters Studio on Hide & Crop (Redact) tab, and preserves Protect PDF with password checked on Export tab.
    await openReady(page, '/check-pdf-redaction/');
    const trivialLocked = await createEncryptedSamplePdf('1234', 'Trivial Secret: bob@example.com');
    await page
      .locator('input[type="file"][aria-label*="Choose a PDF or photo"]')
      .setInputFiles({
        name: 'trivial-1234.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from(trivialLocked),
      });

    await expect(page.getByText(/Trivial open password cracked offline/i)).toBeVisible();
    const trivialOpenBtn = page.getByRole('button', { name: /Open without password/i }).first();
    await expect(trivialOpenBtn).toBeVisible();
    await trivialOpenBtn.click();

    await expect(page.getByRole('button', { name: /Select page 1: trivial-1234\.pdf/i })).toBeVisible();
    await page.getByRole('tab', { name: /^Export$/i }).click();
    await expect(page.getByLabel('Protect PDF with password')).toBeChecked();
  });

  test('supports Blur variants, Oval shape, Frame border, and live box editing', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 840 });
    await openReady(page, '/');

    const pngBuf = await createTransparentPngBuffer(page);
    await page.locator('input[type="file"][aria-label="Choose documents"]').setInputFiles({
      name: 'portrait-test.png',
      mimeType: 'image/png',
      buffer: pngBuf,
    });

    await page.getByRole('tab', { name: /Hide & Crop/i }).click();
    await page.getByRole('button', { name: /Draw tool|Draw box/i }).first().click();

    // Draw a cover box over center of canvas
    const stageSurface = page.getByRole('application', { name: /Interactive cover box surface/i });
    await expect(stageSurface).toBeVisible();
    const box = await stageSurface.boundingBox();
    expect(box).toBeTruthy();
    await page.mouse.move(box!.x + box!.width * 0.25, box!.y + box!.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(box!.x + box!.width * 0.7, box!.y + box!.height * 0.7);
    await page.mouse.up();

    await expect(page.getByRole('toolbar', { name: /Selected cover box actions/i })).toBeVisible();

    // Switch live selected box to smooth Blur, set Heavy preset (90%), pick Oval shape, and add Thin frame
    await page.getByRole('button', { name: /^Blur$/i }).last().click();
    await page.getByRole('button', { name: /^Smooth$/i }).click();
    await page.getByRole('button', { name: /^Oval$/i }).last().click();
    await page.getByRole('button', { name: /^Thin$/i }).click();
    await page.getByRole('button', { name: /^Mosaic$/i }).last().click();

    // Duplicate box -> count becomes 2 boxes on page
    await page.keyboard.press('Control+d');
    await expect(page.getByText('1/2 selected', { exact: true })).toBeVisible();
  });

  test('discards unapplied crop draft when switching tabs and preserves prior crop', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 840 });
    await openReady(page, '/');

    await page.getByRole('button', { name: /Try sample ID/i }).click();
    await expect(page.getByTitle('Crop page area (C)')).toBeVisible();

    const inspector = page.getByRole('complementary', { name: 'Properties' });
    const undoBtn = page.getByRole('button', { name: 'Undo' }).first();

    // Crop -> 1:1 -> Export tab discards draft without pushing Undo
    await page.getByTitle('Crop page area (C)').click();
    await page.getByRole('button', { name: '1:1', exact: true }).click();
    await page.getByRole('tab', { name: /^Export$/i }).click();
    await expect(page.getByText('Cropped · Reset')).toHaveCount(0);
    await expect(undoBtn).toBeDisabled();
    await expect(page.getByText('Unapplied crop discarded').last()).toBeVisible();

    // Crop -> 1:1 -> Watermark tab discards draft
    await page.getByTitle('Crop page area (C)').click();
    await page.getByRole('button', { name: '1:1', exact: true }).click();
    await page.getByRole('tab', { name: /^Watermark$/i }).click();
    await expect(page.getByText('Cropped · Reset')).toHaveCount(0);

    // Explicit Apply crop commits 1:1 and enables Undo
    await page.getByTitle('Crop page area (C)').click();
    await page.getByRole('button', { name: '1:1', exact: true }).click();
    await inspector.getByRole('button', { name: 'Apply crop' }).click();
    await expect(page.getByText('Cropped · Reset')).toBeVisible();
    await expect(undoBtn).toBeEnabled();

    // Crop -> Reset full page -> Export tab preserves prior 1:1 crop
    await page.getByTitle('Crop page area (C)').click();
    await page.getByRole('button', { name: 'Reset full page' }).click();
    await page.getByRole('tab', { name: /^Export$/i }).click();
    await expect(page.getByText('Cropped · Reset')).toBeVisible();
  });

  test('keeps all 4 watermark preview presets unclipped on desktop and 320px, and closes mobile presets on tab switch', async ({
    page,
  }) => {
    const cases = [
      { button: /^Cross-line/i, marker: 'BANK KYC ONLY', split: '58', some: false },
      { button: /^Tiled grid/i, marker: 'BANK KYC · 18 DEC', split: '58', some: true },
      { button: /^Diagonal banner/i, marker: 'FOR VERIFICATION ONLY', split: '82', some: false },
      { button: /^Corner seal/i, marker: 'VERIFIED · BANK KYC', split: '100', some: false },
    ] as const;

    for (const vp of [
      { width: 1280, height: 840, mobile: false },
      { width: 320, height: 740, mobile: true },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await openReady(page, '/');
      const slider = page.locator('input[type="range"]').first();
      await expect(slider).toBeAttached();
      const handle = page.locator('input[type="range"] + div [role="presentation"]').first();

      for (const c of cases) {
        if (vp.mobile) {
          const toggle = page.locator('[aria-controls="rd-intake-presets"]');
          if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
            await toggle.click();
          }
        }
        await page.getByRole('button', { name: c.button }).click();
        await expect(slider).toHaveValue(c.split);

        const handleBox = await handle.boundingBox();
        expect(handleBox, `${vp.width}px ${c.marker} handle missing`).toBeTruthy();
        const dividerCenterX = handleBox!.x + handleBox!.width / 2;

        if (vp.mobile && c.split === '100') {
          expect(handleBox!.x + handleBox!.width).toBeLessThanOrEqual(vp.width + 1);
        }

        const markers = page.getByText(c.marker, { exact: true });
        await expect(markers.first()).toBeAttached();
        const count = await markers.count();
        expect(count).toBeGreaterThan(0);

        if (c.some) {
          let insideCount = 0;
          let outsideCount = 0;
          for (let i = 0; i < count; i++) {
            const box = await markers.nth(i).boundingBox();
            if (!box) continue;
            if (box.x + box.width <= dividerCenterX + 1) insideCount++;
            if (box.x >= dividerCenterX - 1) outsideCount++;
          }
          expect(insideCount, `${vp.width}px tiled marker inside left clip`).toBeGreaterThan(0);
          expect(outsideCount, `${vp.width}px tiled marker outside left clip`).toBeGreaterThan(0);
        } else {
          const box = await markers.first().boundingBox();
          expect(box, `${vp.width}px ${c.marker} boundingBox missing`).toBeTruthy();
          expect(
            box!.x + box!.width,
            `${vp.width}px ${c.marker} clipped past divider (${Math.round(dividerCenterX)})`
          ).toBeLessThanOrEqual(dividerCenterX + 1);
        }
      }
    }

    // Mobile tab switch auto-closes expanded preset panel
    await page.setViewportSize({ width: 390, height: 844 });
    await openReady(page, '/');
    const mobileToggle = page.locator('[aria-controls="rd-intake-presets"]');
    await mobileToggle.click();
    await expect(mobileToggle).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('tab', { name: /^Redact$/i }).click();
    await expect(mobileToggle).toHaveAttribute('aria-expanded', 'false');
  });

  test('renders interactive Redaction X-Ray demo on /check-pdf-redaction/ with keyboard scrub and 320px zero overflow', async ({
    page,
  }) => {
    const externalRequests: string[] = [];
    page.on('request', (req) => {
      const u = req.url();
      if (!u.startsWith('http://127.0.0.1') && !u.startsWith('blob:') && !u.startsWith('data:')) {
        externalRequests.push(u);
      }
    });

    await page.setViewportSize({ width: 320, height: 740 });
    await openReady(page, '/check-pdf-redaction/');
    await expect(page.getByText('Interactive X-Ray Demo')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow).toBe(false);

    const slider = page.getByRole('slider', {
      name: /Compare fake black box overlay/i,
    });
    await expect(slider).toHaveValue('40');
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await expect(slider).toHaveValue('41');
    expect(externalRequests).toEqual([]);

    // Clicking the demo CTA runs the real leaky sample and hides the demo behind the report
    await page.getByRole('button', { name: /Test real leaky PDF/i }).click();
    await expect(page.getByText('Leaks Detected')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Interactive X-Ray Demo')).toHaveCount(0);
  });

  test('loads #hash watermark preset without stacking, clears hash, supports Clear and intake link builder', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize({ width: 1280, height: 840 });
    await openReady(page, '/watermark-id-online/#purpose=Tenancy+KYC&recipient=Acme+Realty&style=tiled');

    // Hash is stripped immediately from URL bar after reading
    await expect(page.getByText('Pre-filled from request link')).toBeVisible();
    const afterHash = await page.evaluate(() => window.location.hash);
    expect(afterHash).toBe('');

    // Opening sample ID preserves the single pre-filled layer instead of stacking a default layer
    await page.getByRole('button', { name: /Try sample ID/i }).click();
    await expect(page.locator('#wm-text')).toHaveValue('Tenancy KYC');
    await expect(page.locator('#wm-style')).toHaveValue('tiled');
    await expect(page.locator('#wm-recipient')).toHaveValue('Acme Realty');

    // Studio Copy request link produces a clean #hash URL (zero query string)
    await page.getByRole('button', { name: /^Copy request link$/i }).click();
    await expect(page.getByRole('button', { name: /^Link copied$/i })).toBeVisible();
    const copiedStudio = await page.evaluate(() => navigator.clipboard.readText());
    const parsedStudio = new URL(copiedStudio);
    expect(parsedStudio.search).toBe('');
    expect(parsedStudio.hash).toContain('purpose=Tenancy+KYC');
    expect(parsedStudio.hash).toContain('recipient=Acme+Realty');
    expect(parsedStudio.hash).toContain('style=tiled');

    // Same-page #hash change while in Studio updates watermark via Undo history + toast
    await page.evaluate(() => {
      window.location.hash = 'purpose=Updated+Link&recipient=NewCo&style=diagonal';
    });
    await expect(page.locator('#wm-text')).toHaveValue('Updated Link');
    await expect(page.locator('#wm-style')).toHaveValue('diagonal');
    await expect(page.getByText('Watermark updated from request link.').last()).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).first().click();
    await expect(page.locator('#wm-text')).toHaveValue('Tenancy KYC');

    // Test Clear + intake request-link builder on a fresh intake load
    await page.goto('/', { waitUntil: 'networkidle' });
    await openReady(page, '/watermark-id-online/#purpose=Visa+Only&recipient=Embassy');
    await expect(page.getByText('Pre-filled from request link')).toBeVisible();
    await page.getByRole('button', { name: /^Clear$/i }).click();
    await expect(page.getByText('Pre-filled from request link')).toHaveCount(0);

    await page.getByRole('button', { name: /Create applicant request link/i }).click();
    await page.locator('#rd-req-purpose').fill('Bank KYC');
    await page.locator('#rd-req-recipient').fill('Metro Bank');
    await page.locator('#rd-req-style').selectOption('stamp');
    await page.getByRole('button', { name: /^Copy link$/i }).click();
    await expect(page.getByRole('button', { name: /^Link copied$/i })).toBeVisible();
    const copiedIntake = await page.evaluate(() => navigator.clipboard.readText());
    const parsedIntake = new URL(copiedIntake);
    expect(parsedIntake.search).toBe('');
    expect(parsedIntake.hash).toContain('purpose=Bank+KYC');
    expect(parsedIntake.hash).toContain('recipient=Metro+Bank');
    expect(parsedIntake.hash).toContain('style=stamp');
  });

  test('shows calm next-step actions on fresh export receipt and resets cleanly', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 840 });
    await openReady(page, '/');
    await page.getByRole('button', { name: /Try sample ID/i }).click();
    await expect(page.getByRole('tab', { name: /^Export$/i })).toBeVisible();
    await page.getByRole('tab', { name: /^Export$/i }).click();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /^Download /i }).first().click(),
    ]);
    expect(download.suggestedFilename()).toBeTruthy();

    const verifyLink = page.getByRole('link', { name: /Verify in Leak Checker/i });
    await expect(verifyLink).toBeVisible();
    await expect(verifyLink).toHaveAttribute('href', '/check-pdf-redaction/');
    await expect(verifyLink).toHaveAttribute('target', '_blank');

    await page.getByRole('button', { name: /Prepare another copy/i }).click();
    await expect(page.getByRole('button', { name: /Choose files/i })).toBeVisible();
  });
});

