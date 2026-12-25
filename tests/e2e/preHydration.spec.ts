import { expect, test } from '@playwright/test';
import { buildSyntheticPdf } from '../helpers/fixtures';

async function deferAstroScripts(page: import('@playwright/test').Page) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/_astro/*.js', async (route) => {
    await gate;
    await route.continue();
  });
  return () => release();
}

async function createNoisyPngBuffer(page: import('@playwright/test').Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 480;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(c.width, c.height);
    let seed = 4242;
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

test.describe('Pre-hydration capture, early hash strip & per-document pause', () => {
  test('strips preset hash before bundled JS executes, then applies preset and clears global', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        (window as Window & { __testHashAtDcl?: string; __testPendingAtDcl?: string }).__testHashAtDcl =
          window.location.hash;
        (window as Window & { __testPendingAtDcl?: string }).__testPendingAtDcl = (
          window as Window & { __rdPendingPresetHash?: string }
        ).__rdPendingPresetHash;
      });
    });

    const releaseJs = await deferAstroScripts(page);
    await page.goto('/#purpose=TENANCY+ONLY&recipient=Acme+Realty&style=tiled', {
      waitUntil: 'domcontentloaded',
    });

    const atDcl = await page.evaluate(() => {
      const w = window as Window & { __testHashAtDcl?: string; __testPendingAtDcl?: string };
      return {
        hashNow: window.location.hash,
        hashAtDcl: w.__testHashAtDcl,
        pendingAtDcl: w.__testPendingAtDcl,
      };
    });
    expect(atDcl.hashAtDcl).toBe('');
    expect(atDcl.hashNow).toBe('');
    expect(atDcl.pendingAtDcl).toBe('#purpose=TENANCY+ONLY&recipient=Acme+Realty&style=tiled');

    releaseJs();
    await expect(page.getByText(/Pre-filled from request link/i)).toBeVisible({ timeout: 15_000 });

    const remainingGlobal = await page.evaluate(
      () => (window as Window & { __rdPendingPresetHash?: string }).__rdPendingPresetHash
    );
    expect(remainingGlobal).toBeUndefined();
  });

  test('preserves normal anchor hashes on guides and studio routes', async ({ page }) => {
    await page.goto('/guides/#faq', { waitUntil: 'domcontentloaded' });
    expect(await page.evaluate(() => window.location.hash)).toBe('#faq');

    await page.goto('/#main-content', { waitUntil: 'domcontentloaded' });
    expect(await page.evaluate(() => window.location.hash)).toBe('#main-content');
  });

  test('preserves pre-hydration file selection 5/5 times on Workspace', async ({ page }) => {
    const pdfBytes = Buffer.from(await buildSyntheticPdf({ pageTexts: ['Pre-hydration Workspace PDF'] }));

    for (let i = 0; i < 5; i += 1) {
      const releaseJs = await deferAstroScripts(page);
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('astro-island[ssr]')).toHaveCount(1);

      await page.locator('input[data-rd-file-input="workspace"]').setInputFiles({
        name: `early-ws-${i}.pdf`,
        mimeType: 'application/pdf',
        buffer: pdfBytes,
      });

      releaseJs();
      await expect(page.locator('astro-island[ssr]')).toHaveCount(0, { timeout: 15_000 });
      await expect(page.locator('canvas').first()).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText(`early-ws-${i}.pdf`).first()).toBeAttached({ timeout: 15_000 });
      await page.unroute('**/_astro/*.js');
    }
  });

  test('preserves pre-hydration file selection 5/5 times on LeakChecker', async ({ page }) => {
    const pdfBytes = Buffer.from(await buildSyntheticPdf({ pageTexts: ['Leak check secret@example.com'] }));

    for (let i = 0; i < 5; i += 1) {
      const releaseJs = await deferAstroScripts(page);
      await page.goto('/check-pdf-redaction/', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('astro-island[ssr]')).toHaveCount(1);

      await page.locator('input[data-rd-file-input="leak-check"]').setInputFiles({
        name: `early-lc-${i}.pdf`,
        mimeType: 'application/pdf',
        buffer: pdfBytes,
      });

      releaseJs();
      await expect(page.locator('astro-island[ssr]')).toHaveCount(0, { timeout: 15_000 });
      await expect(page.getByText(/early-lc-/i).first()).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText(/Selectable text layer found/i)).toBeVisible({ timeout: 15_000 });
      await page.unroute('**/_astro/*.js');
    }
  });

  test('applies both early hash preset and early file selection together', async ({ page }) => {
    const pdfBytes = Buffer.from(await buildSyntheticPdf({ pageTexts: ['Combined preset + file'] }));
    const releaseJs = await deferAstroScripts(page);

    await page.goto('/#purpose=BANK+KYC&recipient=North+Bank', { waitUntil: 'domcontentloaded' });
    expect(await page.evaluate(() => window.location.hash)).toBe('');

    await page.locator('input[data-rd-file-input="workspace"]').setInputFiles({
      name: 'combined.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBytes,
    });

    releaseJs();
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByLabel('Watermark text')).toHaveValue('BANK KYC');
    await expect(page.getByRole('textbox', { name: 'Recipient' })).toHaveValue('North Bank');
  });

  test('prefers pre-hydration user file over pre-hydration sample click', async ({ page }) => {
    const pdfBytes = Buffer.from(await buildSyntheticPdf({ pageTexts: ['Real user doc'] }));
    const releaseJs = await deferAstroScripts(page);

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.locator('[data-rd-sample-trigger="dropzone"]').click();
    await page.locator('input[data-rd-file-input="workspace"]').setInputFiles({
      name: 'real-user.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBytes,
    });

    releaseJs();
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0, { timeout: 15_000 });
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('real-user.pdf').first()).toBeAttached({ timeout: 15_000 });
    await expect(page.getByText('sample-mock-id.png')).toHaveCount(0);
  });

  test('pauses per-document export when a split file exceeds target cap, supports Escape and Download anyway', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 840 });
    await page.goto('/');
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0, { timeout: 15_000 });

    const pngBuf = await createNoisyPngBuffer(page);
    await page.locator('input[data-rd-file-input="workspace"]').setInputFiles([
      { name: 'doc-a.png', mimeType: 'image/png', buffer: pngBuf },
      { name: 'doc-b.png', mimeType: 'image/png', buffer: pngBuf },
    ]);
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('doc-b.png').first()).toBeAttached({ timeout: 15_000 });

    await page.getByRole('tab', { name: /^Export$/i }).click();
    await page.getByRole('button', { name: /^Per document$/i }).click();
    await page.getByRole('button', { name: /^Cap size$/i }).click();
    await page.locator('#custom-kb').fill('15');
    await page.locator('#custom-kb').blur();

    await page.locator('aside[aria-label="Properties"]').getByRole('button', { name: /^Download /i }).click();

    const alertBanner = page.getByRole('alert').filter({ hasText: /Safety check paused download/i }).first();
    await expect(alertBanner).toBeVisible({ timeout: 25_000 });
    await expect(alertBanner).toContainText(/doc-a|doc-b/i);
    await expect(alertBanner).toContainText(/15 KB/i);

    // Receipt must not appear while paused.
    await expect(page.getByText(/Files ready \(2\):/i)).toHaveCount(0);

    // Escape dismisses cleanly via clearPendingExport().
    await page.keyboard.press('Escape');
    await expect(alertBanner).toHaveCount(0);

    // Trigger again and explicitly choose Download anyway.
    await page.locator('aside[aria-label="Properties"]').getByRole('button', { name: /^Download /i }).click();
    await expect(alertBanner).toBeVisible({ timeout: 25_000 });
    await alertBanner.getByRole('button', { name: /^Download anyway$/i }).click();
    await expect(page.getByText(/Files ready \(2\):/i)).toBeVisible({ timeout: 15_000 });
  });

  test('seals and unseals password-protected per-document blocked export without double-click error', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 840 });
    await page.goto('/');
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0, { timeout: 15_000 });

    const pngBuf = await createNoisyPngBuffer(page);
    await page.locator('input[data-rd-file-input="workspace"]').setInputFiles([
      { name: 'doc-a.png', mimeType: 'image/png', buffer: pngBuf },
      { name: 'doc-b.png', mimeType: 'image/png', buffer: pngBuf },
    ]);
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('doc-b.png').first()).toBeAttached({ timeout: 15_000 });

    await page.getByRole('tab', { name: /^Export$/i }).click();
    await page.getByRole('button', { name: /^PDF$/i }).click();
    await page.getByLabel('Protect PDF with password').check();
    await page.getByLabel('PDF export password').fill('Pass-1234');
    await page.getByRole('button', { name: /^Per document$/i }).click();
    await page.getByRole('button', { name: /^Cap size$/i }).click();
    await page.locator('#custom-kb').fill('15');
    await page.locator('#custom-kb').blur();

    await page.locator('aside[aria-label="Properties"]').getByRole('button', { name: /^Download /i }).click();

    const alertBanner = page.getByRole('alert').filter({ hasText: /Safety check paused download/i }).first();
    await expect(alertBanner).toBeVisible({ timeout: 30_000 });

    // Fire two synchronous clicks in the same tick so both contend on unsealInFlightRef.
    await alertBanner.getByRole('button', { name: /^Download anyway$/i }).evaluate((el) => {
      const btn = el as HTMLButtonElement;
      btn.click();
      btn.click();
    });

    await expect(page.getByText(/Files ready \(2\):/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Unable to unseal/i)).toHaveCount(0);
  });
});
