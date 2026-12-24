import './redteam/support/polyfills';
import { createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFName, PDFString, StandardFonts, setTextRenderingMode, type PDFFont, type PDFPage } from 'pdf-lib';
import { isAbortError } from '../src/lib/async';
import { evaluatePreExport, PRE_EXPORT_FINDING } from '../src/lib/preExportCheck';
import { describePageWarning } from '../src/lib/preExportCopy';
import { placeTextPieces, readDrawnPage, type DrawnGlyph } from '../src/lib/pii/drawnText';
import { expandBoxToAdjacentInk } from '../src/lib/pii/inkSnap';
import { normalizeForScan } from '../src/lib/pii/normalize';
import {
  buildKeywordMatchesFromRuns,
  buildPiiMatchesFromRuns,
  scanDocumentPagesForPii,
  searchDocumentPagesForKeyword,
} from '../src/lib/pii/pdfTextScanner';
import { createCanvasTextMeasurer, type TextWidthMeasurer } from '../src/lib/pii/textMeasure';
import type { PdfTextRun } from '../src/lib/pii/types';
import type { CanvasFactory, CanvasLike, DocumentPage } from '../src/lib/types';

const PAGE_W = 612;
const PAGE_H = 792;
const CARD = '4111 1111 1111 1111';
const loadPdfJs = () =>
  import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as Promise<typeof import('pdfjs-dist')>;

function run(text: string, x: number, y: number, width: number): PdfTextRun {
  return { text, rawRect: { x, y, width, height: 0.02 } };
}

function pageFor(id: string, blob: Blob, pdfPageNumber = 1): DocumentPage {
  return {
    id,
    sourceName: 'x.pdf',
    sourceType: 'pdf',
    sourceBlob: blob,
    pdfPageNumber,
    width: PAGE_W * 2,
    height: PAGE_H * 2,
    thumbnailUrl: '',
    prep: { rotation: 0, crop: null },
    redactions: [],
    applyWatermark: true,
  };
}

describe('normalizeForScan', () => {
  it('folds full-width digits, drops zero-width characters and collapses spaces', () => {
    const { text } = normalizeForScan('４１１１\u200b \u00a0 1111');
    expect(text).toBe('4111 1111');
  });

  it('maps every normalized character back to its source offsets', () => {
    const { text, starts, ends } = normalizeForScan('a\u200bb  c');
    expect(text).toBe('ab c');
    expect(starts).toEqual([0, 2, 3, 5]);
    expect(ends).toEqual([1, 3, 4, 6]);
  });
});

describe('Measured box placement', () => {
  it('starts and ends the box over the glyphs of a match inside a long proportional run', async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const size = 14;
    const text = 'Please contact jane.tan@example.com for the illustrated invoice';
    const email = 'jane.tan@example.com';
    const x0 = 50;
    const width = (s: string) => font.widthOfTextAtSize(s, size);
    const measurer: TextWidthMeasurer = { measure: (s) => font.widthOfTextAtSize(s, 100) };

    const matches = buildPiiMatchesFromRuns(
      [
        {
          text,
          rawRect: { x: x0 / PAGE_W, y: 0.2, width: width(text) / PAGE_W, height: 0.02 },
          fontCss: '100px Helvetica',
          emX: size / PAGE_W,
          emY: size / PAGE_H,
        },
      ],
      { measurer }
    );

    expect(matches).toHaveLength(1);
    const trueStart = x0 + width('Please contact ');
    const trueEnd = trueStart + width(email);
    const boxStart = matches[0].rawRect.x * PAGE_W;
    const boxEnd = (matches[0].rawRect.x + matches[0].rawRect.width) * PAGE_W;
    const slack = size; // less than one em, so no neighbouring word is boxed
    expect(boxStart).toBeLessThanOrEqual(trueStart);
    expect(boxEnd).toBeGreaterThanOrEqual(trueEnd);
    expect(trueStart - boxStart).toBeLessThan(slack);
    expect(boxEnd - trueEnd).toBeLessThan(slack);
  });

  it('with equal-width estimation the box would start after the email when narrow glyphs precede it', async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const size = 14;
    const text = 'iiiiiiiiiiii llllllll jane.tan@example.com';
    const matches = buildPiiMatchesFromRuns([
      {
        text,
        rawRect: { x: 50 / PAGE_W, y: 0.2, width: font.widthOfTextAtSize(text, size) / PAGE_W, height: 0.02 },
        emX: size / PAGE_W,
        emY: size / PAGE_H,
      },
    ]);
    const trueStart = 50 + font.widthOfTextAtSize('iiiiiiiiiiii llllllll ', size);
    expect(matches[0].rawRect.x * PAGE_W).toBeGreaterThan(trueStart);
  });
});

describe('Detection that survives look-alike formatting', () => {
  const detect = (text: string) =>
    buildPiiMatchesFromRuns([run(text, 0.1, 0.2, 0.6)]).map((match) => match.category);

  it.each([
    ['dot separators', 'Card 4111.1111.1111.1111'],
    ['double spaces', 'Card 4111  1111  1111  1111'],
    ['non-breaking spaces', 'Card 4111\u00a01111\u00a01111\u00a01111'],
    ['zero-width spaces', 'Card 4111\u200b1111\u200b1111\u200b1111'],
    ['full-width digits', 'Card ４１１１ １１１１ １１１１ １１１１'],
  ])('finds a card number with %s', (_name, text) => {
    expect(detect(text)).toContain('card');
  });

  it.each([
    ['spaced', 'jane . tan @ example . com'],
    ['bracket obfuscation', 'jane.tan [at] example [dot] com'],
    ['zero-width inside', 'jane.tan@exam\u200bple.com'],
    ['full-width at-sign', 'jane.tan\uff20example.com'],
  ])('finds an email written %s', (_name, text) => {
    expect(detect(text)).toContain('email');
  });

  it('finds an undashed 12-digit national ID only when it starts with a plausible birth date', () => {
    expect(detect('IC 900101145521')).toContain('national-id');
    expect(detect('Order 123456789012')).not.toContain('national-id');
  });

  it('finds an IBAN printed in groups of five', () => {
    expect(detect('DE893 70400 44053 20130 00')).toContain('iban');
  });

  it.each([
    'Pay to BE68 5390 0754 7034 Bank account',
    'Pay to BE68 5390 0754 7034 KBC Bank now',
    'ES91 2100 0418 4502 0005 1332 Main branch',
  ])('finds the IBAN and leaves the words after it alone in "%s"', (text) => {
    const found = buildPiiMatchesFromRuns([run(text, 0.1, 0.1, 0.8)]).filter((match) => match.category === 'iban');
    expect(found).toHaveLength(1);
    expect(found[0].maskedPreview).toMatch(/(7034|1332)$/);
  });

  it('finds both of two IBANs that follow each other', () => {
    const text = 'BE68 5390 0754 7034 BE71 0961 2345 6769';
    const found = buildPiiMatchesFromRuns([run(text, 0.1, 0.1, 0.8)]).filter((match) => match.category === 'iban');
    expect(found.map((match) => match.maskedPreview.slice(-4)).sort()).toEqual(['6769', '7034']);
  });

  it('finds a card number wrapped onto the next line and boxes both lines', () => {
    const matches = buildPiiMatchesFromRuns([
      run('Card: 4111 1111', 0.1, 0.2, 0.3),
      run('1111 1111', 0.1, 0.225, 0.2),
    ]);
    expect(matches).toHaveLength(1);
    expect(matches[0].category).toBe('card');
    expect(matches[0].rawRect.y).toBeLessThan(0.21);
    expect(matches[0].rawRect.y + matches[0].rawRect.height).toBeGreaterThan(0.24);
  });

  it('finds a card number spelled one character per run with gaps', () => {
    const chars = `Card: ${CARD}`.replace(/ /g, '').split('');
    const runs = chars.map((ch, index) => run(ch, 0.1 + index * 0.02, 0.2, 0.012));
    expect(buildPiiMatchesFromRuns(runs).map((m) => m.category)).toContain('card');
  });

  it('does not report unrelated number lines as cards', () => {
    expect(detect('Totals 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6')).not.toContain('card');
  });
});

describe('Annotation and form-field text', () => {
  it('detects a card typed into a PDF form field and a FreeText annotation', async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const page = pdf.addPage([PAGE_W, PAGE_H]);
    const form = pdf.getForm();
    const field = form.createTextField('card');
    field.setText(CARD);
    field.addToPage(page, { x: 50, y: 600, width: 300, height: 24, font, borderWidth: 0 });
    form.updateFieldAppearances(font);

    const ctx = pdf.context;
    const appearance = ctx.stream(`BT /F1 14 Tf 2 6 Td (${CARD}) Tj ET`, {
      Type: 'XObject',
      Subtype: 'Form',
      BBox: [0, 0, 300, 24],
      Resources: { Font: { F1: font.ref } },
    });
    const freeText = ctx.obj({
      Type: 'Annot',
      Subtype: 'FreeText',
      Rect: [50, 500, 350, 524],
      Contents: PDFString.of(CARD),
      DA: PDFString.of('/Helv 14 Tf 0 g'),
      F: 4,
      AP: { N: ctx.register(appearance) },
    });
    const existing = page.node.get(PDFName.of('Annots'));
    const annots = existing ? (ctx.lookup(existing) as unknown as { push(ref: unknown): void }) : null;
    if (annots) annots.push(ctx.register(freeText));
    else page.node.set(PDFName.of('Annots'), ctx.obj([ctx.register(freeText)]));

    const blob = new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' });
    const result = await scanDocumentPagesForPii([pageFor('p1', blob)], loadPdfJs);
    const scan = result.p1;

    expect(scan.annotationTextCount).toBeGreaterThanOrEqual(2);
    expect(scan.matches.filter((m) => m.category === 'card').length).toBeGreaterThanOrEqual(2);
    // Boxes sit where the annotations are drawn (y measured from the top of the page).
    const ys = scan.matches.map((m) => m.rawRect.y * PAGE_H).sort((a, b) => a - b);
    expect(ys[0]).toBeLessThan(PAGE_H - 600);
  });
});

describe('Scan scheduling', () => {
  async function threePagePdf(): Promise<Blob> {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    for (let i = 0; i < 3; i += 1) {
      pdf.addPage([PAGE_W, PAGE_H]).drawText(`Page ${i + 1} card ${CARD}`, { x: 50, y: 700, size: 12, font });
    }
    return new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' });
  }

  it('streams each page result as soon as it is scanned and returns all of them', async () => {
    const blob = await threePagePdf();
    const pages = [1, 2, 3].map((n) => pageFor(`pg-${n}`, blob, n));
    const streamed: string[] = [];
    const results = await scanDocumentPagesForPii(pages, loadPdfJs, undefined, {
      concurrency: 2,
      onPageScanned: (page) => streamed.push(page.id),
    });
    expect(streamed.sort()).toEqual(['pg-1', 'pg-2', 'pg-3']);
    for (const page of pages) {
      expect(results[page.id].matches.some((m) => m.category === 'card')).toBe(true);
    }
  });

  it('stops with an AbortError when the signal is already aborted', async () => {
    const blob = await threePagePdf();
    const controller = new AbortController();
    controller.abort();
    await expect(
      scanDocumentPagesForPii([pageFor('pg-1', blob, 1)], loadPdfJs, undefined, { signal: controller.signal })
    ).rejects.toSatisfy(isAbortError);
  });
});

/** One-page PDF; `draw` gets the page and an embedded Helvetica. */
async function onePagePdf(draw: (pdf: PDFDocument, page: PDFPage, font: PDFFont) => void): Promise<Blob> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  draw(pdf, pdf.addPage([PAGE_W, PAGE_H]), font);
  return new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' });
}

function addAnnotation(pdf: PDFDocument, page: PDFPage, subtype: string, rect: number[], contents: string) {
  const annotation = pdf.context.obj({
    Type: 'Annot',
    Subtype: subtype,
    Rect: rect,
    Contents: PDFString.of(contents),
    DA: PDFString.of('/Helv 10 Tf 0 g'),
    F: 4,
    QuadPoints: [rect[0], rect[3], rect[2], rect[3], rect[0], rect[1], rect[2], rect[1]],
  });
  page.node.set(PDFName.of('Annots'), pdf.context.obj([pdf.context.register(annotation)]));
}

const SECRET_LINES = ['Name: Jane', `Card: ${CARD}`, 'Email: jane.tan@example.com', 'IC 900101-14-5521'];
const drawSecretLines = (page: PDFPage, font: PDFFont) =>
  SECRET_LINES.forEach((text, i) => page.drawText(text, { x: 50, y: 700 - i * 18, size: 12, font }));

describe('Annotations never disturb page text', () => {
  const scanCategories = async (blob: Blob) => {
    const { p1 } = await scanDocumentPagesForPii([pageFor('p1', blob)], loadPdfJs);
    return p1.matches.map((m) => m.category).sort();
  };

  it.each([
    ['a highlight over every line', 'Highlight', [48, 640, 300, 715]],
    ['a shorter highlight', 'Highlight', [70, 640, 260, 712]],
    ['a typed comment over the text', 'FreeText', [60, 635, 280, 716]],
  ])('still finds all three secrets under %s', async (_name, subtype, rect) => {
    const blob = await onePagePdf((pdf, page, font) => {
      drawSecretLines(page, font);
      addAnnotation(pdf, page, subtype, rect, 'please check this');
    });
    expect(await scanCategories(blob)).toEqual(['card', 'email', 'national-id']);
  });

  it('still finds all three secrets with a tall form field over the text', async () => {
    const blob = await onePagePdf((pdf, page, font) => {
      drawSecretLines(page, font);
      const field = pdf.getForm().createTextField('notes');
      field.enableMultiline();
      field.setText('Seen today');
      field.addToPage(page, { x: 60, y: 635, width: 220, height: 80, font });
    });
    expect(await scanCategories(blob)).toEqual(['card', 'email', 'national-id']);
  });

  it('does not report comment text that is never drawn on the page', async () => {
    const blob = await onePagePdf((pdf, page, font) => {
      page.drawText('Hello', { x: 50, y: 700, size: 12, font });
      addAnnotation(pdf, page, 'Text', [400, 700, 420, 720], 'ask bob@corp.com');
    });
    expect(await scanCategories(blob)).toEqual([]);
  });
});

describe('Ordinary text is not a secret', () => {
  const lines = (...texts: string[]) => texts.map((text, i) => run(text, 0.1, 0.2 + i * 0.025, 0.6));

  it.each([
    ['Dinner @ Marriott. Please RSVP'],
    ['2 widgets @ 5.00 each'],
    ['Rate 3 @ 12.50 USD'],
  ])('ignores "%s"', (text) => {
    expect(buildPiiMatchesFromRuns(lines(text))).toEqual([]);
  });

  it('boxes only the address when sentences surround an email', () => {
    const [match] = buildPiiMatchesFromRuns(lines('Contact us. jane.tan@example.com. Thanks'));
    expect(match.maskedPreview).toBe('j***@example.com');
  });

  it('does not join table rows into a phone number', () => {
    expect(buildPiiMatchesFromRuns(lines('Totals 2023 1500', '3000 4200 units'))).toEqual([]);
  });

  const confidenceOf = (text: string) => buildPiiMatchesFromRuns(lines(text)).map((m) => m.confidence);

  it.each([
    ['Revenue 1200 1500 1800'],
    ['Order 250614123456 shipped'],
    ['Order ID 250614123456'],
  ])('marks "%s" as only a guess', (text) => {
    expect(confidenceOf(text)).toEqual(['low']);
  });

  it.each([
    ['+60 12-345 6789'],
    ['(03) 1234 5678'],
    ['Phone: 012-345 6789'],
    ['IC 900101145521'],
    ['900101-14-5521'],
    [`Card ${CARD}`],
  ])('is sure about "%s"', (text) => {
    expect(confidenceOf(text)).toEqual(['high']);
  });

  it('keeps a labelled 12-digit ID that does not start with a date', () => {
    expect(confidenceOf('IC No: 123456789012')).toEqual(['high']);
  });
});

describe('Keyword search reads the page the way it is normalized', () => {
  it.each([
    ['a wide space', '\u5c71\u7530\u3000\u592a\u90ce \u69d8', '\u5c71\u7530\u3000\u592a\u90ce'],
    ['full-width brackets', '\u682a\u5f0f\u4f1a\u793e\uff08\u6771\u4eac\uff09', '\u682a\u5f0f\u4f1a\u793e\uff08\u6771\u4eac\uff09'],
    ['a trade mark sign', 'Acme\u2122 Ltd', 'Acme\u2122'],
    ['a non-breaking space', 'Jane\u00a0Tan', 'Jane\u00a0Tan'],
    ['a double space', 'Jane  Tan', 'Jane  Tan'],
    ['a fraction', 'Total \u00bd share', '\u00bd share'],
  ])('finds a query with %s', (_name, text, query) => {
    expect(buildKeywordMatchesFromRuns([run(text, 0.1, 0.2, 0.6)], query)).toHaveLength(1);
  });
});

describe('One rectangle per line for wrapped matches', () => {
  it('gives a wrapped card two parts and leaves the text between them alone', () => {
    const [match] = buildPiiMatchesFromRuns([
      run('Please charge my card 4111 1111', 0.1, 0.2, 0.6),
      run('1111 1111 and send the receipt', 0.1, 0.225, 0.6),
    ]);
    expect(match.parts).toHaveLength(2);
    const [first, second] = match.parts!;
    expect(first.box.x).toBeGreaterThan(0.4);
    expect(second.box.x + second.box.width).toBeLessThan(0.4);
    for (const part of match.parts!) {
      expect(part.glyphs.width).toBeLessThan(part.box.width);
      expect(part.glyphs.height).toBeLessThanOrEqual(part.box.height);
    }
  });

  it('still reports another secret that shares a line with a wrapped card', () => {
    const matches = buildPiiMatchesFromRuns([
      run('jane.tan@example.com card 4111 1111', 0.1, 0.2, 0.6),
      run('1111 1111 and send the receipt', 0.1, 0.225, 0.6),
    ]);
    expect(matches.map((m) => m.category).sort()).toEqual(['card', 'email']);
  });
});

describe('Unreadable pages', () => {
  const broken = new Blob([new TextEncoder().encode('%PDF-1.4 broken')]);

  it('scans the good pages, and leaves only the bad one without a result', async () => {
    const good = await onePagePdf((_pdf, page, font) => drawSecretLines(page, font));
    const failed: string[] = [];
    const results = await scanDocumentPagesForPii([pageFor('bad', broken), pageFor('good', good)], loadPdfJs, undefined, {
      onPageFailed: (page) => failed.push(page.id),
    });
    expect(results.bad).toBeUndefined();
    expect(results.good.matches.length).toBeGreaterThan(0);
    expect(failed).toEqual(['bad']);
  });

  it('makes keyword search fail loudly instead of saying nothing was found', async () => {
    await expect(searchDocumentPagesForKeyword([pageFor('bad', broken)], 'jane', loadPdfJs)).rejects.toThrow();
  });
});

describe('Boxes follow the drawn glyphs', () => {
  it('covers the whole run when the glyphs cannot be placed', () => {
    const [match] = buildPiiMatchesFromRuns([{ ...run(`Card: ${CARD}`, 0.1, 0.2, 0.6), glyphOffsets: null }]);
    expect(match.rawRect.x).toBeLessThanOrEqual(0.1);
    expect(match.rawRect.x + match.rawRect.width).toBeGreaterThanOrEqual(0.7);
  });

  const SPACED = 'Tan 4111 1111 1111 1111 Card';
  const measured = (extra: object = {}) => {
    const em = 0.02;
    const offsets = [0];
    for (const ch of SPACED) offsets.push(offsets[offsets.length - 1] + (ch === ' ' ? 0.28 : 0.55));
    const width = offsets[SPACED.length] * em;
    const x = (chars: number) => 0.1 + offsets[chars] * em;
    const [match] = buildPiiMatchesFromRuns([
      { text: SPACED, rawRect: { x: 0.1, y: 0.2, width, height: 0.02 }, emX: em, emY: em, glyphOffsets: offsets, ...extra },
    ]);
    return { box: match.parts![0].box, endOfTan: x(3), start: x(4), end: x(23), startOfCard: x(24) };
  };

  it('covers the whole number without touching the words beside it', () => {
    const { box, endOfTan, start, end, startOfCard } = measured();
    expect(box.x).toBeLessThan(start);
    expect(box.x).toBeGreaterThanOrEqual(endOfTan);
    expect(box.x + box.width).toBeGreaterThan(end);
    expect(box.x + box.width).toBeLessThanOrEqual(startOfCard);
  });

  it('keeps the wider margin when the text layer of a scan is hidden', () => {
    expect(measured({ positionIsGuess: true }).box.width).toBeGreaterThan(measured().box.width);
  });

  it('covers digits that hang below the line', () => {
    const height = 0.0224; // 1.12 em: from 0.9 em above the baseline to 0.22 em below it
    const text = 'Card 4539 7597 3457 9314';
    const [match] = buildPiiMatchesFromRuns([
      { ...run(text, 0.1, 0.2, 0.4), rawRect: { x: 0.1, y: 0.2, width: 0.4, height }, emX: 0.02, emY: 0.02, topSide: 'top' },
    ]);
    const { box, glyphs } = match.parts![0];
    expect(box.y + box.height).toBeGreaterThan(0.2 + height);
    expect(glyphs.y + glyphs.height).toBeGreaterThan(0.2 + height * 0.95);
  });
});

describe('Small print', () => {
  it.each([
    { size: 5, paper: [PAGE_W, PAGE_H] },
    { size: 7, paper: [PAGE_W, PAGE_H] },
    { size: 7.5, paper: [PAGE_W, PAGE_H] },
    { size: 10, paper: [1191, 1684] },
  ] as Array<{ size: number; paper: [number, number] }>)('passes once hidden at $size pt on $paper', async ({ size, paper }) => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    pdf.addPage(paper).drawText(`Card ${CARD} end`, { x: 50, y: paper[1] - 90, size, font });
    const page = pageFor('small', new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' }));
    const scansByPage = await scanDocumentPagesForPii([page], loadPdfJs);

    const check = (redactions: DocumentPage['redactions']) =>
      evaluatePreExport({ pages: [{ ...page, redactions }], scansByPage, ignoredIds: new Set() });
    const [found] = check([]).findings;
    expect(found.label).toBe('Card number');
    expect(check(found.stageBoxes!.map((box, i) => ({ id: `b${i}`, ...box, mode: 'solid-black' }))).passed).toBe(true);
  });
});

describe('Reading the drawing operators', () => {
  const TEXT_START = 40;
  /** Lets a content stream say where the card number really is by drawing it in a text piece of its own. */
  const spacedLines: Array<[string, string]> = [
    ['letter spacing', `1.5 Tc ${TEXT_START} 600 Td (illicit filling bill till ${CARD} THANK YOU) Tj`],
    ['word spacing', `6 Tw ${TEXT_START} 600 Td (Please charge it to my new card no ${CARD} before May) Tj`],
    ['squeezed text', `60 Tz ${TEXT_START} 600 Td (Please charge it to my new card no ${CARD} before May) Tj`],
    ['words placed one by one', `${TEXT_START} 600 Td (Pay) Tj 27 0 Td (my) Tj 22 0 Td (card) Tj 29 0 Td (${CARD}) Tj`],
    ['rotated text', `1.5 Tc 0 1 -1 0 300 200 Tm (illicit ${CARD} end) Tj`],
  ];

  async function drawnPage(ops: string) {
    const blob = await onePagePdf((pdf, page, font) => {
      page.node.setFontDictionary(PDFName.of('F1'), font.ref);
      page.node.addContentStream(pdf.context.register(pdf.context.stream(`BT /F1 12 Tf ${ops} ET`)));
    });
    const pdfjs = await loadPdfJs();
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
    const pdfPage = await doc.getPage(1);
    const drawn = readDrawnPage(await pdfPage.getOperatorList(), pdfjs.OPS);
    await doc.loadingTask.destroy();
    return { blob, drawn };
  }

  it.each(spacedLines)('puts the box on every digit, and on nothing else, with %s', async (_name, ops) => {
    const { blob, drawn } = await drawnPage(ops);
    const text = drawn.glyphs.map((glyph) => glyph.text).join('');
    const first = text.indexOf(CARD.replace(/ /g, ''));
    const digits = drawn.glyphs.slice(first, first + 16);
    const { p1 } = await scanDocumentPagesForPii([pageFor('p1', blob)], loadPdfJs);
    const [{ box }] = p1.matches[0].parts!;
    const inside = ({ start, end }: DrawnGlyph) => {
      const x = (start[0] + end[0]) / 2 / PAGE_W;
      const y = 1 - (start[1] + end[1]) / 2 / PAGE_H;
      return x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height;
    };
    const edges = digits.flatMap(({ start, end }) => [start, end]);
    const xs = edges.map(([x]) => x / PAGE_W);
    const ys = edges.map(([, y]) => 1 - y / PAGE_H);
    expect(digits).toHaveLength(16);
    expect(box.x).toBeLessThanOrEqual(Math.min(...xs));
    expect(box.x + box.width).toBeGreaterThanOrEqual(Math.max(...xs));
    expect(box.y).toBeLessThanOrEqual(Math.min(...ys));
    expect(box.y + box.height).toBeGreaterThanOrEqual(Math.max(...ys));
    expect(drawn.glyphs.filter((glyph) => !digits.includes(glyph)).some(inside)).toBe(false);
  });

  const glyph = (text: string, from: number, to: number, invisible = false): DrawnGlyph => ({
    text,
    start: [from, 0],
    end: [to, 0],
    em: 10,
    invisible,
  });
  const piece = (text: string, width: number) => ({ text, origin: [0, 0] as const, along: [1, 0] as const, width, em: 10 });

  it('splits ligatures and gives a gap to the space that was never drawn', () => {
    const [placed] = placeTextPieces([piece('fin 4', 22)], [glyph('fi', 0, 6), glyph('n', 6, 11), glyph('4', 16.5, 22)]);
    expect(placed!.offsets.map((x) => Number(x.toFixed(3)))).toEqual([0, 0.3, 0.6, 1.1, 1.65, 2.2]);
  });

  it('gives no place when characters or the end do not match, and goes on with the next piece', () => {
    const glyphs = [glyph('4', 0, 5), glyph('2', 5, 10)];
    expect(placeTextPieces([piece('43', 10)], glyphs)).toEqual([null]);
    expect(placeTextPieces([piece('42', 30)], glyphs)).toEqual([null]);
    expect(placeTextPieces([piece('43', 10), piece('42', 10)], glyphs)[1]).not.toBeNull();
  });

  it('notices invisible text, also after a restored state', async () => {
    const { drawn } = await drawnPage(`${TEXT_START} 600 Td q 3 Tr (a) Tj Q (b) Tj`);
    expect(drawn.glyphs.map(({ text, invisible }) => [text, invisible])).toEqual([['a', true], ['b', false]]);
  });
});

describe('Annotations are read as drawn', () => {
  const DROPDOWN_FLAG = 131072;

  const annotatedPdf = (entries: (pdf: PDFDocument) => object, content: (pdf: PDFDocument, font: PDFFont) => [string, object]) =>
    onePagePdf((pdf, page, font) => {
      const ctx = pdf.context;
      const [ops, resources] = content(pdf, font);
      const shown = ctx.register(
        ctx.stream(ops, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 250, 24], Resources: resources as never })
      );
      const annotation = ctx.register(ctx.obj({ Type: 'Annot', Rect: [40, 600, 290, 624], F: 4, AP: { N: shown }, ...entries(pdf) } as never));
      page.node.set(PDFName.of('Annots'), ctx.obj([annotation]));
      pdf.catalog.set(PDFName.of('AcroForm'), ctx.obj({ Fields: [annotation] }));
    });
  const cardText = (_pdf: PDFDocument, font: PDFFont): [string, object] => [
    `BT /F1 12 Tf 4 8 Td (Card ${CARD}) Tj ET`,
    { Font: { F1: font.ref } },
  ];

  it.each<[string, object]>([
    ['a stamp', { Subtype: 'Stamp', Contents: PDFString.of('Approved') }],
    ['a signature field', { Subtype: 'Widget', FT: 'Sig', T: PDFString.of('s') }],
    ['a text note', { Subtype: 'FreeText', DA: PDFString.of('/F1 12 Tf 0 g'), Contents: PDFString.of('see box') }],
    [
      'a dropdown that stores a code',
      {
        Subtype: 'Widget',
        FT: 'Ch',
        Ff: DROPDOWN_FLAG,
        T: PDFString.of('d'),
        V: PDFString.of('b2'),
        Opt: [[PDFString.of('b2'), PDFString.of(CARD)]],
      },
    ],
  ])('finds a card shown by %s', async (_name, entries) => {
    const blob = await annotatedPdf(() => entries, cardText);
    const { p1 } = await scanDocumentPagesForPii([pageFor('p1', blob)], loadPdfJs);
    expect(p1.matches.map((match) => match.category)).toEqual(['card']);
    expect(p1.matches[0].rawRect.x).toBeCloseTo(40 / PAGE_W, 1);
    expect(p1.annotationPictureCount).toBeUndefined();
  });

  it('reports a stamp that only shows a picture', async () => {
    const blob = await annotatedPdf(
      () => ({ Subtype: 'Stamp' }),
      (pdf) => {
        const pixel = pdf.context.stream(new Uint8Array([0]), {
          Type: 'XObject',
          Subtype: 'Image',
          Width: 1,
          Height: 1,
          BitsPerComponent: 8,
          ColorSpace: 'DeviceGray',
        });
        return ['q 200 0 0 20 0 0 cm /Im1 Do Q', { XObject: { Im1: pdf.context.register(pixel) } }];
      }
    );
    const { p1 } = await scanDocumentPagesForPii([pageFor('p1', blob)], loadPdfJs);
    expect(p1).toMatchObject({ matches: [], annotationPictureCount: 1 });
  });

  it('notices the scan behind a form field', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([PAGE_W, PAGE_H]);
    const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    page.drawImage(await pdf.embedPng(pixel), { x: 0, y: 0, width: PAGE_W, height: PAGE_H });
    const field = pdf.getForm().createTextField('note');
    field.setText('Approved');
    field.addToPage(page, { x: 50, y: 50, width: 120, height: 20 });
    const { p1 } = await scanDocumentPagesForPii(
      [pageFor('p1', new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' }))],
      loadPdfJs
    );
    expect(p1).toMatchObject({ hasTextLayer: false, annotationTextCount: 1, hasPicture: true });
  });
});

describe('Hidden OCR scans (Issue #43)', () => {
  const testCanvasFactory: CanvasFactory = {
    create: (width, height) =>
      createCanvas(Math.max(1, Math.round(width)), Math.max(1, Math.round(height))) as unknown as CanvasLike,
  };

  it('expands a clipped edge across contiguous glyph ink without swallowing an adjacent label', () => {
    const width = 120;
    const height = 40;
    const luma = new Uint8Array(width * height).fill(255);
    const paintRect = (rx0: number, ry0: number, rx1: number, ry1: number) => {
      for (let y = ry0; y < ry1; y += 1) {
        for (let x = rx0; x < rx1; x += 1) luma[y * width + x] = 0;
      }
    };
    // Adjacent label ("Card:") separated by a clean whitespace gap before the secret ("4111")
    paintRect(10, 12, 32, 28);
    paintRect(40, 12, 84, 28);

    // Box starts at x=46, cutting through the left side of the secret blob
    const { box, tightInk } = expandBoxToAdjacentInk(
      { luma, width, height },
      { x: 46 / width, y: 12 / height, width: 42 / width, height: 16 / height }
    );
    expect(tightInk.x * width).toBeLessThanOrEqual(40);
    expect(box.x * width).toBeGreaterThan(32);
    expect(box.x * width).toBeLessThanOrEqual(40);
  });

  async function buildShiftedOcrScan(shiftPt: number) {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const pdfPage = pdf.addPage([PAGE_W, PAGE_H]);

    const px = 40;
    const pngCanvas = createCanvas(Math.round(px * 12), Math.round(px * 1.6));
    const ctx = pngCanvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, pngCanvas.width, pngCanvas.height);
    ctx.fillStyle = '#000';
    ctx.font = `${px}px Arial`;
    ctx.fillText(`Card: ${CARD}`, 6, px * 1.2);
    const png = await pdf.embedPng(pngCanvas.toBuffer('image/png'));

    const scale = 2.5; // 40px / 2.5 = 16 pt rendered print
    pdfPage.drawImage(png, { x: 50, y: 570, width: png.width / scale, height: png.height / scale });
    pdfPage.pushOperators(setTextRenderingMode(3));
    pdfPage.drawText(`Card: ${CARD}`, { x: 52.4 + shiftPt, y: 576.4, size: 16, font });
    pdfPage.pushOperators(setTextRenderingMode(0));

    return new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' });
  }

  it.each([8, 16])(
    'flags shifted invisible OCR text (%ipt off) and tells the user to check box coverage',
    async (shiftPt) => {
      const blob = await buildShiftedOcrScan(shiftPt);
      const docPage = pageFor('scan-1', blob);
      const measurer = createCanvasTextMeasurer(testCanvasFactory);
      const { 'scan-1': scanResult } = await scanDocumentPagesForPii([docPage], loadPdfJs, undefined, {
        measurer,
        canvasFactory: testCanvasFactory,
      });

      expect(scanResult.hasPicture).toBe(true);
      expect(scanResult.matches).toHaveLength(1);
      expect(scanResult.matches[0].fromInvisible).toBe(true);

      const box = scanResult.matches[0].parts![0].box;
      if (shiftPt === 8) {
        // Ink snapping extends the box leftward across the clipped first digit ('4')
        // while staying right of the "Card:" label end (~92pt).
        expect(box.x * PAGE_W).toBeLessThan(98);
        expect(box.x * PAGE_W).toBeGreaterThan(88);
      }

      const coveredPage: DocumentPage = {
        ...docPage,
        redactions: [{ id: 'r1', ...box, mode: 'solid-black' }],
      };
      const report = evaluatePreExport({
        pages: [coveredPage],
        scansByPage: { 'scan-1': scanResult },
        ignoredIds: new Set(),
      });
      expect(report.passed).toBe(true);
      const scanWarnings = report.findings.filter((f) => f.kind === PRE_EXPORT_FINDING.HIDDEN_TEXT_ON_SCAN);
      expect(scanWarnings).toHaveLength(1);
      expect(describePageWarning(scanWarnings)).toBe('Scan on page 1: check that the box covers the number.');
    }
  );
});
