import { createAbortError, isAbortError, mapWithConcurrency } from '../async';
import { boundingRect, clampRect } from '../geometry';
import type { CanvasFactory, DocumentPage, NormalizedRect } from '../types';
import {
  getPiiScanConcurrency,
  PII_AXIS_ALIGNED_MAX_SINE,
  PII_BOX_PAD_MIN_EM,
  PII_BOX_PAD_ALONG_EM,
  PII_BOX_PAD_CROSS_EM,
  PII_BOX_PAD_RUN_SHARE,
  PII_DUPLICATE_OVERLAP_RATIO,
  PII_FALLBACK_PAD_X,
  PII_FALLBACK_PAD_Y,
  PII_GLYPH_ASCENT_EM,
  PII_GLYPH_TOLERANCE_ALONG_EM,
  PII_GLYPH_TOLERANCE_CROSS_EM,
  PII_JOIN_WINDOW_CHARS,
  PII_LINE_BASELINE_TOLERANCE,
  PII_LINE_SORT_TOLERANCE,
  PII_MIN_SLICE_FRACTION,
  PII_MIN_WORD_GAP,
  PII_PLAIN_ASCII_TEXT,
  PII_RUN_ASCENT_EM,
  PII_RUN_DESCENT_EM,
  PII_SINGLE_CHAR_TOKEN_MIN_COUNT,
  PII_UNDRAWN_ANNOTATION_TYPES,
  PII_WORD_GAP_EM,
  PII_WRAP_MAX_LINE_GAP,
} from './constants';
import { annotationRect, placeTextPieces, readDrawnPage, type DrawnPage, type TextPiece } from './drawnText';
import { getDefaultCanvasFactory, snapHiddenMatchesToPageInk } from './inkSnap';
import { normalizeForScan } from './normalize';
import { MAX_SCAN_LINE_LENGTH, PII_RULES } from './rules';
import {
  buildMeasureFontCss,
  charCountMeasurer,
  getDefaultTextMeasurer,
  type TextWidthMeasurer,
} from './textMeasure';
import type {
  PdfTextRun,
  PiiDetectorRule,
  PiiMatch,
  PiiMatchPart,
  PiiPageScanResult,
  TextRunDirection,
} from './types';

export const MAX_VALIDATED_MATCHES_PER_LINE = 200;
export const MAX_SCAN_ITERATIONS_PER_LINE = 1000;

export interface PiiScanOptions {
  /** Places match boundaries by glyph width. Defaults to equal-width characters. */
  measurer?: TextWidthMeasurer;
  /** Optional 2D canvas factory used to snap invisible OCR matches to rendered glyph ink. */
  canvasFactory?: CanvasFactory;
}

export interface DocumentScanOptions extends PiiScanOptions {
  /** Stops scanning (rejecting with an AbortError) when aborted. */
  signal?: AbortSignal;
  /** Called with each page's result as soon as that page is scanned. */
  onPageScanned?: (page: DocumentPage, result: PiiPageScanResult) => void;
  /** Called for a page that could not be read. It gets no result, and the other pages are still scanned. */
  onPageFailed?: (page: DocumentPage, error: unknown) => void;
  /** Pages scanned at once per PDF. Defaults to a device-based value. */
  concurrency?: number;
}

interface IndexedRunSegment {
  run: PdfTextRun;
  /** Offsets of this segment inside the scanned line text. */
  start: number;
  end: number;
  /** Index inside the run's normalized text that `start` corresponds to. */
  runOffset: number;
  /** Normalized-character -> original run text offsets (see normalizeForScan). */
  starts: number[];
  ends: number[];
  /** 0 for the first line of a scanned text, 1 for the line it was joined with. */
  lineIndex: number;
}

interface IndexedLine {
  lineText: string;
  segments: IndexedRunSegment[];
  truncated: boolean;
}

interface TextLineGroup {
  runs: PdfTextRun[];
  baselineCenter: number;
  thickness: number;
  direction: TextRunDirection;
  /** An annotation or form field: scanned on its own, never as part of the page's lines. */
  isAnnotation?: boolean;
}

interface EdgeInsets {
  x: number;
  y: number;
}

/** Where one run's share of a match sits. */
interface RunSlice {
  box: NormalizedRect;
  glyphs: NormalizedRect;
  /** Trimmed off the glyph rectangle before it is judged as covered or not. */
  tolerance: EdgeInsets;
}

interface MatchCandidate extends PiiMatch {
  parts: PiiMatchPart[];
  priority: number;
  crossesLines: boolean;
  isAnnotation: boolean;
  spanStart: number;
  spanEnd: number;
  /** Candidates only share text coordinates with others from the same variant. */
  variant: string;
}

function makeMatchId(category: string, rect: { x: number; y: number }): string {
  const rx = Math.round(rect.x * 1000);
  const ry = Math.round(rect.y * 1000);
  return `pii-${category}-${rx}-${ry}-${Math.random().toString(36).slice(2, 6)}`;
}

function isVerticalDir(dir: TextRunDirection | undefined): boolean {
  return dir === 'ttb' || dir === 'btt';
}

/**
 * Page text grouped into visual lines, followed by each annotation as a line of its own. An annotation
 * can be taller than several lines of text, so grouping it with them would shuffle their words.
 */
function buildTextLines(runs: PdfTextRun[]): TextLineGroup[] {
  const annotationLines = runs
    .filter((run) => run.atomic && run.text.length > 0)
    .map((run): TextLineGroup => ({
      runs: [run],
      baselineCenter: run.rawRect.y + run.rawRect.height / 2,
      thickness: run.rawRect.height,
      direction: 'ltr',
      isAnnotation: true,
    }));
  return [...groupRunsIntoLines(runs.filter((run) => !run.atomic)), ...annotationLines];
}

function groupRunsIntoLines(runs: PdfTextRun[]): TextLineGroup[] {
  const nonEmpty = runs.filter((r) => r.text.length > 0);
  if (nonEmpty.length === 0) return [];

  const groupsByDir = new Map<TextRunDirection, PdfTextRun[]>();
  for (const r of nonEmpty) {
    const dir = r.direction ?? 'ltr';
    const arr = groupsByDir.get(dir) ?? [];
    arr.push(r);
    groupsByDir.set(dir, arr);
  }

  const lines: TextLineGroup[] = [];
  for (const [dir, dirRuns] of groupsByDir.entries()) {
    const vert = isVerticalDir(dir);
    const sorted = [...dirRuns].sort((a, b) => {
      const baseA = vert ? a.rawRect.x + a.rawRect.width / 2 : a.rawRect.y + a.rawRect.height / 2;
      const baseB = vert ? b.rawRect.x + b.rawRect.width / 2 : b.rawRect.y + b.rawRect.height / 2;
      const thickMax = vert
        ? Math.max(a.rawRect.width, b.rawRect.width)
        : Math.max(a.rawRect.height, b.rawRect.height);
      if (Math.abs(baseA - baseB) > thickMax * PII_LINE_SORT_TOLERANCE) {
        return baseA - baseB;
      }
      if (dir === 'rtl') return b.rawRect.x - a.rawRect.x;
      if (dir === 'btt') return b.rawRect.y - a.rawRect.y;
      if (dir === 'ttb') return a.rawRect.y - b.rawRect.y;
      return a.rawRect.x - b.rawRect.x;
    });

    const dirLines: TextLineGroup[] = [];
    for (const run of sorted) {
      const base = vert ? run.rawRect.x + run.rawRect.width / 2 : run.rawRect.y + run.rawRect.height / 2;
      const thick = vert ? run.rawRect.width : run.rawRect.height;
      const last = dirLines[dirLines.length - 1];
      if (last && Math.abs(base - last.baselineCenter) <= Math.max(last.thickness, thick) * PII_LINE_BASELINE_TOLERANCE) {
        last.runs.push(run);
        last.thickness = Math.max(last.thickness, thick);
      } else {
        dirLines.push({ runs: [run], baselineCenter: base, thickness: thick, direction: dir });
      }
    }

    for (const line of dirLines) {
      line.runs.sort((a, b) => {
        if (dir === 'rtl') return b.rawRect.x - a.rawRect.x;
        if (dir === 'btt') return b.rawRect.y - a.rawRect.y;
        if (dir === 'ttb') return a.rawRect.y - b.rawRect.y;
        return a.rawRect.x - b.rawRect.x;
      });
      lines.push(line);
    }
  }

  return lines;
}

/** Empty space (in em) between a match and the nearest character on each side of it in the same run. */
function gapsAround(run: PdfTextRun, origStart: number, origEnd: number): { before: number; after: number } {
  const offsets = run.glyphOffsets;
  if (!offsets) return { before: 0, after: 0 };
  let previousEnd = origStart;
  while (previousEnd > 0 && /\s/.test(run.text[previousEnd - 1])) previousEnd -= 1;
  let nextStart = origEnd;
  while (nextStart < run.text.length && /\s/.test(run.text[nextStart])) nextStart += 1;
  return {
    before: previousEnd > 0 ? offsets[origStart] - offsets[previousEnd] : Infinity,
    after: nextStart < run.text.length ? offsets[nextStart] - offsets[origEnd] : Infinity,
  };
}

/** Safety margin (page share) before, after and across one run's slice. */
function slicePadding(run: PdfTextRun, origStart: number, origEnd: number) {
  if (run.emX === undefined || run.emY === undefined) {
    const [along, cross] = isVerticalDir(run.direction)
      ? [PII_FALLBACK_PAD_Y, PII_FALLBACK_PAD_X]
      : [PII_FALLBACK_PAD_X, PII_FALLBACK_PAD_Y];
    return { before: along, after: along, cross };
  }
  const vertical = isVerticalDir(run.direction);
  const alongEm = vertical ? run.emY : run.emX;
  const cross = PII_BOX_PAD_CROSS_EM * (vertical ? run.emX : run.emY);

  if (!run.glyphOffsets || run.positionIsGuess) {
    const runLength = vertical ? run.rawRect.height : run.rawRect.width;
    const along = PII_BOX_PAD_ALONG_EM * alongEm + PII_BOX_PAD_RUN_SHARE * runLength;
    return { before: along, after: along, cross };
  }
  // The glyphs' real place is known, so stop before the neighbouring word.
  const gaps = gapsAround(run, origStart, origEnd);
  const upTo = (gap: number) => Math.max(PII_BOX_PAD_MIN_EM, Math.min(PII_BOX_PAD_ALONG_EM, gap)) * alongEm;
  return { before: upTo(gaps.before), after: upTo(gaps.after), cross };
}

/** Grows a slice by its margins; "before" and "after" follow the reading direction. */
function padSlice(
  slice: NormalizedRect,
  direction: TextRunDirection | undefined,
  { before, after, cross }: { before: number; after: number; cross: number }
): NormalizedRect {
  const reversed = direction === 'rtl' || direction === 'btt';
  const [low, high] = reversed ? [after, before] : [before, after];
  return isVerticalDir(direction)
    ? { x: slice.x - cross, y: slice.y - low, width: slice.width + cross * 2, height: slice.height + low + high }
    : { x: slice.x - low, y: slice.y - cross, width: slice.width + low + high, height: slice.height + cross * 2 };
}

/** Where `[origStart, origEnd)` starts and ends along the run, as shares (0..1) of its length. */
function sliceFractions(
  run: PdfTextRun,
  origStart: number,
  origEnd: number,
  measurer: TextWidthMeasurer
): [number, number] {
  if (run.atomic) return [0, 1];

  let start: number;
  let end: number;
  if (run.glyphOffsets === null) return [0, 1]; // position unknown: cover the whole run rather than guess
  if (run.glyphOffsets) {
    const offsets = run.glyphOffsets;
    const total = offsets[run.text.length];
    start = offsets[origStart] / total;
    end = offsets[origEnd] / total;
  } else {
    const fontCss = run.fontCss ?? '';
    const active = run.fontCss ? measurer : charCountMeasurer;
    const total = active.measure(run.text, fontCss);
    if (!(total > 0)) return [0, 1];
    start = active.measure(run.text.slice(0, origStart), fontCss) / total;
    end = active.measure(run.text.slice(0, origEnd), fontCss) / total;
  }
  const from = Math.min(1, Math.max(0, start));
  return [from, Math.min(1, Math.max(from + PII_MIN_SLICE_FRACTION, end))];
}

/** The run's rectangle cut to a share of its length along the reading direction. */
function cutAlongRun(run: PdfTextRun, from: number, to: number): NormalizedRect {
  const { x, y, width, height } = run.rawRect;
  switch (run.direction ?? 'ltr') {
    case 'rtl':
      return { x: x + width * (1 - to), y, width: width * (to - from), height };
    case 'ttb':
      return { x, y: y + height * from, width, height: height * (to - from) };
    case 'btt':
      return { x, y: y + height * (1 - to), width, height: height * (to - from) };
    default:
      return { x: x + width * from, y, width: width * (to - from), height };
  }
}

/** Trims the empty space above the glyphs off a slice, when it is known which side is up. */
function trimToGlyphHeight(rect: NormalizedRect, run: PdfTextRun, text: string): NormalizedRect {
  if (!run.topSide) return rect;
  const runHeightEm = PII_RUN_ASCENT_EM + PII_RUN_DESCENT_EM;
  // Only the top is trimmed: digits hang below the line in some fonts, and a PDF does not say in which.
  const above = PII_PLAIN_ASCII_TEXT.test(text) ? (PII_RUN_ASCENT_EM - PII_GLYPH_ASCENT_EM) / runHeightEm : 0;
  const share = 1 - above;
  switch (run.topSide) {
    case 'top':
      return { ...rect, y: rect.y + rect.height * above, height: rect.height * share };
    case 'bottom':
      return { ...rect, height: rect.height * share };
    case 'left':
      return { ...rect, x: rect.x + rect.width * above, width: rect.width * share };
    case 'right':
      return { ...rect, width: rect.width * share };
  }
}

function coverageTolerance(run: PdfTextRun): EdgeInsets {
  if (run.atomic || run.emX === undefined || run.emY === undefined) return { x: 0, y: 0 };
  return isVerticalDir(run.direction)
    ? { x: PII_GLYPH_TOLERANCE_CROSS_EM * run.emX, y: PII_GLYPH_TOLERANCE_ALONG_EM * run.emY }
    : { x: PII_GLYPH_TOLERANCE_ALONG_EM * run.emX, y: PII_GLYPH_TOLERANCE_CROSS_EM * run.emY };
}

/**
 * Places `[origStart, origEnd)` of the run's original text on the page: a padded box to draw, and the
 * glyphs that box has to hide.
 */
function sliceRun(run: PdfTextRun, origStart: number, origEnd: number, measurer: TextWidthMeasurer): RunSlice {
  const [from, to] = sliceFractions(run, origStart, origEnd, measurer);
  const slice = cutAlongRun(run, from, to);
  const glyphs = trimToGlyphHeight(slice, run, run.text.slice(origStart, origEnd));
  // A picture under a hidden text layer may be taller than that text, so it keeps the full line height.
  const cover = run.positionIsGuess ? slice : glyphs;
  return {
    box: padSlice(cover, run.direction, slicePadding(run, origStart, origEnd)),
    glyphs,
    tolerance: coverageTolerance(run),
  };
}

function rectsOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  const ix1 = Math.max(a.x, b.x);
  const iy1 = Math.max(a.y, b.y);
  const ix2 = Math.min(a.x + a.width, b.x + b.width);
  const iy2 = Math.min(a.y + a.height, b.y + b.height);
  if (ix2 <= ix1 || iy2 <= iy1) return false;
  const inter = (ix2 - ix1) * (iy2 - iy1);
  const minArea = Math.max(1e-6, Math.min(a.width * a.height, b.width * b.height));
  return inter / minArea >= PII_DUPLICATE_OVERLAP_RATIO;
}

function indexLineSegments(line: TextLineGroup): IndexedLine {
  const segments: IndexedRunSegment[] = [];
  let lineText = '';
  let truncated = false;
  const dir = line.direction;

  for (let i = 0; i < line.runs.length; i += 1) {
    const run = line.runs[i];
    const normalized = normalizeForScan(run.text);
    if (i > 0 && lineText.length < MAX_SCAN_LINE_LENGTH) {
      const prev = line.runs[i - 1];
      let gap = 0;
      if (dir === 'rtl') gap = prev.rawRect.x - (run.rawRect.x + run.rawRect.width);
      else if (dir === 'ttb') gap = run.rawRect.y - (prev.rawRect.y + prev.rawRect.height);
      else if (dir === 'btt') gap = prev.rawRect.y - (run.rawRect.y + run.rawRect.height);
      else gap = run.rawRect.x - (prev.rawRect.x + prev.rawRect.width);
      const thick = isVerticalDir(dir) ? run.rawRect.width : run.rawRect.height;
      // Add space separator when spans are visually separated along the reading axis
      if (
        gap > Math.max(PII_MIN_WORD_GAP, thick * PII_WORD_GAP_EM) &&
        !lineText.endsWith(' ') &&
        !normalized.text.startsWith(' ')
      ) {
        lineText += ' ';
      }
    }
    if (lineText.length >= MAX_SCAN_LINE_LENGTH) {
      truncated = true;
      break;
    }
    const room = MAX_SCAN_LINE_LENGTH - lineText.length;
    if (normalized.text.length > room) truncated = true;
    const sliced = normalized.text.slice(0, room);
    const start = lineText.length;
    lineText += sliced;
    segments.push({
      run,
      start,
      end: start + sliced.length,
      runOffset: 0,
      starts: normalized.starts,
      ends: normalized.ends,
      lineIndex: 0,
    });
  }

  return { lineText, segments, truncated };
}

/** Positions of single-character tokens ("4 1 1 1") separated by one space, in text order. */
function singleCharTokenCount(text: string): number {
  return text.split(' ').filter((token) => token.length === 1).length;
}

/**
 * Letter-spaced text ("4 1 1 1  1 1 1 1") reads as one number to a person. Returns a copy of the
 * line with the spaces between single-character tokens removed, offsets remapped so a match in the
 * glued text still lands over the original glyphs.
 */
function glueSingleCharTokens(indexed: IndexedLine): IndexedLine {
  const text = indexed.lineText;
  const removed = new Array<boolean>(text.length).fill(false);
  for (let i = 1; i < text.length - 1; i += 1) {
    if (text[i] !== ' ') continue;
    const beforeSingle = i === 1 || text[i - 2] === ' ';
    const afterSingle = i + 2 >= text.length || text[i + 2] === ' ';
    if (text[i - 1] !== ' ' && text[i + 1] !== ' ' && beforeSingle && afterSingle) removed[i] = true;
  }

  const newIndex = new Array<number>(text.length + 1).fill(0);
  let kept = 0;
  let gluedText = '';
  for (let i = 0; i < text.length; i += 1) {
    newIndex[i] = kept;
    if (!removed[i]) {
      gluedText += text[i];
      kept += 1;
    }
  }
  newIndex[text.length] = kept;

  const segments: IndexedRunSegment[] = [];
  for (const seg of indexed.segments) {
    let pieceStart = -1;
    for (let i = seg.start; i <= seg.end; i += 1) {
      const keep = i < seg.end && !removed[i];
      if (keep && pieceStart < 0) pieceStart = i;
      if (!keep && pieceStart >= 0) {
        segments.push({
          ...seg,
          start: newIndex[pieceStart],
          end: newIndex[pieceStart] + (i - pieceStart),
          runOffset: seg.runOffset + (pieceStart - seg.start),
        });
        pieceStart = -1;
      }
    }
  }
  return { lineText: gluedText, segments, truncated: false };
}

/** Sub-range of an indexed line, with segment offsets rebased to the window start. */
function windowLine(indexed: IndexedLine, from: number, to: number): IndexedLine {
  const segments: IndexedRunSegment[] = [];
  for (const seg of indexed.segments) {
    const cutStart = Math.max(from, seg.start);
    const cutEnd = Math.min(to, seg.end);
    if (cutEnd <= cutStart) continue;
    segments.push({
      ...seg,
      start: cutStart - from,
      end: cutEnd - from,
      runOffset: seg.runOffset + (cutStart - seg.start),
    });
  }
  return { lineText: indexed.lineText.slice(from, to), segments, truncated: false };
}

/** Two lines read as one text by placing a single space between them. */
function joinLines(first: IndexedLine, second: IndexedLine): IndexedLine {
  const shift = first.lineText.length + 1;
  return {
    lineText: `${first.lineText} ${second.lineText}`,
    segments: [
      ...first.segments,
      ...second.segments.map((seg) => ({ ...seg, start: seg.start + shift, end: seg.end + shift, lineIndex: 1 })),
    ],
    truncated: false,
  };
}

/** Shrinks a rectangle on every side, never past its own centre. */
function shrink(rect: NormalizedRect, by: EdgeInsets): NormalizedRect {
  const x = Math.min(by.x, rect.width / 4);
  const y = Math.min(by.y, rect.height / 4);
  return { x: rect.x + x, y: rect.y + y, width: rect.width - x * 2, height: rect.height - y * 2 };
}

/** Rectangles for a match, one part per line of text, plus the outline around all of them. */
function buildSpanParts(
  segments: IndexedRunSegment[],
  spanStart: number,
  spanEnd: number,
  measurer: TextWidthMeasurer
): { rawRect: NormalizedRect; parts: PiiMatchPart[]; fromInvisible?: boolean } | null {
  const slicesByLine = new Map<number, RunSlice[]>();
  let fromInvisible = false;
  for (const seg of segments) {
    if (seg.end <= spanStart || seg.start >= spanEnd) continue;
    const first = seg.runOffset + Math.max(0, spanStart - seg.start);
    const last = seg.runOffset + Math.min(seg.end - seg.start, spanEnd - seg.start) - 1;
    const origStart = seg.starts[first];
    const origEnd = seg.ends[last];
    if (origStart === undefined || origEnd === undefined) continue;
    if (seg.run.invisible) fromInvisible = true;
    const slices = slicesByLine.get(seg.lineIndex) ?? [];
    slices.push(sliceRun(seg.run, origStart, origEnd, measurer));
    slicesByLine.set(seg.lineIndex, slices);
  }
  if (slicesByLine.size === 0) return null;

  const parts = [...slicesByLine.values()].map(
    (slices): PiiMatchPart => ({
      box: clampRect(boundingRect(slices.map((slice) => slice.box))),
      glyphs: clampRect(
        shrink(boundingRect(slices.map((slice) => slice.glyphs)), {
          x: Math.min(...slices.map((slice) => slice.tolerance.x)),
          y: Math.min(...slices.map((slice) => slice.tolerance.y)),
        })
      ),
    })
  );
  return {
    rawRect: clampRect(boundingRect(parts.map((part) => part.box))),
    parts,
    ...(fromInvisible ? { fromInvisible: true } : {}),
  };
}

function collectPiiCandidates(
  indexed: IndexedLine,
  variant: string,
  measurer: TextWidthMeasurer,
  options: { mustCrossAt?: number; isAnnotation?: boolean } = {}
): { candidates: MatchCandidate[]; truncated: boolean } {
  const { lineText, segments } = indexed;
  const { mustCrossAt, isAnnotation = false } = options;
  const crossesLines = mustCrossAt !== undefined;
  const rules: readonly PiiDetectorRule[] = crossesLines
    ? PII_RULES.filter((rule) => rule.matchesAcrossLines !== false)
    : PII_RULES;
  const candidates: MatchCandidate[] = [];
  let truncated = false;

  for (const rule of rules) {
    for (const pattern of rule.patterns) {
      const re = new RegExp(pattern.source, pattern.flags);
      let hit: RegExpExecArray | null;
      let iterations = 0;
      let accepted = 0;
      while (
        (hit = re.exec(lineText)) !== null &&
        accepted < MAX_VALIDATED_MATCHES_PER_LINE &&
        iterations < MAX_SCAN_ITERATIONS_PER_LINE
      ) {
        iterations += 1;
        if (hit[0].length === 0) {
          re.lastIndex += 1;
          continue;
        }

        // If rule captures an inner value (e.g., group 1 after "ID No:"), box only the secret
        let matchedText = hit[0];
        let spanStart = hit.index;
        if (hit.length > 1 && typeof hit[1] === 'string' && hit[1].length > 0) {
          const innerOffset = hit[0].lastIndexOf(hit[1]);
          if (innerOffset >= 0) {
            matchedText = hit[1];
            spanStart = hit.index + innerOffset;
          }
        }
        // Spaces at the ends belong to the text around the secret, so the box must not start in them.
        spanStart += matchedText.length - matchedText.trimStart().length;
        matchedText = matchedText.trim();
        const secret = rule.narrow?.(matchedText) ?? matchedText;
        if (secret.length < matchedText.length) {
          matchedText = secret;
          re.lastIndex = spanStart + secret.length; // what was cut off may start the next match
        }
        const spanEnd = spanStart + matchedText.length;

        // Across-a-wrap scans only keep matches that actually straddle the line break.
        if (mustCrossAt !== undefined && !(spanStart < mustCrossAt && spanEnd > mustCrossAt + 1)) continue;

        if (rule.validate && !rule.validate(matchedText, lineText, spanStart)) {
          continue;
        }

        const placed = buildSpanParts(segments, spanStart, spanEnd, measurer);
        if (!placed) continue;

        accepted += 1;
        candidates.push({
          id: makeMatchId(rule.category, placed.rawRect),
          category: rule.category,
          label: rule.label,
          maskedPreview: rule.mask(matchedText),
          confidence: rule.confidence?.(matchedText, lineText, spanStart) ?? 'high',
          ...placed,
          crossesLines,
          isAnnotation,
          priority: rule.priority,
          spanStart,
          spanEnd,
          variant,
        });
      }
      if (hit !== null) {
        truncated = true;
      }
    }
  }

  return { candidates, truncated };
}

/**
 * True when `kept` already reports what `item` found. Every part has to be reported: a match on two
 * lines is not a duplicate only because one of its halves is.
 */
function isDuplicate(item: MatchCandidate, kept: MatchCandidate): boolean {
  if (item.isAnnotation !== kept.isAnnotation) {
    // Text on the page and in a form field over it both print, so only the same secret is a duplicate.
    if (item.category !== kept.category || item.maskedPreview !== kept.maskedPreview) return false;
  }
  if (item.variant === kept.variant) {
    if (Math.max(kept.spanStart, item.spanStart) < Math.min(kept.spanEnd, item.spanEnd)) return true;
  }
  const isReported = (part: PiiMatchPart) => kept.parts.some((other) => rectsOverlap(other.box, part.box));
  return item.category === kept.category ? item.parts.some(isReported) : item.parts.every(isReported);
}

/** Surest match first, then the more specific rule, then the longer text on a single line. */
function byRelevance(a: MatchCandidate, b: MatchCandidate): number {
  return (
    Number(a.confidence === 'low') - Number(b.confidence === 'low') ||
    b.priority - a.priority ||
    Number(a.crossesLines) - Number(b.crossesLines) ||
    b.rawRect.width - a.rawRect.width
  );
}

function scanPiiMatchesInternal(
  runs: PdfTextRun[],
  measurer: TextWidthMeasurer
): { matches: PiiMatch[]; truncated: boolean } {
  const lines = buildTextLines(runs);
  const candidates: MatchCandidate[] = [];
  let truncated = false;
  const indexedLines = lines.map((line) => indexLineSegments(line));

  lines.forEach((line, lineIdx) => {
    const indexed = indexedLines[lineIdx];
    const scope = { isAnnotation: line.isAnnotation };
    if (indexed.truncated) truncated = true;

    const plain = collectPiiCandidates(indexed, `line:${lineIdx}`, measurer, scope);
    candidates.push(...plain.candidates);
    if (plain.truncated) truncated = true;

    // Letter-spaced text ("4 1 1 1") reads with a gap between every glyph; also scan it glued together.
    if (singleCharTokenCount(indexed.lineText) >= PII_SINGLE_CHAR_TOKEN_MIN_COUNT) {
      const glued = collectPiiCandidates(glueSingleCharTokens(indexed), `glued:${lineIdx}`, measurer, scope);
      candidates.push(...glued.candidates);
      if (glued.truncated) truncated = true;
    }

    // A number wrapped onto the next line: scan the end of this line joined to the start of the next.
    const next = lines[lineIdx + 1];
    if (next && next.direction === line.direction && !next.isAnnotation && !line.isAnnotation) {
      const gap = next.baselineCenter - line.baselineCenter;
      const maxGap = Math.max(line.thickness, next.thickness) * PII_WRAP_MAX_LINE_GAP;
      if (gap > 0 && gap <= maxGap) {
        const nextIndexed = indexedLines[lineIdx + 1];
        const tail = windowLine(indexed, Math.max(0, indexed.lineText.length - PII_JOIN_WINDOW_CHARS), indexed.lineText.length);
        const head = windowLine(nextIndexed, 0, PII_JOIN_WINDOW_CHARS);
        const wrapped = collectPiiCandidates(joinLines(tail, head), `wrap:${lineIdx}`, measurer, {
          mustCrossAt: tail.lineText.length,
        });
        candidates.push(...wrapped.candidates);
        if (wrapped.truncated) truncated = true;
      }
    }
  });

  candidates.sort(byRelevance);
  const kept: MatchCandidate[] = [];
  for (const item of candidates) {
    if (!kept.some((other) => isDuplicate(item, other))) kept.push(item);
  }

  return {
    matches: kept
      .sort((a, b) => a.rawRect.y - b.rawRect.y || a.rawRect.x - b.rawRect.x)
      .map(({ id, category, label, maskedPreview, confidence, fromInvisible, rawRect, parts }) => ({
        id,
        category,
        label,
        maskedPreview,
        confidence,
        ...(fromInvisible ? { fromInvisible: true } : {}),
        rawRect,
        parts,
      })),
    truncated,
  };
}

/**
 * Pure line-reconstruction & ReDoS-bounded regex PII scanner over normalized PDF text runs.
 */
export function buildPiiMatchesFromRuns(runs: PdfTextRun[], options: PiiScanOptions = {}): PiiMatch[] {
  return scanPiiMatchesInternal(runs, options.measurer ?? charCountMeasurer).matches;
}

type PdfJsModule = typeof import('pdfjs-dist');
type PdfJsDocument = Awaited<ReturnType<PdfJsModule['getDocument']>['promise']>;
type PdfJsPage = Awaited<ReturnType<PdfJsDocument['getPage']>>;

async function loadPdfJs(pdfjsLoader?: () => Promise<PdfJsModule>): Promise<PdfJsModule> {
  const pdfjs = pdfjsLoader ? await pdfjsLoader() : await import('pdfjs-dist');
  if (typeof window !== 'undefined') {
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  }
  return pdfjs;
}

/** True when the page has annotations or form fields that may draw something. */
async function hasDrawnAnnotations(pdfPage: PdfJsPage): Promise<boolean> {
  const annotations = (await pdfPage.getAnnotations({ intent: 'display' })) as Array<{ subtype?: string }>;
  return annotations.some(({ subtype }) => !PII_UNDRAWN_ANNOTATION_TYPES.includes(subtype ?? ''));
}

/** What annotations and form fields show, read as drawn: the stored value may say something else. */
function annotationRuns({ annotations }: DrawnPage, viewport: ReturnType<PdfJsPage['getViewport']>): PdfTextRun[] {
  return annotations
    .filter(({ text }) => text.trim().length > 0)
    .map(({ rect, text }) => ({
      text,
      rawRect: clampRect(annotationRect(rect, viewport)),
      direction: 'ltr',
      atomic: true,
    }));
}

interface ExtractedPage {
  textItemCount: number;
  annotationTextCount: number;
  annotationPictureCount: number;
  /** Latest known picture presence (updated once drawing operators are read). */
  getHasPicture: () => boolean;
  runs: PdfTextRun[];
  /**
   * The same runs with the real place of every glyph, for placing boxes exactly. Reads the page's
   * drawing operators, so it is only worth calling once something was found.
   */
  loadMeasuredRuns: () => Promise<PdfTextRun[]>;
  /** Refines invisible-OCR matches against rendered page pixels when a picture is underneath. */
  snapHiddenMatches: (matches: PiiMatch[], factory: CanvasFactory) => Promise<PiiMatch[]>;
}

/** The page side the tops of the letters face, or undefined for slanted text. */
function letterTopSide(upX: number, upY: number): PdfTextRun['topSide'] {
  if (Math.abs(upX) < PII_AXIS_ALIGNED_MAX_SINE) return upY < 0 ? 'top' : 'bottom';
  if (Math.abs(upY) < PII_AXIS_ALIGNED_MAX_SINE) return upX < 0 ? 'left' : 'right';
  return undefined;
}

async function extractRunsFromPdfPage(
  pdfPage: PdfJsPage,
  pdfjs: PdfJsModule
): Promise<ExtractedPage> {
  const { Util, OPS } = pdfjs;
  const baseViewport = pdfPage.getViewport({ scale: 1 });
  const viewW = Math.max(1, baseViewport.width);
  const viewH = Math.max(1, baseViewport.height);
  const content = await pdfPage.getTextContent();
  const runs: PdfTextRun[] = [];
  const pieces: TextPiece[] = [];
  let textItemCount = 0;

  for (const item of content.items) {
    if (!('str' in item) || !item.str) continue;
    textItemCount += 1;
    const trimmed = item.str;
    if (!trimmed.trim()) continue;

    const tm = Util.transform(baseViewport.transform, item.transform);
    const tx = tm[4];
    const ty = tm[5];
    const horizontalMag = Math.hypot(tm[0], tm[1]);
    const verticalMag = Math.hypot(tm[2], tm[3]);
    const fontHeight = Math.max(6, verticalMag || item.height || horizontalMag || 10);

    // Normalize CTM basis vectors so 0°, 90°, 180°, and 270° rotated text boxes align tightly over glyphs.
    const hLen = horizontalMag || 1;
    const vLen = verticalMag || 1;
    const ux = tm[0] / hLen;
    const uy = tm[1] / hLen;
    const vx = tm[2] / vLen;
    const vy = tm[3] / vLen;
    // Viewport pixels per PDF point (not 1 when the document sets its own user unit).
    const originalMag = Math.hypot(item.transform[0], item.transform[1]) || 1;
    const unitScale = horizontalMag / originalMag || 1;
    const span = Math.max(4, item.width * unitScale || trimmed.length * fontHeight * 0.52);

    const corners = [
      [tx + vx * (-PII_RUN_DESCENT_EM * fontHeight), ty + vy * (-PII_RUN_DESCENT_EM * fontHeight)],
      [tx + ux * span + vx * (-PII_RUN_DESCENT_EM * fontHeight), ty + uy * span + vy * (-PII_RUN_DESCENT_EM * fontHeight)],
      [tx + vx * (PII_RUN_ASCENT_EM * fontHeight), ty + vy * (PII_RUN_ASCENT_EM * fontHeight)],
      [tx + ux * span + vx * (PII_RUN_ASCENT_EM * fontHeight), ty + uy * span + vy * (PII_RUN_ASCENT_EM * fontHeight)],
    ];
    const minX = Math.min(...corners.map((c) => c[0]));
    const maxX = Math.max(...corners.map((c) => c[0]));
    const minY = Math.min(...corners.map((c) => c[1]));
    const maxY = Math.max(...corners.map((c) => c[1]));

    const direction: TextRunDirection =
      Math.abs(ux) >= Math.abs(uy) ? (ux >= 0 ? 'ltr' : 'rtl') : uy >= 0 ? 'ttb' : 'btt';

    const topSide = letterTopSide(vx, vy);
    const fontCss = buildMeasureFontCss(content.styles[item.fontName]?.fontFamily);
    const run: PdfTextRun = {
      text: trimmed,
      rawRect: clampRect({
        x: minX / viewW,
        y: minY / viewH,
        width: (maxX - minX) / viewW,
        height: (maxY - minY) / viewH,
      }),
      direction,
      ...(fontCss ? { fontCss } : {}),
      ...(topSide ? { topSide } : {}),
      emX: fontHeight / viewW,
      emY: fontHeight / viewH,
    };
    runs.push(run);
    pieces.push({
      text: trimmed,
      origin: [item.transform[4], item.transform[5]],
      along: [item.transform[0] / originalMag, item.transform[1] / originalMag],
      width: item.width,
      em: fontHeight / unitScale,
    });
  }

  let drawnPage: Promise<DrawnPage> | null = null;
  const readDrawing = () => (drawnPage ??= pdfPage.getOperatorList().then((operators) => readDrawnPage(operators, OPS)));

  const drawnFirst = (await hasDrawnAnnotations(pdfPage)) ? await readDrawing() : null;
  let hasPicture = drawnFirst?.hasPicture ?? false;
  const fromAnnotations = drawnFirst ? annotationRuns(drawnFirst, baseViewport) : [];
  const loadMeasuredRuns = async () => {
    const drawn = await readDrawing();
    hasPicture = drawn.hasPicture;
    const placed = placeTextPieces(pieces, drawn.glyphs);
    const measured = runs.map((run, index) => ({
      ...run,
      glyphOffsets: placed[index]?.offsets ?? null,
      positionIsGuess: placed[index]?.invisible ?? true,
      ...(placed[index]?.invisible ? { invisible: true } : {}),
    }));
    return [...measured, ...fromAnnotations];
  };
  const snapHiddenMatches = async (matches: PiiMatch[], factory: CanvasFactory) => {
    if (!hasPicture || !matches.some((match) => match.fromInvisible)) return matches;
    return snapHiddenMatchesToPageInk(pdfPage, matches, factory);
  };
  return {
    textItemCount,
    annotationTextCount: fromAnnotations.length,
    annotationPictureCount: drawnFirst?.annotations.filter((item) => item.hasPicture && !item.text.trim()).length ?? 0,
    getHasPicture: () => hasPicture,
    runs: [...runs, ...fromAnnotations],
    loadMeasuredRuns,
    snapHiddenMatches,
  };
}

function scanKeywordMatchesInternal(
  runs: PdfTextRun[],
  query: string,
  measurer: TextWidthMeasurer
): { matches: PiiMatch[]; truncated: boolean } {
  const clean = normalizeForScan(query).text.trim().toLowerCase();
  if (!clean) return { matches: [], truncated: false };

  const lines = buildTextLines(runs);
  const matches: PiiMatch[] = [];
  let truncated = false;

  for (const line of lines) {
    const indexed = indexLineSegments(line);
    if (indexed.truncated) truncated = true;
    const { lineText, segments } = indexed;
    const lower = lineText.toLowerCase();
    let offset = 0;
    let guard = 0;
    while (guard < MAX_VALIDATED_MATCHES_PER_LINE) {
      const idx = lower.indexOf(clean, offset);
      if (idx < 0) break;
      guard += 1;
      const spanEnd = idx + clean.length;
      const placed = buildSpanParts(segments, idx, spanEnd, measurer);
      if (placed) {
        matches.push({
          id: makeMatchId('keyword', placed.rawRect),
          category: 'national-id',
          label: 'Keyword match',
          maskedPreview: lineText.slice(idx, spanEnd),
          ...placed,
        });
      }
      offset = spanEnd;
    }
    if (guard >= MAX_VALIDATED_MATCHES_PER_LINE && lower.indexOf(clean, offset) >= 0) {
      truncated = true;
    }
  }

  return {
    matches: matches.sort((a, b) => a.rawRect.y - b.rawRect.y || a.rawRect.x - b.rawRect.x),
    truncated,
  };
}

/**
 * Searches normalized PDF text lines for exact case-insensitive literal occurrences
 * so users can redact names, employers, or addresses across long documents.
 */
export function buildKeywordMatchesFromRuns(
  runs: PdfTextRun[],
  query: string,
  options: PiiScanOptions = {}
): PiiMatch[] {
  return scanKeywordMatchesInternal(runs, query, options.measurer ?? charCountMeasurer).matches;
}

interface PageVisit {
  signal?: AbortSignal;
  concurrency?: number;
  pdfPasswords?: ReadonlyMap<Blob, string>;
  /** Receives pages that could not be read. Without it, the first such error ends the visit. */
  onPageFailed?: (page: DocumentPage, error: unknown) => void;
}

async function visitPdfPageRuns(
  pages: DocumentPage[],
  pdfjsLoader: (() => Promise<PdfJsModule>) | undefined,
  onPageText: (page: DocumentPage, extracted: ExtractedPage) => Promise<void>,
  onNonPdfOrMissing: ((page: DocumentPage) => void) | undefined,
  visit: PageVisit = {}
): Promise<void> {
  const pdfGroups = new Map<Blob, DocumentPage[]>();

  for (const page of pages) {
    if (page.sourceType !== 'pdf') {
      onNonPdfOrMissing?.(page);
      continue;
    }
    const list = pdfGroups.get(page.sourceBlob) ?? [];
    list.push(page);
    pdfGroups.set(page.sourceBlob, list);
  }

  if (pdfGroups.size === 0) return;
  if (visit.signal?.aborted) throw createAbortError();

  const pdfjs = await loadPdfJs(pdfjsLoader);
  const concurrency = visit.concurrency ?? getPiiScanConcurrency();
  const failPage = (page: DocumentPage, error: unknown) => {
    if (!visit.onPageFailed || isAbortError(error) || visit.signal?.aborted) throw error;
    visit.onPageFailed(page, error);
  };

  for (const [blob, groupPages] of pdfGroups.entries()) {
    if (visit.signal?.aborted) throw createAbortError();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const password = visit.pdfPasswords?.get(blob);
    const loadingTask = pdfjs.getDocument({
      data: bytes.slice(),
      ...(password !== undefined ? { password } : {}),
    });
    let pdfDoc: PdfJsDocument | null = null;
    try {
      try {
        pdfDoc = await loadingTask.promise;
      } catch (error) {
        for (const page of groupPages) failPage(page, error);
        continue;
      }
      const openDoc = pdfDoc;
      await mapWithConcurrency(
        groupPages,
        concurrency,
        async (page) => {
          const pageNum = page.pdfPageNumber ?? 1;
          if (pageNum < 1 || pageNum > openDoc.numPages) {
            onNonPdfOrMissing?.(page);
            return;
          }
          try {
            const pdfPage = await openDoc.getPage(pageNum);
            try {
              await onPageText(page, await extractRunsFromPdfPage(pdfPage, pdfjs));
            } finally {
              pdfPage.cleanup();
            }
          } catch (error) {
            failPage(page, error);
          }
        },
        visit.signal
      );
    } finally {
      await pdfDoc?.cleanup();
      await loadingTask.destroy();
    }
  }
}

/**
 * Scans selected studio DocumentPages (grouping by underlying PDF Blob so each PDF opens once,
 * then reading its pages a few at a time). Results can stream out per page via `onPageScanned`.
 * A page that cannot be read is left out of the result, so callers must treat "no result" as unknown.
 */
export async function scanDocumentPagesForPii(
  pages: DocumentPage[],
  pdfjsLoader?: () => Promise<PdfJsModule>,
  pdfPasswords?: ReadonlyMap<Blob, string>,
  options: DocumentScanOptions = {}
): Promise<Record<string, PiiPageScanResult>> {
  const results: Record<string, PiiPageScanResult> = {};
  const measurer = options.measurer ?? getDefaultTextMeasurer();
  const canvasFactory = options.canvasFactory ?? getDefaultCanvasFactory();
  const record = (page: DocumentPage, result: PiiPageScanResult) => {
    results[page.id] = result;
    options.onPageScanned?.(page, result);
  };

  await visitPdfPageRuns(
    pages,
    pdfjsLoader,
    async (page, { runs, textItemCount, annotationTextCount, annotationPictureCount, getHasPicture, loadMeasuredRuns, snapHiddenMatches }) => {
      let scanned = scanPiiMatchesInternal(runs, measurer);
      if (scanned.matches.length > 0) {
        scanned = scanPiiMatchesInternal(await loadMeasuredRuns(), measurer);
        if (canvasFactory) {
          scanned = { ...scanned, matches: await snapHiddenMatches(scanned.matches, canvasFactory) };
        }
      }
      const hasPicture = getHasPicture();
      record(page, {
        hasTextLayer: textItemCount > 0,
        textItemCount,
        matches: scanned.matches,
        ...(annotationTextCount > 0 ? { annotationTextCount } : {}),
        ...(annotationPictureCount > 0 ? { annotationPictureCount } : {}),
        ...(hasPicture ? { hasPicture } : {}),
        ...(scanned.truncated ? { truncated: true } : {}),
      });
    },
    (page) => {
      record(page, { hasTextLayer: false, textItemCount: 0, matches: [] });
    },
    {
      signal: options.signal,
      concurrency: options.concurrency,
      pdfPasswords,
      onPageFailed: options.onPageFailed ?? (() => undefined),
    }
  );
  return results;
}

/**
 * Finds all case-insensitive literal occurrences of `query` across loaded PDF pages.
 */
export async function searchDocumentPagesForKeyword(
  pages: DocumentPage[],
  query: string,
  pdfjsLoader?: () => Promise<PdfJsModule>,
  pdfPasswords?: ReadonlyMap<Blob, string>,
  options: PiiScanOptions = {}
): Promise<{ matchesByPage: Record<string, PiiMatch[]>; truncated: boolean }> {
  const matchesByPage: Record<string, PiiMatch[]> = {};
  let truncated = false;
  if (!query.trim()) return { matchesByPage, truncated };
  const measurer = options.measurer ?? getDefaultTextMeasurer();
  const canvasFactory = options.canvasFactory ?? getDefaultCanvasFactory();
  await visitPdfPageRuns(
    pages,
    pdfjsLoader,
    async (page, { runs, loadMeasuredRuns, snapHiddenMatches }) => {
      let res = scanKeywordMatchesInternal(runs, query, measurer);
      if (res.matches.length > 0) {
        res = scanKeywordMatchesInternal(await loadMeasuredRuns(), query, measurer);
        if (canvasFactory) {
          res = { ...res, matches: await snapHiddenMatches(res.matches, canvasFactory) };
        }
      }
      if (res.truncated) truncated = true;
      if (res.matches.length > 0) matchesByPage[page.id] = res.matches;
    },
    undefined,
    { pdfPasswords }
  );
  return { matchesByPage, truncated };
}
