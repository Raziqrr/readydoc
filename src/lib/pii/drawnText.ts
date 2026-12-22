import type { NormalizedRect } from '../types';
import { PII_GLYPH_ALIGN_TOLERANCE_EM, PII_LINE_BASELINE_TOLERANCE, PII_WORD_GAP_EM } from './constants';

/** Longest ligature (in characters, e.g. "ffi") one glyph may stand for. */
const MAX_LIGATURE_CHARS = 3;
/** Font units per em used by pdf.js for glyph advances and text-spacing adjustments. */
const GLYPH_UNITS_PER_EM = 1000;
/** `setHScale` is given in percent. */
const FULL_HORIZONTAL_SCALE = 100;
/** PDF text rendering modes that draw nothing: "invisible" and "clip only". */
const INVISIBLE_RENDERING_MODES: readonly unknown[] = [3, 7];
/** Key pdf.js uses for a font set through a graphics-state dictionary. */
const GRAPHICS_STATE_FONT_KEY = 'Font';
/** How far (in em) a glyph may step back over the one before it: kerning and overlapping accents. */
const MAX_STEP_BACK_EM = 1;

type Matrix = readonly number[];
type Point = readonly [number, number];
type AnnotationRect = readonly [number, number, number, number];

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** The pdf.js operators that decide where text goes and whether it shows (a subset of its `OPS`). */
export interface DrawingOperatorCodes {
  save: number;
  restore: number;
  transform: number;
  setGState: number;
  beginText: number;
  setFont: number;
  setCharSpacing: number;
  setWordSpacing: number;
  setHScale: number;
  setLeading: number;
  setTextRise: number;
  setTextRenderingMode: number;
  setTextMatrix: number;
  moveText: number;
  setLeadingMoveText: number;
  nextLine: number;
  showText: number;
  paintFormXObjectBegin: number;
  paintFormXObjectEnd: number;
  beginAnnotation: number;
  endAnnotation: number;
  paintImageXObject: number;
  paintImageMaskXObject: number;
  paintInlineImageXObject: number;
  paintImageXObjectRepeat: number;
  paintImageMaskXObjectRepeat: number;
  paintImageMaskXObjectGroup: number;
  paintInlineImageXObjectGroup: number;
}

export interface DrawingOperatorList {
  fnArray: ArrayLike<number>;
  argsArray: ArrayLike<unknown>;
}

/** One glyph where it is really drawn, in PDF points on the unrotated page. */
export interface DrawnGlyph {
  text: string;
  start: Point;
  end: Point;
  /** Font size as drawn. */
  em: number;
  /** Drawn but not visible, as in the hidden text layer of a scan. */
  invisible: boolean;
}

/** What an annotation or form field shows on the page, which may differ from its stored value. */
export interface DrawnAnnotation {
  rect: AnnotationRect;
  text: string;
  hasPicture: boolean;
}

export interface DrawnPage {
  /** In drawing order, without spaces. */
  glyphs: DrawnGlyph[];
  annotations: DrawnAnnotation[];
  /** The page itself draws a picture, such as a scan; pictures in annotations are not counted. */
  hasPicture: boolean;
}

interface PdfGlyph {
  unicode: string;
  width: number;
  isSpace?: boolean;
  /** Present only in fonts that run from top to bottom. */
  vmetric?: unknown;
}

interface TextState {
  ctm: Matrix;
  textMatrix: Matrix;
  x: number;
  y: number;
  lineX: number;
  lineY: number;
  charSpacing: number;
  wordSpacing: number;
  horizontalScale: number;
  leading: number;
  rise: number;
  fontSize: number;
  /** -1 when the font size is negative, which mirrors the text. */
  fontDirection: number;
  invisible: boolean;
}

const INITIAL_STATE: TextState = {
  ctm: IDENTITY,
  textMatrix: IDENTITY,
  x: 0,
  y: 0,
  lineX: 0,
  lineY: 0,
  charSpacing: 0,
  wordSpacing: 0,
  horizontalScale: 1,
  leading: 0,
  rise: 0,
  fontSize: 0,
  fontDirection: 1,
  invisible: false,
};

/** `inner` applied first, then `outer`. */
function multiply(outer: Matrix, inner: Matrix): Matrix {
  return [
    outer[0] * inner[0] + outer[2] * inner[1],
    outer[1] * inner[0] + outer[3] * inner[1],
    outer[0] * inner[2] + outer[2] * inner[3],
    outer[1] * inner[2] + outer[3] * inner[3],
    outer[0] * inner[4] + outer[2] * inner[5] + outer[4],
    outer[1] * inner[4] + outer[3] * inner[5] + outer[5],
  ];
}

const applyTo = (m: Matrix, x: number, y: number): Point => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

const isGlyph = (item: unknown): item is PdfGlyph =>
  typeof item === 'object' &&
  item !== null &&
  typeof (item as PdfGlyph).unicode === 'string' &&
  Number.isFinite((item as PdfGlyph).width);

/** pdf.js passes a matrix either as six arguments or as one array of six. */
const matrixFrom = (args: readonly unknown[]): Matrix => (args.length >= 6 ? args : args[0]) as Matrix;

function withFont(state: TextState, size: number): TextState {
  return { ...state, fontSize: Math.abs(size), fontDirection: size < 0 ? -1 : 1 };
}

function movedBy(state: TextState, dx: number, dy: number): TextState {
  const lineX = state.lineX + dx;
  const lineY = state.lineY + dy;
  return { ...state, lineX, lineY, x: lineX, y: lineY };
}

function atTextOrigin(state: TextState, textMatrix: Matrix): TextState {
  return { ...state, textMatrix, x: 0, y: 0, lineX: 0, lineY: 0 };
}

/** Places the glyphs of one `showText` and returns them with the state after it. */
function showGlyphs(state: TextState, items: readonly unknown[]): { glyphs: DrawnGlyph[]; state: TextState } {
  const toPage = multiply(state.ctm, state.textMatrix);
  const y = state.y + state.rise;
  const scale = state.horizontalScale * state.fontDirection;
  const em = state.fontSize * Math.hypot(toPage[2], toPage[3]);
  const glyphs: DrawnGlyph[] = [];
  let advance = 0;

  for (const item of items) {
    if (typeof item === 'number') {
      advance -= (item * state.fontSize) / GLYPH_UNITS_PER_EM; // a negative adjustment widens the gap
      continue;
    }
    if (!isGlyph(item)) continue;
    const width = (item.width * state.fontSize) / GLYPH_UNITS_PER_EM;
    const text = item.unicode.normalize('NFKC');
    // Text set from top to bottom is left out, so a match in it covers its whole run.
    if (text.trim() && !item.vmetric) {
      glyphs.push({
        text,
        start: applyTo(toPage, state.x + advance * scale, y),
        end: applyTo(toPage, state.x + (advance + width) * scale, y),
        em,
        invisible: state.invisible,
      });
    }
    const spacing = state.charSpacing + (item.isSpace ? state.wordSpacing : 0);
    advance += width + spacing * state.fontDirection;
  }
  return { glyphs, state: { ...state, x: state.x + advance * scale } };
}

/** Text of an annotation, with a space wherever its glyphs leave a gap or start a new line. */
function readGlyphs(glyphs: readonly DrawnGlyph[]): string {
  let text = '';
  glyphs.forEach((glyph, index) => {
    const previous = glyphs[index - 1];
    if (previous) {
      const gap = Math.hypot(glyph.start[0] - previous.end[0], glyph.start[1] - previous.end[1]);
      if (gap > glyph.em * PII_WORD_GAP_EM) text += ' ';
    }
    text += glyph.text;
  });
  return text;
}

/**
 * Follows the page's drawing operators the way pdf.js does when it paints, and reports each glyph where
 * it lands (letter spacing, word spacing, scaling and moves included) and what every annotation shows.
 */
export function readDrawnPage(operators: DrawingOperatorList, codes: DrawingOperatorCodes): DrawnPage {
  const pageGlyphs: DrawnGlyph[] = [];
  const annotations: DrawnAnnotation[] = [];
  const pictureCodes = [
    codes.paintImageXObject,
    codes.paintImageMaskXObject,
    codes.paintInlineImageXObject,
    codes.paintImageXObjectRepeat,
    codes.paintImageMaskXObjectRepeat,
    codes.paintImageMaskXObjectGroup,
    codes.paintInlineImageXObjectGroup,
  ];
  let hasPicture = false;
  let state = INITIAL_STATE;
  let saved: TextState[] = [];
  let open: { rect: AnnotationRect; glyphs: DrawnGlyph[]; hasPicture: boolean } | null = null;

  for (let i = 0; i < operators.fnArray.length; i += 1) {
    const rawArgs = operators.argsArray[i];
    const args: readonly unknown[] = Array.isArray(rawArgs) ? rawArgs : [];
    const code = operators.fnArray[i];
    if (pictureCodes.includes(code)) {
      if (open) open.hasPicture = true;
      else hasPicture = true;
    }

    switch (code) {
      case codes.save:
        saved.push(state);
        break;
      case codes.restore:
      case codes.paintFormXObjectEnd:
        state = saved.pop() ?? state;
        break;
      case codes.transform:
        state = { ...state, ctm: multiply(state.ctm, matrixFrom(args)) };
        break;
      case codes.paintFormXObjectBegin:
        saved.push(state);
        if (args[0]) state = { ...state, ctm: multiply(state.ctm, args[0] as Matrix) };
        break;
      case codes.setGState:
        for (const [key, value] of (args[0] ?? []) as Array<[string, unknown]>) {
          if (key === GRAPHICS_STATE_FONT_KEY && Array.isArray(value)) state = withFont(state, Number(value[1]));
        }
        break;
      case codes.beginAnnotation: {
        const [, rect, transform, matrix] = args as [unknown, AnnotationRect | undefined, Matrix, Matrix];
        saved = [];
        state = { ...INITIAL_STATE, ctm: multiply(transform ?? IDENTITY, matrix ?? IDENTITY) };
        open = rect ? { rect, glyphs: [], hasPicture: false } : null;
        break;
      }
      case codes.endAnnotation:
        if (open) annotations.push({ rect: open.rect, text: readGlyphs(open.glyphs), hasPicture: open.hasPicture });
        open = null;
        saved = [];
        state = INITIAL_STATE;
        break;
      case codes.beginText:
        state = atTextOrigin(state, IDENTITY);
        break;
      case codes.setTextMatrix:
        state = atTextOrigin(state, matrixFrom(args));
        break;
      case codes.setFont:
        state = withFont(state, Number(args[1]));
        break;
      case codes.setCharSpacing:
        state = { ...state, charSpacing: Number(args[0]) };
        break;
      case codes.setWordSpacing:
        state = { ...state, wordSpacing: Number(args[0]) };
        break;
      case codes.setHScale:
        state = { ...state, horizontalScale: Number(args[0]) / FULL_HORIZONTAL_SCALE };
        break;
      case codes.setLeading:
        state = { ...state, leading: -Number(args[0]) };
        break;
      case codes.setTextRise:
        state = { ...state, rise: Number(args[0]) };
        break;
      case codes.setTextRenderingMode:
        state = { ...state, invisible: INVISIBLE_RENDERING_MODES.includes(args[0]) };
        break;
      case codes.moveText:
        state = movedBy(state, Number(args[0]), Number(args[1]));
        break;
      case codes.setLeadingMoveText:
        state = movedBy({ ...state, leading: Number(args[1]) }, Number(args[0]), Number(args[1]));
        break;
      case codes.nextLine:
        state = movedBy(state, 0, state.leading);
        break;
      case codes.showText: {
        const shown = showGlyphs(state, (args[0] ?? []) as readonly unknown[]);
        state = shown.state;
        (open ? open.glyphs : pageGlyphs).push(...shown.glyphs);
        break;
      }
    }
  }
  return { glyphs: pageGlyphs, annotations, hasPicture };
}

/** A piece of page text as pdf.js reports it, in PDF points on the unrotated page. */
export interface TextPiece {
  text: string;
  origin: Point;
  /** Unit vector along the reading direction. */
  along: Point;
  width: number;
  /** Font size; the unit of the returned offsets. */
  em: number;
}

export interface PlacedText {
  /** Where each character starts, in em from the start of the piece; one extra entry marks the end. */
  offsets: number[];
  invisible: boolean;
}

/** Characters of `text` at `index` that `glyph` stands for, or 0 when it is a different character. */
function charsDrawnBy(glyph: DrawnGlyph, text: string, index: number): number {
  for (let length = Math.min(MAX_LIGATURE_CHARS, text.length - index); length > 0; length -= 1) {
    if (text.slice(index, index + length).normalize('NFKC') === glyph.text) return length;
  }
  return 0;
}

const isSpace = (char: string): boolean => /\s/.test(char);

/** Lines up `piece` with the glyphs from `first` on, or returns null when they are not the same text. */
function placeFrom(piece: TextPiece, glyphs: readonly DrawnGlyph[], first: number): (PlacedText & { next: number }) | null {
  const { text, origin, along, em } = piece;
  const position = ([x, y]: Point) => ((x - origin[0]) * along[0] + (y - origin[1]) * along[1]) / em;
  const width = piece.width / em;
  const offsets = new Array<number>(text.length + 1).fill(0);
  let next = first;
  let previousEnd = 0;
  let invisible = false;

  for (let i = 0; i < text.length; ) {
    if (isSpace(text[i])) {
      offsets[i] = previousEnd; // the gap starts where the last glyph ends
      i += 1;
      continue;
    }
    const glyph = glyphs[next];
    const consumed = glyph ? charsDrawnBy(glyph, text, i) : 0;
    if (consumed === 0) return null;
    const start = position(glyph.start);
    const end = position(glyph.end);
    if (start < previousEnd - MAX_STEP_BACK_EM || end > width + PII_GLYPH_ALIGN_TOLERANCE_EM) return null;
    for (let step = 0; step < consumed; step += 1) offsets[i + step] = start + ((end - start) * step) / consumed;
    if (glyph.invisible) invisible = true;
    previousEnd = end;
    next += 1;
    i += consumed;
  }

  // Proof that nothing was missed: the last glyph has to end where pdf.js says the text ends.
  const endsWithSpace = isSpace(text[text.length - 1]);
  if (!endsWithSpace && Math.abs(previousEnd - width) > PII_GLYPH_ALIGN_TOLERANCE_EM) return null;
  offsets[text.length] = width;
  return { offsets, invisible, next };
}

/**
 * Finds the drawn glyphs of each text piece. Both lists follow the page's drawing order, so the search
 * goes on from the last match. A piece that cannot be matched with certainty gets null.
 */
export function placeTextPieces(pieces: readonly TextPiece[], glyphs: readonly DrawnGlyph[]): Array<PlacedText | null> {
  let cursor = 0;
  return pieces.map((piece) => {
    const reach = piece.em * PII_LINE_BASELINE_TOLERANCE;
    const isNear = ({ start }: DrawnGlyph) => {
      const dx = start[0] - piece.origin[0];
      const dy = start[1] - piece.origin[1];
      const across = Math.abs(dy * piece.along[0] - dx * piece.along[1]);
      const ahead = dx * piece.along[0] + dy * piece.along[1];
      return across <= reach && ahead >= -reach && ahead <= piece.width + reach;
    };
    for (let step = 0; step < glyphs.length; step += 1) {
      const index = (cursor + step) % glyphs.length;
      if (!isNear(glyphs[index])) continue;
      const placed = placeFrom(piece, glyphs, index);
      if (!placed) continue;
      cursor = placed.next % glyphs.length;
      return { offsets: placed.offsets, invisible: placed.invisible };
    }
    return null;
  });
}

/** Turns an annotation's rectangle into a page share, given the page's viewport. */
export function annotationRect(
  rect: AnnotationRect,
  viewport: { transform: readonly number[]; width: number; height: number }
): NormalizedRect {
  const [ax, ay] = applyTo(viewport.transform, rect[0], rect[1]);
  const [bx, by] = applyTo(viewport.transform, rect[2], rect[3]);
  return {
    x: Math.min(ax, bx) / viewport.width,
    y: Math.min(ay, by) / viewport.height,
    width: Math.abs(bx - ax) / viewport.width,
    height: Math.abs(by - ay) / viewport.height,
  };
}
