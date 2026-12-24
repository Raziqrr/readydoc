import { describe, expect, it, vi } from 'vitest';
import {
  ensureScans,
  evaluatePreExport,
  failedPreExportReport,
  PRE_EXPORT_FINDING,
  PRE_EXPORT_SEVERITY,
} from '../src/lib/preExportCheck';
import { describePageWarning } from '../src/lib/preExportCopy';
import type { PiiMatch, PiiPageScanResult } from '../src/lib/pii/types';
import type { DocumentPage, RedactionBox } from '../src/lib/types';

const MATCH: PiiMatch = {
  id: 'm1',
  category: 'card',
  label: 'Card number',
  maskedPreview: '•••• 1111',
  rawRect: { x: 0.2, y: 0.3, width: 0.4, height: 0.05 },
};

function box(partial: Partial<RedactionBox> & Pick<RedactionBox, 'x' | 'y' | 'width' | 'height'>): RedactionBox {
  return { id: `b-${Math.random()}`, mode: 'solid-black', ...partial };
}

function page(id: string, overrides: Partial<DocumentPage> = {}): DocumentPage {
  return {
    id,
    sourceName: 'f.pdf',
    sourceType: 'pdf',
    sourceBlob: new Blob(['x']),
    pdfPageNumber: 1,
    width: 600,
    height: 800,
    thumbnailUrl: '',
    prep: { rotation: 0, crop: null },
    redactions: [],
    applyWatermark: true,
    ...overrides,
  };
}

function scan(matches: PiiMatch[] = [MATCH], extra: Partial<PiiPageScanResult> = {}): PiiPageScanResult {
  return { hasTextLayer: true, textItemCount: 5, matches, ...extra };
}

const NONE = new Set<string>();
const kinds = (report: ReturnType<typeof evaluatePreExport>) => report.findings.map((f) => f.kind);

describe('evaluatePreExport', () => {
  it('passes a page whose detected secret is fully covered by a solid box', () => {
    const p = page('p1', { redactions: [box({ x: 0.15, y: 0.25, width: 0.5, height: 0.15 })] });
    const report = evaluatePreExport({ pages: [p], scansByPage: { p1: scan() }, ignoredIds: NONE });
    expect(report.passed).toBe(true);
    expect(report.findings).toEqual([]);
    expect(report.checkedPages).toBe(1);
  });

  it('blocks a secret with no box over it', () => {
    const report = evaluatePreExport({ pages: [page('p1')], scansByPage: { p1: scan() }, ignoredIds: NONE });
    expect(report.passed).toBe(false);
    expect(kinds(report)).toEqual([PRE_EXPORT_FINDING.UNCOVERED]);
    expect(report.findings[0]).toMatchObject({ pageNumber: 1, maskedPreview: '•••• 1111', coverage: 0 });
  });

  it('blocks a secret that a hand-drawn box only partly covers', () => {
    const p = page('p1', { redactions: [box({ x: 0.2, y: 0.3, width: 0.2, height: 0.05 })] });
    const report = evaluatePreExport({ pages: [p], scansByPage: { p1: scan() }, ignoredIds: NONE });
    expect(kinds(report)).toEqual([PRE_EXPORT_FINDING.PARTIAL]);
    expect(report.findings[0].coverage).toBeCloseTo(0.5, 5);
  });

  it('counts two adjacent boxes as full coverage', () => {
    const p = page('p1', {
      redactions: [
        box({ x: 0.2, y: 0.3, width: 0.2, height: 0.05 }),
        box({ x: 0.4, y: 0.3, width: 0.2, height: 0.05 }),
      ],
    });
    expect(evaluatePreExport({ pages: [p], scansByPage: { p1: scan() }, ignoredIds: NONE }).passed).toBe(true);
  });

  it('flags Pixelate/Blur coverage as reversible, but accepts it next to a solid box', () => {
    const weak = box({ x: 0.2, y: 0.3, width: 0.4, height: 0.05, mode: 'pixelate' });
    const onlyWeak = evaluatePreExport({
      pages: [page('p1', { redactions: [weak] })],
      scansByPage: { p1: scan() },
      ignoredIds: NONE,
    });
    expect(kinds(onlyWeak)).toEqual([PRE_EXPORT_FINDING.WEAK_MODE]);

    const withSolid = evaluatePreExport({
      pages: [page('p1', { redactions: [weak, box({ x: 0.2, y: 0.3, width: 0.4, height: 0.05 })] })],
      scansByPage: { p1: scan() },
      ignoredIds: NONE,
    });
    expect(withSolid.passed).toBe(true);
  });

  it('does not count the corners of an oval box as covered', () => {
    const oval = box({ x: 0.2, y: 0.3, width: 0.4, height: 0.05, shape: 'oval' });
    const report = evaluatePreExport({
      pages: [page('p1', { redactions: [oval] })],
      scansByPage: { p1: scan() },
      ignoredIds: NONE,
    });
    expect(kinds(report)).toEqual([PRE_EXPORT_FINDING.PARTIAL]);
  });

  it('lists dismissed secrets as acknowledged without blocking', () => {
    const report = evaluatePreExport({
      pages: [page('p1')],
      scansByPage: { p1: scan() },
      ignoredIds: new Set(['m1']),
    });
    expect(report.passed).toBe(true);
    expect(kinds(report)).toEqual([PRE_EXPORT_FINDING.ACKNOWLEDGED]);
  });

  it('judges coverage in the rotated and cropped page the user exports', () => {
    const rotated = page('p1', {
      prep: { rotation: 90, crop: null },
      // raw (0.2,0.3,0.4,0.05) rotated 90deg lands at x=1-0.35=0.65, y=0.2, w=0.05, h=0.4
      redactions: [box({ x: 0.6, y: 0.15, width: 0.15, height: 0.5 })],
    });
    expect(evaluatePreExport({ pages: [rotated], scansByPage: { p1: scan() }, ignoredIds: NONE }).passed).toBe(true);

    const cropped = page('p1', { prep: { rotation: 0, crop: { x: 0, y: 0.6, width: 1, height: 0.4 } } });
    const report = evaluatePreExport({ pages: [cropped], scansByPage: { p1: scan() }, ignoredIds: NONE });
    expect(report.passed).toBe(true); // the secret is cropped away and never exported
  });

  it('fails closed on a PDF page that was never scanned', () => {
    const report = evaluatePreExport({ pages: [page('p1')], scansByPage: {}, ignoredIds: NONE });
    expect(report.passed).toBe(false);
    expect(kinds(report)).toEqual([PRE_EXPORT_FINDING.UNSCANNED]);
    expect(report.checkedPages).toBe(0);
  });

  it('warns, without blocking, about pages with no readable text and about truncated scans', () => {
    const image = page('img', { sourceType: 'image' });
    const flatPdf = page('flat');
    const truncated = page('long');
    const report = evaluatePreExport({
      pages: [image, flatPdf, truncated],
      scansByPage: {
        flat: scan([], { hasTextLayer: false, textItemCount: 0 }),
        long: scan([], { truncated: true }),
      },
      ignoredIds: NONE,
    });
    expect(report.passed).toBe(true);
    expect(kinds(report)).toEqual([
      PRE_EXPORT_FINDING.NO_TEXT_LAYER,
      PRE_EXPORT_FINDING.NO_TEXT_LAYER,
      PRE_EXPORT_FINDING.SCAN_TRUNCATED,
    ]);
    expect(report.warningCount).toBe(3);
    expect(report.findings.every((f) => f.severity === PRE_EXPORT_SEVERITY.WARNING)).toBe(true);
  });

  it('reports annotation text as informational and does not call a form-only page text-less', () => {
    const report = evaluatePreExport({
      pages: [page('p1')],
      scansByPage: { p1: scan([], { hasTextLayer: false, textItemCount: 0, annotationTextCount: 2 }) },
      ignoredIds: NONE,
    });
    expect(kinds(report)).toEqual([PRE_EXPORT_FINDING.ANNOTATION_CONTENT]);
    expect(report.findings[0].count).toBe(2);
    expect(report.passed).toBe(true);
  });

  it('still warns about a scan that also has a form field', () => {
    const report = evaluatePreExport({
      pages: [page('p1')],
      scansByPage: {
        p1: scan([], { hasTextLayer: false, textItemCount: 0, annotationTextCount: 1, hasPicture: true }),
      },
      ignoredIds: NONE,
    });
    expect(kinds(report)).toContain(PRE_EXPORT_FINDING.NO_TEXT_LAYER);
  });

  it('never carries raw secret text in a finding', () => {
    const report = evaluatePreExport({ pages: [page('p1')], scansByPage: { p1: scan() }, ignoredIds: NONE });
    expect(JSON.stringify(report)).not.toMatch(/4111/);
  });
});

describe('evaluatePreExport judges the glyphs, not the padded box', () => {
  const PADDED: PiiMatch = {
    ...MATCH,
    parts: [{ box: MATCH.rawRect, glyphs: { x: 0.22, y: 0.31, width: 0.36, height: 0.03 } }],
  };
  const check = (match: PiiMatch, redactions: RedactionBox[], ignoredIds: ReadonlySet<string> = NONE) =>
    evaluatePreExport({ pages: [page('p1', { redactions })], scansByPage: { p1: scan([match]) }, ignoredIds });

  it('passes a tight hand-drawn box that hides every glyph', () => {
    expect(check(PADDED, [box({ x: 0.22, y: 0.31, width: 0.36, height: 0.03 })]).findings).toEqual([]);
  });

  it('blocks a box that leaves one digit of sixteen readable', () => {
    const report = check(PADDED, [box({ x: 0.22, y: 0.31, width: (0.36 * 15) / 16, height: 0.03 })]);
    expect(kinds(report)).toEqual([PRE_EXPORT_FINDING.PARTIAL]);
  });

  const WRAPPED: PiiMatch = {
    ...MATCH,
    parts: [
      { box: { x: 0.7, y: 0.3, width: 0.2, height: 0.02 }, glyphs: { x: 0.71, y: 0.305, width: 0.18, height: 0.01 } },
      { box: { x: 0.1, y: 0.33, width: 0.2, height: 0.02 }, glyphs: { x: 0.11, y: 0.335, width: 0.18, height: 0.01 } },
    ],
  };

  it('accepts a separate box over each half of a wrapped number, and nothing less', () => {
    const halves = WRAPPED.parts!.map((part) => box(part.box));
    expect(check(WRAPPED, halves).findings).toEqual([]);
    const report = check(WRAPPED, halves.slice(0, 1));
    expect(report.passed).toBe(false);
    expect(report.findings[0].stageBoxes).toHaveLength(2);
  });

  it('blocks a box that stops at the baseline while digits hang below it', () => {
    const { x, y, width, height } = PADDED.parts![0].glyphs;
    const report = check(PADDED, [box({ x, y, width, height: height * 0.8 })]);
    expect(kinds(report)).toEqual([PRE_EXPORT_FINDING.PARTIAL]);
  });

  it('warns about a stamp or signature picture without pausing export', () => {
    const report = evaluatePreExport({
      pages: [page('p1')],
      scansByPage: { p1: scan([], { annotationPictureCount: 1 }) },
      ignoredIds: NONE,
    });
    expect(kinds(report)).toEqual([PRE_EXPORT_FINDING.PICTURE_ANNOTATION]);
    expect(report.passed).toBe(true);
    expect(describePageWarning(report.findings)).toBe('Stamp or signature picture on page 1: look through it yourself.');
  });

  it('warns about a guess without pausing export', () => {
    const report = check({ ...MATCH, confidence: 'low' }, []);
    expect(kinds(report)).toEqual([PRE_EXPORT_FINDING.POSSIBLE]);
    expect(report.passed).toBe(true);
    expect(report.warningCount).toBe(1);
  });

  it('does not list a dismissed secret that is hidden after all', () => {
    expect(check(MATCH, [box(MATCH.rawRect)], new Set(['m1'])).findings).toEqual([]);
  });

  it('warns on hidden OCR text over a picture without pausing export', () => {
    const hiddenMatch: PiiMatch = { ...MATCH, fromInvisible: true };
    const report = evaluatePreExport({
      pages: [page('p1', { redactions: [box(MATCH.rawRect)] })],
      scansByPage: { p1: scan([hiddenMatch], { hasPicture: true }) },
      ignoredIds: NONE,
    });
    expect(report.passed).toBe(true);
    expect(kinds(report)).toEqual([PRE_EXPORT_FINDING.HIDDEN_TEXT_ON_SCAN]);
    expect(report.findings[0].severity).toBe(PRE_EXPORT_SEVERITY.WARNING);
    expect(describePageWarning(report.findings)).toBe('Scan on page 1: check that the box covers the number.');
  });

  it('skips the hidden OCR warning on text-only pages or when the match is cropped out', () => {
    const hiddenMatch: PiiMatch = { ...MATCH, fromInvisible: true };
    const noPic = evaluatePreExport({
      pages: [page('p1', { redactions: [box(MATCH.rawRect)] })],
      scansByPage: { p1: scan([hiddenMatch], { hasPicture: false }) },
      ignoredIds: NONE,
    });
    expect(noPic.findings).toEqual([]);

    const croppedAway = evaluatePreExport({
      pages: [page('p1', { prep: { rotation: 0, crop: { x: 0, y: 0.6, width: 1, height: 0.4 } } })],
      scansByPage: { p1: scan([hiddenMatch], { hasPicture: true }) },
      ignoredIds: NONE,
    });
    expect(croppedAway.findings).toEqual([]);
  });
});

describe('failedPreExportReport', () => {
  it('blocks export so a broken check is never read as clean', () => {
    const report = failedPreExportReport([page('p1')]);
    expect(report.passed).toBe(false);
    expect(kinds(report)).toEqual([PRE_EXPORT_FINDING.CHECK_FAILED]);
  });
});

describe('ensureScans', () => {
  it('scans only the PDF pages that have no result yet and keeps existing results', async () => {
    const cached = scan();
    const scanFn = vi.fn(async (pages: DocumentPage[]) =>
      Object.fromEntries(pages.map((p) => [p.id, scan([])]))
    );
    const result = await ensureScans(
      [page('have'), page('need'), page('photo', { sourceType: 'image' })],
      { have: cached },
      scanFn
    );
    expect(scanFn).toHaveBeenCalledTimes(1);
    expect(scanFn.mock.calls[0][0].map((p) => p.id)).toEqual(['need']);
    expect(result.have).toBe(cached);
    expect(result.need).toBeDefined();
    expect(result.photo).toBeUndefined();
  });

  it('does not call the scanner when nothing is missing', async () => {
    const scanFn = vi.fn();
    await ensureScans([page('have')], { have: scan() }, scanFn);
    expect(scanFn).not.toHaveBeenCalled();
  });

  it('propagates scanner errors so the caller can fail closed', async () => {
    await expect(
      ensureScans([page('need')], {}, async () => {
        throw new Error('worker died');
      })
    ).rejects.toThrow('worker died');
  });
});
