import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import {
  buildKeywordMatchesFromRuns,
  buildPiiMatchesFromRuns,
  scanDocumentPagesForPii,
  searchDocumentPagesForKeyword,
} from '../src/lib/pii/pdfTextScanner';
import { projectPiiSuggestions } from '../src/lib/pii/projection';
import { ibanMod97Check, luhnCheck } from '../src/lib/pii/rules';
import type { DocumentPage } from '../src/lib/types';

async function buildSamplePiiPdf(): Promise<Blob> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([612, 792]);
  page.drawText('Tenant: john.doe@acme-realty.com', { x: 72, y: 700, size: 12, font });
  page.drawText('Mobile: +60 12-345 6789 | Invoice: 2026-12-16', { x: 72, y: 676, size: 12, font });
  page.drawText('Passport No: A98765432 | National ID: 900101-14-5521', { x: 72, y: 652, size: 12, font });
  page.drawText('Card: 4111 1111 1111 1111 | Ref: 1234 5678 9012 3456', { x: 72, y: 628, size: 12, font });
  page.drawText('IBAN: DE89 3704 0044 0532 0130 00', { x: 72, y: 604, size: 12, font });
  const bytes = await pdf.save();
  return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
}

describe('Client-side PII detector (#17)', () => {
  it('validates Luhn payment cards and MOD-97 IBANs while rejecting random digits', () => {
    expect(luhnCheck('4111 1111 1111 1111')).toBe(true);
    expect(luhnCheck('1234 5678 9012 3456')).toBe(false);
    expect(luhnCheck('4444 4444 4444 4444')).toBe(false);

    expect(ibanMod97Check('DE89 3704 0044 0532 0130 00')).toBe(true);
    expect(ibanMod97Check('DE00 3704 0044 0532 0130 00')).toBe(false);
  });

  it('reconstructs split text runs and slices sub-rect boxes without boxing surrounding labels', () => {
    const matches = buildPiiMatchesFromRuns([
      { text: 'Email:', rawRect: { x: 0.1, y: 0.2, width: 0.08, height: 0.02 } },
      { text: 'alice@example.org', rawRect: { x: 0.19, y: 0.2, width: 0.22, height: 0.02 } },
      { text: 'Date:', rawRect: { x: 0.1, y: 0.25, width: 0.06, height: 0.02 } },
      { text: '2026-12-16', rawRect: { x: 0.17, y: 0.25, width: 0.12, height: 0.02 } },
    ]);

    expect(matches).toHaveLength(1);
    expect(matches[0].category).toBe('email');
    expect(matches[0].maskedPreview).toBe('a***@example.org');
    // Should align tightly over alice@example.org (~0.19..0.41), NOT starting at Email: (0.10)
    expect(matches[0].rawRect.x).toBeGreaterThan(0.18);
    expect(matches[0].rawRect.x + matches[0].rawRect.width).toBeLessThan(0.43);
  });

  it('prevents ReDoS exponential backtracking on long repetitive inputs', () => {
    const hostileLine = `${'9'.repeat(5000)}-${'a'.repeat(5000)}@${'b'.repeat(2000)}`;
    const started = performance.now();
    const matches = buildPiiMatchesFromRuns([
      { text: hostileLine, rawRect: { x: 0.05, y: 0.1, width: 0.8, height: 0.02 } },
    ]);
    const elapsedMs = performance.now() - started;

    expect(elapsedMs).toBeLessThan(50);
    expect(Array.isArray(matches)).toBe(true);
  });

  it('scans a generated PDF end-to-end in RAM and finds email, phone, valid Luhn card, IBAN, and IDs', async () => {
    const pdfBlob = await buildSamplePiiPdf();
    const page: DocumentPage = {
      id: 'pg-test-1',
      sourceName: 'statement.pdf (p.1)',
      sourceType: 'pdf',
      sourceBlob: pdfBlob,
      pdfPageNumber: 1,
      width: 1224,
      height: 1584,
      thumbnailUrl: '',
      prep: { rotation: 0, crop: null },
      redactions: [],
      applyWatermark: true,
    };

    const resultMap = await scanDocumentPagesForPii([page], () =>
      import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as Promise<typeof import('pdfjs-dist')>
    );
    const scan = resultMap['pg-test-1'];
    expect(scan.hasTextLayer).toBe(true);

    const categories = new Set(scan.matches.map((m) => m.category));
    expect(categories.has('email')).toBe(true);
    expect(categories.has('phone')).toBe(true);
    expect(categories.has('card')).toBe(true);
    expect(categories.has('iban')).toBe(true);
    expect(categories.has('national-id')).toBe(true);

    // Non-Luhn 1234 5678 9012 3456 should NOT be matched as card; date 2026-12-16 should NOT be matched
    expect(scan.matches.some((m) => m.maskedPreview.includes('3456'))).toBe(false);
    expect(scan.matches.some((m) => m.maskedPreview.includes('12-16'))).toBe(false);
  });

  it('gives a find the same ID on every scan, and never the same ID as another find', async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    // The same header on both pages: same kind, same place, but two separate finds.
    for (let i = 0; i < 2; i += 1) {
      pdf.addPage([612, 792]).drawText('Contact: desk@example.com', { x: 72, y: 700, size: 12, font });
    }
    const sourceBlob = new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' });
    const pages = [1, 2].map(
      (pdfPageNumber): DocumentPage => ({
        id: `pg-${pdfPageNumber}`,
        sourceName: 'letter.pdf',
        sourceType: 'pdf',
        sourceBlob,
        pdfPageNumber,
        width: 612,
        height: 792,
        thumbnailUrl: '',
        prep: { rotation: 0, crop: null },
        redactions: [],
        applyWatermark: true,
      })
    );
    const legacyPdfJs = () =>
      import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as Promise<typeof import('pdfjs-dist')>;
    const scanIds = async () => {
      const scans = await scanDocumentPagesForPii(pages, legacyPdfJs);
      return pages.map((page) => scans[page.id].matches.map((match) => match.id));
    };

    const [first, second] = [await scanIds(), await scanIds()];
    expect(first.map((ids) => ids.length)).toEqual([1, 1]);
    expect(second).toEqual(first);
    expect(first[0][0]).not.toBe(first[1][0]);
    expect(first.flat().join()).not.toMatch(/desk|example/);
  });

  it('keeps two secrets at the same place apart, and word searches apart from detected finds', () => {
    const rawRect = { x: 0.2, y: 0.3, width: 0.3, height: 0.02 };
    const runs = [
      { text: 'desk@example.com', rawRect },
      { text: 'other@example.org', rawRect, atomic: true }, // a form field over the page text
    ];
    const ids = buildPiiMatchesFromRuns(runs).map((match) => match.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    expect(buildPiiMatchesFromRuns(runs).map((match) => match.id)).toEqual(ids);

    const [keyword] = buildKeywordMatchesFromRuns(runs, 'desk@example.com');
    expect(ids).not.toContain(keyword.id);
  });

  it('reports hasTextLayer=false cleanly for flat image pages', async () => {
    const imagePage: DocumentPage = {
      id: 'pg-img-1',
      sourceName: 'photo.jpg',
      sourceType: 'image',
      sourceBlob: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' }),
      width: 800,
      height: 600,
      thumbnailUrl: '',
      prep: { rotation: 0, crop: null },
      redactions: [],
      applyWatermark: true,
    };

    const resultMap = await scanDocumentPagesForPii([imagePage]);
    expect(resultMap['pg-img-1']).toEqual({
      hasTextLayer: false,
      textItemCount: 0,
      matches: [],
    });
  });

  it('projects PII suggestions across rotation/crop and suppresses covered or ignored items', () => {
    const matches = [
      {
        id: 'm-email',
        category: 'email' as const,
        label: 'Email',
        maskedPreview: 'a***@b.com',
        rawRect: { x: 0.2, y: 0.2, width: 0.2, height: 0.05 },
      },
      {
        id: 'm-phone',
        category: 'phone' as const,
        label: 'Phone',
        maskedPreview: '•••• 6789',
        rawRect: { x: 0.2, y: 0.5, width: 0.2, height: 0.05 },
      },
    ];

    const rotatedCropped = projectPiiSuggestions(
      matches,
      {
        prep: { rotation: 90, crop: { x: 0.7, y: 0.15, width: 0.2, height: 0.3 } },
        redactions: [],
      },
      new Set(['m-phone'])
    );
    expect(rotatedCropped).toHaveLength(1);
    expect(rotatedCropped[0].id).toBe('m-email');

    const covered = projectPiiSuggestions(
      matches,
      {
        prep: { rotation: 0, crop: null },
        redactions: [
          {
            id: 'box-1',
            mode: 'solid-black',
            x: 0.19,
            y: 0.19,
            width: 0.22,
            height: 0.07,
          },
        ],
      },
      new Set()
    );
    expect(covered.map((s) => s.id)).toEqual(['m-phone']);
  });

  it('matches case-insensitive literal keywords across PDF runs for custom search-and-redact', () => {
    const matches = buildKeywordMatchesFromRuns(
      [
        { text: 'Employer:', rawRect: { x: 0.1, y: 0.2, width: 0.15, height: 0.03 } },
        { text: 'Acme Holdings', rawRect: { x: 0.27, y: 0.2, width: 0.25, height: 0.03 } },
        { text: 'Payee ACME HQ', rawRect: { x: 0.1, y: 0.4, width: 0.3, height: 0.03 } },
      ],
      'acme'
    );
    expect(matches).toHaveLength(2);
    expect(matches.map((m) => m.maskedPreview)).toEqual(['Acme', 'ACME']);
    expect(matches[0].rawRect.x).toBeGreaterThanOrEqual(0.25);
    expect(buildKeywordMatchesFromRuns([], '   ')).toEqual([]);
  });

  it('masks secret substrings accurately on 90/180/270-degree rotated PDF text and detects Amex 4-6-5 + truncation', async () => {
    const pdf = await PDFDocument.create({ updateMetadata: false });
    const font = await pdf.embedFont(StandardFonts.Helvetica);

    // 180-deg rotated label + email ("Email: alice@example.com"): secret sits LEFT of the label!
    const p180 = pdf.addPage([600, 800]);
    p180.drawText('Email: alice@example.com', {
      x: 420,
      y: 400,
      size: 14,
      font,
      rotate: degrees(180),
    });

    // 90-deg and 270-deg rotated lines
    const p90 = pdf.addPage([600, 800]);
    p90.drawText('Email: bob@acme.org', {
      x: 300,
      y: 250,
      size: 14,
      font,
      rotate: degrees(90),
    });
    p90.drawText('Amex: 3782-822463-10005', {
      x: 450,
      y: 600,
      size: 14,
      font,
      rotate: degrees(270),
    });

    const bytes = new Uint8Array(await pdf.save({ updateFieldAppearances: false }));
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const mkPage = (id: string, num: number): DocumentPage => ({
      id,
      sourceName: `rot-${num}.pdf`,
      sourceType: 'pdf',
      sourceBlob: blob,
      pdfPageNumber: num,
      width: 600,
      height: 800,
      thumbnailUrl: '',
      prep: { rotation: 0, crop: null },
      redactions: [],
      applyWatermark: false,
    });

    const legacyPdfJs = () =>
      import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as Promise<typeof import('pdfjs-dist')>;

    const scanned = await scanDocumentPagesForPii([mkPage('p1', 1), mkPage('p2', 2)], legacyPdfJs);
    const email180 = scanned['p1'].matches.find((m) => m.category === 'email');
    expect(email180).toBeDefined();
    // Anchor x=420 (norm 0.70): "Email: " is ~0.64..0.70, "alice@example.com" is left (~0.43..0.64)
    expect(email180!.rawRect.x + email180!.rawRect.width).toBeLessThan(0.67);
    expect(email180!.rawRect.x).toBeGreaterThan(0.35);

    const email90 = scanned['p2'].matches.find((m) => m.category === 'email');
    const amex270 = scanned['p2'].matches.find((m) => m.category === 'card');
    expect(email90).toBeDefined();
    expect(amex270).toBeDefined();
    expect(amex270!.maskedPreview).toContain('0005');

    // 0.85 overlap threshold keeps half-covered PII visible instead of prematurely hiding it
    const partial = projectPiiSuggestions(
      scanned['p1'].matches,
      {
        prep: { rotation: 0, crop: null },
        redactions: [
          {
            id: 'half',
            mode: 'solid-black',
            x: email180!.rawRect.x,
            y: email180!.rawRect.y,
            width: email180!.rawRect.width * 0.5,
            height: email180!.rawRect.height,
          },
        ],
      },
      new Set()
    );
    expect(partial).toHaveLength(1);

    // Keyword search across >4000-char line reports truncated: true cleanly
    const longKwPdf = await PDFDocument.create({ updateMetadata: false });
    const f = await longKwPdf.embedFont(StandardFonts.Helvetica);
    const lp = longKwPdf.addPage([2000, 400]);
    lp.drawText(`${'A'.repeat(4200)}`, { x: 10, y: 200, size: 8, font: f });
    const kwBlob = new Blob([new Uint8Array(await longKwPdf.save())], { type: 'application/pdf' });
    const kwRes = await searchDocumentPagesForKeyword(
      [
        {
          id: 'lp-1',
          sourceName: 'long.pdf',
          sourceType: 'pdf',
          sourceBlob: kwBlob,
          pdfPageNumber: 1,
          width: 2000,
          height: 400,
          thumbnailUrl: '',
          prep: { rotation: 0, crop: null },
          redactions: [],
          applyWatermark: false,
        },
      ],
      'a',
      legacyPdfJs
    );
    expect(kwRes.truncated).toBe(true);
    expect(kwRes.matchesByPage['lp-1'].length).toBeGreaterThanOrEqual(200);
  });
});
