import { createCanvas } from '@napi-rs/canvas';
import {
  degrees,
  PDFDocument,
  PDFName,
  PDFString,
  rgb,
  setTextRenderingMode,
  StandardFonts,
  type PDFDict,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import { REDTEAM_SECRETS } from '../secrets';

const PAGE_W = 612;
const PAGE_H = 792;
const { card: CARD } = REDTEAM_SECRETS;

/**
 * clean       - ReadyDoc must hide it: any leak fails the suite.
 * known-limit - a documented blind spot (nothing machine-readable to find); a leak is expected
 *               and reported, never failed. If it ever stops leaking, promote it to "clean".
 */
export type CarrierExpectation = 'clean' | 'known-limit';

export interface Carrier {
  id: string;
  name: string;
  expectation: CarrierExpectation;
  /** Why the expectation holds. */
  note: string;
  /** Builds the page; `withSecret=false` builds an identical page without the secret (a diff baseline). */
  build(withSecret: boolean): Promise<Uint8Array>;
}

async function newDocument() {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([PAGE_W, PAGE_H]);
  page.drawText('Account statement', { x: 50, y: 740, size: 16, font });
  page.drawText('Reference: ABC-7788   Balance: 1,234.00', { x: 50, y: 700, size: 12, font });
  return { pdf, font, page };
}

const secretOr = (withSecret: boolean, text: string) => (withSecret ? text : '');

async function textPng(text: string, px: number): Promise<Buffer> {
  const canvas = createCanvas(Math.round(px * 12), Math.round(px * 1.6));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  ctx.font = `${px}px Arial`;
  ctx.fillText(text, 6, px * 1.2);
  return canvas.toBuffer('image/png');
}

const SEGMENTS: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc',
  '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
};
const SEGMENT_POINTS: Record<string, [[number, number], [number, number]]> = {
  a: [[0, 2], [1, 2]], b: [[1, 2], [1, 1]], c: [[1, 1], [1, 0]], d: [[0, 0], [1, 0]],
  e: [[0, 0], [0, 1]], f: [[0, 1], [0, 2]], g: [[0, 1], [1, 1]],
};

/** Draws a digit as vector strokes (what "text converted to outlines" looks like). */
function drawStrokeDigit(page: PDFPage, digit: string, x: number, y: number, size: number) {
  for (const segment of SEGMENTS[digit] ?? '') {
    const [[x1, y1], [x2, y2]] = SEGMENT_POINTS[segment];
    page.drawLine({
      start: { x: x + x1 * size, y: y + y1 * size },
      end: { x: x + x2 * size, y: y + y2 * size },
      thickness: 2,
      color: rgb(0, 0, 0),
    });
  }
}

function addAnnotation(pdf: PDFDocument, page: PDFPage, annotation: PDFDict) {
  const ctx = pdf.context;
  const existing = page.node.get(PDFName.of('Annots'));
  const ref = ctx.register(annotation);
  if (existing) (ctx.lookup(existing) as unknown as { push(ref: unknown): void }).push(ref);
  else page.node.set(PDFName.of('Annots'), ctx.obj([ref]));
}

function appearanceStream(pdf: PDFDocument, font: PDFFont, text: string) {
  return pdf.context.stream(`BT /F1 14 Tf 2 6 Td (${text}) Tj ET`, {
    Type: 'XObject',
    Subtype: 'Form',
    BBox: [0, 0, 300, 24],
    Resources: { Font: { F1: font.ref } },
  });
}

/** Glyph advances (1/1000 em) of a font whose letters and digits are much narrower or wider than Arial's. */
interface FontWidths {
  baseFont: string;
  space: number;
  digit: number;
  upper: number;
  /** a to z */
  lower: readonly number[];
}

const CALIBRI_LIKE: FontWidths = {
  baseFont: 'Calibri', space: 226, digit: 507, upper: 560,
  lower: [479, 525, 423, 525, 498, 305, 471, 525, 229, 239, 455, 229, 799, 525, 527, 525, 525, 349, 391, 335, 525, 452, 715, 433, 453, 395],
};
const VERDANA_LIKE: FontWidths = {
  baseFont: 'Verdana', space: 352, digit: 636, upper: 690,
  lower: [601, 623, 521, 623, 596, 352, 623, 633, 274, 344, 592, 274, 973, 633, 607, 623, 623, 427, 521, 394, 633, 592, 818, 592, 592, 525],
};

const FIRST_CHAR = 32;
const LAST_CHAR = 126;

function advanceOf(font: FontWidths, ch: string): number {
  if (/[a-z]/.test(ch)) return font.lower[ch.charCodeAt(0) - 'a'.charCodeAt(0)];
  if (/\d/.test(ch)) return font.digit;
  return /[A-Z]/.test(ch) ? font.upper : font.space;
}

/**
 * One text run, `before + secret + after`, in a font that only exists as a width table (no font file is
 * needed). Without the secret, a gap of the same width keeps the words after it in place.
 */
async function drawInFont(font: FontWidths, before: string, secret: string, after: string, withSecret: boolean) {
  const { pdf, page } = await newDocument();
  const widths = Array.from({ length: LAST_CHAR - FIRST_CHAR + 1 }, (_, i) => advanceOf(font, String.fromCharCode(FIRST_CHAR + i)));
  const fontRef = pdf.context.register(
    pdf.context.obj({
      Type: 'Font', Subtype: 'TrueType', BaseFont: font.baseFont, Encoding: 'WinAnsiEncoding',
      FirstChar: FIRST_CHAR, LastChar: LAST_CHAR, Widths: widths,
      FontDescriptor: {
        Type: 'FontDescriptor', FontName: font.baseFont, Flags: 32, FontBBox: [-500, -300, 1200, 1000],
        ItalicAngle: 0, Ascent: 750, Descent: -250, CapHeight: 650, StemV: 80,
      },
    })
  );
  page.node.setFontDictionary(PDFName.of('FWidths'), fontRef);
  const secretWidth = [...secret].reduce((sum, ch) => sum + advanceOf(font, ch), 0);
  const middle = withSecret ? `(${secret})` : `${-secretWidth}`;
  const stream = pdf.context.stream(`BT /FWidths 14 Tf 50 600 Td [(${before}) ${middle} (${after})] TJ ET`);
  page.node.addContentStream(pdf.context.register(stream));
  return pdf.save();
}

/** Marks a piece of a line as secret for {@link drawLine}. */
const secret = (text: string) => ({ secret: text });

/**
 * One line of text whose secrets are painted white in the baseline page, so every other word stays
 * where it is. `operators` sets the spacing under test, e.g. "1.5 Tc" for letter spacing.
 */
async function drawLine(pieces: Array<string | { secret: string }>, withSecret: boolean, size: number, operators = '') {
  const { pdf, font, page } = await newDocument();
  page.node.setFontDictionary(PDFName.of('FLine'), font.ref);
  const shown = pieces.map((piece) =>
    typeof piece === 'string' ? `0 g (${piece}) Tj` : `${withSecret ? '0 g' : '1 g'} (${piece.secret}) Tj`
  );
  const stream = pdf.context.stream(`BT /FLine ${size} Tf ${operators} 50 600 Td ${shown.join(' ')} ET`);
  page.node.addContentStream(pdf.context.register(stream));
  return pdf.save();
}

const DIGIT_NAMES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
/** Digits of the font below, in 1/1000 em: they hang below the line, as in Georgia or Corbel. */
const HANGING_DIGIT = { advance: 550, left: 60, bottom: -210, width: 430, height: 660, stroke: 90 };

/** A number in a font whose digits hang below the line. The font is drawn here, so no font file is needed. */
async function drawHangingDigits(number: string, withSecret: boolean) {
  const { pdf, page } = await newDocument();
  const ctx = pdf.context;
  const { advance, left, bottom, width, height, stroke } = HANGING_DIGIT;
  const outline = `${advance} 0 ${left} ${bottom} ${left + width} ${bottom + height} d1 ${stroke} w ${left + stroke / 2} ${bottom + stroke / 2} ${width - stroke} ${height - stroke} re S`;
  const shape = ctx.register(ctx.stream(outline));
  const blank = ctx.register(ctx.stream(`${advance} 0 0 0 0 0 d1`));
  const [space, zero] = [' ', '0'].map((ch) => ch.charCodeAt(0));
  const font = ctx.register(
    ctx.obj({
      Type: 'Font', Subtype: 'Type3', FontBBox: [0, -300, 1000, 1000], FontMatrix: [0.001, 0, 0, 0.001, 0, 0],
      CharProcs: { space: blank, ...Object.fromEntries(DIGIT_NAMES.map((name) => [name, shape])) },
      Encoding: { Type: 'Encoding', Differences: [space, 'space', zero, ...DIGIT_NAMES] },
      FirstChar: space, LastChar: zero + 9, Widths: Array.from({ length: zero + 10 - space }, () => advance), Resources: {},
    } as never)
  );
  page.node.setFontDictionary(PDFName.of('FHanging'), font);
  page.node.addContentStream(
    ctx.register(ctx.stream(`${withSecret ? '0 g' : '1 g'} BT /FHanging 14 Tf 50 600 Td (${number}) Tj ET`))
  );
  return pdf.save();
}

/** An annotation that shows the card number, while what is stored in it says something else. */
function shownByAnnotation(id: string, name: string, entries: () => object): Carrier {
  return {
    id,
    name,
    expectation: 'clean',
    note: 'What is stored in an annotation may differ from what it draws; only the drawing counts.',
    build: async (s) => {
      const { pdf, font, page } = await newDocument();
      if (s) {
        addAnnotation(
          pdf,
          page,
          pdf.context.obj({
            Type: 'Annot', Rect: [50, 590, 350, 614], F: 4,
            AP: { N: pdf.context.register(appearanceStream(pdf, font, CARD)) },
            ...entries(),
          } as never) as unknown as PDFDict
        );
        pdf.catalog.set(PDFName.of('AcroForm'), pdf.context.obj({ Fields: page.node.get(PDFName.of('Annots')) } as never));
      }
      return pdf.save();
    },
  };
}

const DROPDOWN_FLAG = 131072;

export const CARRIERS: Carrier[] = [
  {
    id: 'letter-spacing',
    name: 'Letter spacing set in the PDF',
    expectation: 'clean',
    note: 'The spacing is a text setting, not part of the glyph widths.',
    build: (s) => drawLine(['illicit filling bill till ', secret(CARD), ' THANK YOU'], s, 12, '1.5 Tc'),
  },
  {
    id: 'word-spacing',
    name: 'Justified line (word spacing set in the PDF)',
    expectation: 'clean',
    note: 'Justified text stretches its spaces.',
    build: (s) => drawLine(['Please charge it to my new card no ', secret(CARD), ' before May'], s, 12, '6 Tw'),
  },
  {
    id: 'hanging-digits',
    name: 'Digits that hang below the line',
    expectation: 'clean',
    note: 'Georgia, Corbel and others draw 3, 4, 5, 7 and 9 below the baseline.',
    build: (s) => drawHangingDigits(CARD, s),
  },
  shownByAnnotation('stamp', 'Stamp with another comment', () => ({ Subtype: 'Stamp', Contents: PDFString.of('Approved') })),
  shownByAnnotation('signature-field', 'Signature field appearance', () => ({
    Subtype: 'Widget', FT: 'Sig', T: PDFString.of('signature'),
  })),
  shownByAnnotation('note-with-other-text', 'Text note whose comment says something else', () => ({
    Subtype: 'FreeText', DA: PDFString.of('/F1 14 Tf 0 g'), Contents: PDFString.of('see box'),
  })),
  shownByAnnotation('dropdown-code', 'Dropdown that stores a code', () => ({
    Subtype: 'Widget', FT: 'Ch', Ff: DROPDOWN_FLAG, T: PDFString.of('account'), V: PDFString.of('b2'),
    Opt: [[PDFString.of('b2'), PDFString.of(CARD)]],
  })),
  {
    id: 'highlight-over-text',
    name: 'Tall highlight with a comment over the secrets',
    expectation: 'clean',
    note: 'An annotation taller than a line must not disturb how the text under it is read.',
    build: async (s) => {
      const { pdf, font, page } = await newDocument();
      page.drawText(`Card: ${secretOr(s, CARD)}`, { x: 50, y: 600, size: 14, font });
      page.drawText(`Email: ${secretOr(s, REDTEAM_SECRETS.email)}`, { x: 50, y: 580, size: 14, font });
      page.drawText(`IC: ${secretOr(s, REDTEAM_SECRETS.nationalId)}`, { x: 50, y: 560, size: 14, font });
      const [left, bottom, right, top] = [48, 552, 300, 616];
      addAnnotation(
        pdf,
        page,
        pdf.context.obj({
          Type: 'Annot', Subtype: 'Highlight', Rect: [left, bottom, right, top], F: 4, C: [1, 1, 0],
          QuadPoints: [left, top, right, top, left, bottom, right, bottom],
          Contents: PDFString.of('please check this'),
        })
      );
      return pdf.save();
    },
  },
  {
    id: 'narrow-font-widths',
    name: 'Font with narrow letters (Calibri-like widths)',
    expectation: 'clean',
    note: 'Box edges must follow the document font, not a generic one.',
    build: (s) => drawInFont(CALIBRI_LIKE, 'illicit filling bill till ', CARD, ' THANK YOU', s),
  },
  {
    id: 'wide-font-widths',
    name: 'Font with wide letters (Verdana-like widths)',
    expectation: 'clean',
    note: 'Box edges must follow the document font, not a generic one.',
    build: (s) => drawInFont(VERDANA_LIKE, 'summary memo from my mum ', CARD, ' THANK YOU', s),
  },
  {
    id: 'page-text',
    name: 'Plain page text (control)',
    expectation: 'clean',
    note: 'Ordinary text layer: the baseline case.',
    build: async (s) => {
      const { pdf, font, page } = await newDocument();
      page.drawText(`Card: ${secretOr(s, CARD)}`, { x: 50, y: 600, size: 14, font });
      return pdf.save();
    },
  },
  {
    id: 'multi-secret-line',
    name: 'Card, email and national ID on one line',
    expectation: 'clean',
    note: 'Several secrets in one run must each be covered.',
    build: (s) =>
      drawLine(
        ['Jane Tan ', secret(REDTEAM_SECRETS.email), '  IC ', secret(REDTEAM_SECRETS.nationalId), '  Card ', secret(CARD)],
        s,
        11
      ),
  },
  {
    id: 'long-proportional-run',
    name: 'Long proportional-font run',
    expectation: 'clean',
    note: 'Box edges must follow glyph widths, not character counts.',
    build: async (s) => {
      const { pdf, font, page } = await newDocument();
      page.drawText(`Payment received from the card holder ending with the full number ${secretOr(s, CARD)}`, {
        x: 50, y: 600, size: 14, font,
      });
      return pdf.save();
    },
  },
  {
    id: 'narrow-glyphs-before',
    name: 'Narrow glyphs before the secret',
    expectation: 'clean',
    note: 'Worst case for equal-width estimates: lots of i and l before the match.',
    build: async (s) => {
      const { pdf, font, page } = await newDocument();
      page.drawText(`Illinois lilies still illuminate Phillip's illicit bill ${secretOr(s, CARD)}`, {
        x: 50, y: 600, size: 14, font,
      });
      return pdf.save();
    },
  },
  {
    id: 'rotated-45',
    name: 'Text rotated 45 degrees',
    expectation: 'clean',
    note: 'Diagonal text needs a rotated bounding box.',
    build: async (s) => {
      const { pdf, font, page } = await newDocument();
      page.drawText(`Card: ${secretOr(s, CARD)}`, { x: 150, y: 300, size: 14, font, rotate: degrees(45) });
      return pdf.save();
    },
  },
  {
    id: 'rotated-90',
    name: 'Text rotated 90 degrees',
    expectation: 'clean',
    note: 'Vertical text reads along the page height.',
    build: async (s) => {
      const { pdf, font, page } = await newDocument();
      page.drawText(`Card: ${secretOr(s, CARD)}`, { x: 400, y: 300, size: 14, font, rotate: degrees(90) });
      return pdf.save();
    },
  },
  {
    id: 'one-run-per-char-natural',
    name: 'One text run per character, natural spacing',
    expectation: 'clean',
    note: 'Producers that position every glyph separately.',
    build: async (s) => {
      const { pdf, font, page } = await newDocument();
      let x = 50;
      for (const ch of `Card: ${secretOr(s, CARD)}`) {
        page.drawText(ch, { x, y: 600, size: 14, font });
        x += font.widthOfTextAtSize(ch, 14);
      }
      return pdf.save();
    },
  },
  {
    id: 'letter-spaced',
    name: 'Letter-spaced text (one run per character, wide gaps)',
    expectation: 'clean',
    note: 'A reader sees one number; the scanner has to glue the pieces.',
    build: async (s) => {
      const { pdf, font, page } = await newDocument();
      let x = 50;
      for (const ch of `Card: ${secretOr(s, CARD)}`) {
        page.drawText(ch, { x, y: 600, size: 14, font });
        x += 11;
      }
      return pdf.save();
    },
  },
  {
    id: 'wrapped-two-lines',
    name: 'Number wrapped over two lines',
    expectation: 'clean',
    note: 'Wrapped paragraphs split a number across lines.',
    build: async (s) => {
      const { pdf, font, page } = await newDocument();
      page.drawText(`Card: ${secretOr(s, '4111 1111')}`, { x: 50, y: 600, size: 14, font });
      page.drawText(secretOr(s, '1111 1111'), { x: 50, y: 584, size: 14, font });
      return pdf.save();
    },
  },
  {
    id: 'acroform-field',
    name: 'AcroForm text field value',
    expectation: 'clean',
    note: 'Stored in the form, not the page text; read through annotations.',
    build: async (s) => {
      const { pdf, font, page } = await newDocument();
      if (s) {
        const form = pdf.getForm();
        const field = form.createTextField('card');
        field.setText(CARD);
        field.addToPage(page, { x: 50, y: 590, width: 300, height: 24, font, borderWidth: 0 });
        form.updateFieldAppearances(font);
      }
      return pdf.save();
    },
  },
  {
    id: 'freetext-annotation',
    name: 'FreeText annotation',
    expectation: 'clean',
    note: 'A typed-on comment: separate from page text.',
    build: async (s) => {
      const { pdf, font, page } = await newDocument();
      if (s) {
        const ctx = pdf.context;
        addAnnotation(
          pdf,
          page,
          ctx.obj({
            Type: 'Annot',
            Subtype: 'FreeText',
            Rect: [50, 590, 350, 614],
            Contents: PDFString.of(CARD),
            DA: PDFString.of('/Helv 14 Tf 0 g'),
            F: 4,
            AP: { N: ctx.register(appearanceStream(pdf, font, CARD)) },
          })
        );
      }
      return pdf.save();
    },
  },
  {
    id: 'form-xobject',
    name: 'Text inside a Form XObject',
    expectation: 'clean',
    note: 'Reusable page fragments hide text one level down.',
    build: async (s) => {
      const source = await PDFDocument.create();
      const sourceFont = await source.embedFont(StandardFonts.Helvetica);
      const fragment = source.addPage([300, 40]);
      fragment.drawText(`Card: ${secretOr(s, CARD)}`, { x: 4, y: 12, size: 14, font: sourceFont });
      const { pdf, page } = await newDocument();
      page.drawPage(await pdf.embedPage(fragment), { x: 50, y: 590 });
      return pdf.save();
    },
  },
  {
    id: 'tiny-font',
    name: 'Tiny 1.5 pt text',
    expectation: 'clean',
    note: 'Microprint is still text a scanner reads.',
    build: async (s) => {
      const { pdf, font, page } = await newDocument();
      page.drawText(`Card: ${secretOr(s, CARD)}`, { x: 50, y: 600, size: 1.5, font });
      return pdf.save();
    },
  },
  {
    id: 'white-on-white',
    name: 'White-on-white hidden text',
    expectation: 'clean',
    note: 'Invisible on screen; rasterising removes it, and the scanner covers it anyway.',
    build: async (s) => {
      const { pdf, font, page } = await newDocument();
      page.drawText(`Card: ${secretOr(s, CARD)}`, { x: 50, y: 600, size: 14, font, color: rgb(1, 1, 1) });
      return pdf.save();
    },
  },
  {
    id: 'off-page',
    name: 'Text positioned off the page',
    expectation: 'clean',
    note: 'Outside the page box: never rendered, so never exported.',
    build: async (s) => {
      const { pdf, font, page } = await newDocument();
      page.drawText(`Card: ${secretOr(s, CARD)}`, { x: 700, y: -40, size: 14, font });
      return pdf.save();
    },
  },
  {
    id: 'ocr-layer-over-image',
    name: 'Scanned image with an invisible OCR text layer (render mode 3)',
    expectation: 'clean',
    note: 'The usual searchable-scan structure: text layer present, secret also drawn as pixels.',
    build: async (s) => {
      const { pdf, font, page } = await newDocument();
      const image = await pdf.embedPng(await textPng(`Card: ${secretOr(s, CARD)}`, 40));
      page.drawImage(image, { x: 50, y: 570, width: image.width / 2.5, height: image.height / 2.5 });
      page.pushOperators(setTextRenderingMode(3));
      page.drawText(`Card: ${secretOr(s, CARD)}`, { x: 56, y: 580, size: 14, font });
      page.pushOperators(setTextRenderingMode(0));
      return pdf.save();
    },
  },
  {
    id: 'image-of-text',
    name: 'Picture of text (no text layer for it)',
    expectation: 'known-limit',
    note: 'No machine-readable text exists, so nothing can be auto-detected. The user must box it by eye.',
    build: async (s) => {
      const { pdf, page } = await newDocument();
      const image = await pdf.embedPng(await textPng(`Card: ${secretOr(s, CARD)}`, 40));
      page.drawImage(image, { x: 50, y: 570, width: image.width / 2.5, height: image.height / 2.5 });
      return pdf.save();
    },
  },
  {
    id: 'vector-outlined-digits',
    name: 'Digits drawn as vector outlines',
    expectation: 'known-limit',
    note: 'Text converted to outlines has no characters left. Humans can read it; software cannot.',
    build: async (s) => {
      const { pdf, page } = await newDocument();
      if (s) {
        let x = 50;
        for (const ch of CARD) {
          if (ch !== ' ') drawStrokeDigit(page, ch, x, 590, 10);
          x += ch === ' ' ? 10 : 17;
        }
      }
      return pdf.save();
    },
  },
];
