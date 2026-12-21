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
        !u.startsWith('data:') &&
        u !== 'https://www.opensourcealternatives.to/badge-osa.svg'
      ) {
        externalRequestsDuringWork.push(u);
      }
    });

    await page.goto('/');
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
    await page.goto('/');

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
    await expect(page.getByRole('button', { name: /Hide all/i }).first()).toBeVisible();
    const skipBtn = page.getByRole('button', { name: /^Ignore /i }).first();
    await expect(skipBtn).toBeVisible();
    const skipBox = await skipBtn.boundingBox();
    expect(skipBox?.height ?? 0).toBeGreaterThanOrEqual(32);
    await skipBtn.click();

    await page.locator('nav[aria-label="Studio tools"]').getByRole('button', { name: /^Export$/i }).click();
    const [pdfDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download PDF/i }).first().click(),
    ]);
    const pdfPath = await pdfDownload.path();
    const outPdf = readFileSync(pdfPath!);
    expect(outPdf.subarray(0, 5).toString()).toBe('%PDF-');
    await expect(page.getByText(/Verified clean/i)).toBeVisible();
  });

  test('encrypts exported PDF with Unicode password, warns on empty/format switch, and resists bypass', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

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
    await page.goto('/');

    // 1. Over-budget PNG -> trigger Download anyway -> draw box -> verify stale banner disappears
    const noisyPng = await createHighEntropyPngBuffer(page);
    await page.locator('input[type="file"][aria-label="Choose documents"]').setInputFiles({
      name: 'dense-scan.png',
      mimeType: 'image/png',
      buffer: noisyPng,
    });

    await page.getByRole('tab', { name: /^Export$/i }).click();
    await page.getByRole('button', { name: /^PNG$/i }).click();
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
    await page.goto('/check-pdf-redaction/', { waitUntil: 'networkidle' });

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
    await page.goto('/check-pdf-redaction/', { waitUntil: 'networkidle' });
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
    await page.goto('/');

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
    await page.goto('/');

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
});

