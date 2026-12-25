import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { EXPORTING_COPY } from '../src/copy/exporting';
import { formatBlockedBundleReason, inferMimeFromFilename } from '../src/lib/exporter';
import type { PerFileExportSummary } from '../src/lib/types';

function extractEarlyHashScript(): string {
  const layout = readFileSync('src/layouts/BaseLayout.astro', 'utf8');
  const marker = 'window.__rdPendingPresetHash';
  const idx = layout.indexOf(marker);
  expect(idx).toBeGreaterThan(-1);
  const start = layout.lastIndexOf('<script is:inline>', idx);
  const end = layout.indexOf('</script>', idx);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return layout.slice(start + '<script is:inline>'.length, end);
}

function runEarlyHashScript(hash: string) {
  const code = extractEarlyHashScript();
  const replaced: string[] = [];
  const win: {
    location: { hash: string; pathname: string; search: string };
    history: { replaceState: (_s: unknown, _t: string, url: string) => void };
    __rdPendingPresetHash?: string;
  } = {
    location: { hash, pathname: '/watermark-id-online/', search: '?utm_source=test' },
    history: {
      replaceState: (_s, _t, url) => {
        replaced.push(url);
        win.location.hash = '';
      },
    },
  };
  runInNewContext(code, { window: win, URLSearchParams });
  return { win, replaced };
}

describe('BaseLayout early hash preset strip', () => {
  it.each([
    '#purpose=KYC',
    '#recipient=Acme',
    '#%70urpose=KYC&style=tiled',
    '#purpose=Tenancy+Check&recipient=Acme+Realty',
    '#style=stamp&recipient=HR',
  ])('captures and strips preset hash %s before async scripts run', (hash) => {
    const { win, replaced } = runEarlyHashScript(hash);
    expect(win.__rdPendingPresetHash).toBe(hash);
    expect(win.location.hash).toBe('');
    expect(replaced).toEqual(['/watermark-id-online/?utm_source=test']);
  });

  it.each([
    '',
    '#',
    '#faq',
    '#main-content',
    '#style=tiled',
    '#Style=dark',
    '#Purpose=KYC',
    '#purpose=%20%20',
    '#recipient=',
  ])('leaves non-preset hash %j untouched', (hash) => {
    const { win, replaced } = runEarlyHashScript(hash);
    expect(win.__rdPendingPresetHash).toBeUndefined();
    expect(win.location.hash).toBe(hash);
    expect(replaced).toEqual([]);
  });
});

describe('per-document blocked bundle helpers', () => {
  it('infers fallback MIME types from exported filenames', () => {
    expect(inferMimeFromFilename('pack.zip')).toBe('application/zip');
    expect(inferMimeFromFilename('SCAN.PNG')).toBe('image/png');
    expect(inferMimeFromFilename('front.jpg')).toBe('image/jpeg');
    expect(inferMimeFromFilename('back.JPEG')).toBe('image/jpeg');
    expect(inferMimeFromFilename('01-doc.pdf')).toBe('application/pdf');
    expect(inferMimeFromFilename('01-doc.bin')).toBe('application/pdf');
  });

  it('formats blocked bundle reasons across verification failure, over-budget, and clean files', () => {
    const clean: PerFileExportSummary = {
      filename: '01-clean.pdf',
      bytes: 120_000,
      overBudget: false,
      verificationPassed: true,
    };
    expect(formatBlockedBundleReason([clean], 500_000)).toBe('');

    const failing: PerFileExportSummary = {
      filename: '02-leaky.pdf',
      bytes: 250_000,
      overBudget: false,
      verificationPassed: false,
      failureReason: '02-leaky.pdf still contains 5 copyable character(s).',
    };
    expect(formatBlockedBundleReason([clean, failing], 500_000)).toBe(
      EXPORTING_COPY.failed.bundleSafetyFlag(failing.filename, failing.failureReason!)
    );

    const noReason: PerFileExportSummary = {
      filename: '03-flag.pdf',
      bytes: 100_000,
      overBudget: false,
      verificationPassed: false,
    };
    expect(formatBlockedBundleReason([noReason], null)).toBe(
      EXPORTING_COPY.failed.bundleSafetyFlag(noReason.filename, EXPORTING_COPY.failed.bundleSafetyDefault)
    );

    const over: PerFileExportSummary = {
      filename: '04-big.pdf',
      bytes: 612_000,
      overBudget: true,
      verificationPassed: true,
    };
    const combined = formatBlockedBundleReason([failing, over], 500_000);
    expect(combined).toContain(failing.failureReason!);
    expect(combined).toContain(EXPORTING_COPY.failed.bundleOverLimit('04-big.pdf', 612, 500));
  });
});
