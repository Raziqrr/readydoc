import type { DocumentPage } from '../types';
import { clamp01, normalizeRect } from '../geometry';
import { MAX_SCAN_LINE_LENGTH, PII_RULES } from './rules';
import type { PdfTextRun, PiiMatch, PiiPageScanResult, TextRunDirection } from './types';

export const MAX_VALIDATED_MATCHES_PER_LINE = 200;
export const MAX_SCAN_ITERATIONS_PER_LINE = 1000;

interface IndexedRunSegment {
  run: PdfTextRun;
  start: number;
  end: number;
}

interface TextLineGroup {
  runs: PdfTextRun[];
  baselineCenter: number;
  thickness: number;
  direction: TextRunDirection;
}

function makeMatchId(category: string, rect: { x: number; y: number }): string {
  const rx = Math.round(rect.x * 1000);
  const ry = Math.round(rect.y * 1000);
  return `pii-${category}-${rx}-${ry}-${Math.random().toString(36).slice(2, 6)}`;
}

function isVerticalDir(dir: TextRunDirection | undefined): boolean {
  return dir === 'ttb' || dir === 'btt';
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
      if (Math.abs(baseA - baseB) > thickMax * 0.45) {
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
      if (last && Math.abs(base - last.baselineCenter) <= Math.max(last.thickness, thick) * 0.55) {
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

function sliceRunSubRect(
  run: PdfTextRun,
  relStart: number,
  relEnd: number
): { x: number; y: number; x2: number; y2: number } {
  const len = Math.max(1, run.text.length);
  const f1 = Math.min(1, Math.max(0, relStart / len));
  const f2 = Math.min(1, Math.max(Math.min(1, f1 + 0.02), relEnd / len));
  const dir = run.direction ?? 'ltr';

  if (dir === 'rtl') {
    return {
      x: run.rawRect.x + run.rawRect.width * (1 - f2),
      y: run.rawRect.y,
      x2: run.rawRect.x + run.rawRect.width * (1 - f1),
      y2: run.rawRect.y + run.rawRect.height,
    };
  }
  if (dir === 'ttb') {
    return {
      x: run.rawRect.x,
      y: run.rawRect.y + run.rawRect.height * f1,
      x2: run.rawRect.x + run.rawRect.width,
      y2: run.rawRect.y + run.rawRect.height * f2,
    };
  }
  if (dir === 'btt') {
    return {
      x: run.rawRect.x,
      y: run.rawRect.y + run.rawRect.height * (1 - f2),
      x2: run.rawRect.x + run.rawRect.width,
      y2: run.rawRect.y + run.rawRect.height * (1 - f1),
    };
  }
  return {
    x: run.rawRect.x + run.rawRect.width * f1,
    y: run.rawRect.y,
    x2: run.rawRect.x + run.rawRect.width * f2,
    y2: run.rawRect.y + run.rawRect.height,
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
  return inter / minArea >= 0.4;
}

function indexLineSegments(line: TextLineGroup): {
  lineText: string;
  segments: IndexedRunSegment[];
  truncated: boolean;
} {
  const segments: IndexedRunSegment[] = [];
  let lineText = '';
  let truncated = false;
  const dir = line.direction;

  for (let i = 0; i < line.runs.length; i += 1) {
    const run = line.runs[i];
    if (i > 0 && lineText.length < MAX_SCAN_LINE_LENGTH) {
      const prev = line.runs[i - 1];
      let gap = 0;
      if (dir === 'rtl') gap = prev.rawRect.x - (run.rawRect.x + run.rawRect.width);
      else if (dir === 'ttb') gap = run.rawRect.y - (prev.rawRect.y + prev.rawRect.height);
      else if (dir === 'btt') gap = prev.rawRect.y - (run.rawRect.y + run.rawRect.height);
      else gap = run.rawRect.x - (prev.rawRect.x + prev.rawRect.width);
      const thick = isVerticalDir(dir) ? run.rawRect.width : run.rawRect.height;
      // Add space separator when spans are visually separated along the reading axis
      if (gap > Math.max(0.002, thick * 0.16) && !lineText.endsWith(' ') && !run.text.startsWith(' ')) {
        lineText += ' ';
      }
    }
    if (lineText.length >= MAX_SCAN_LINE_LENGTH) {
      truncated = true;
      break;
    }
    const room = MAX_SCAN_LINE_LENGTH - lineText.length;
    if (run.text.length > room) truncated = true;
    const sliced = run.text.slice(0, room);
    const start = lineText.length;
    lineText += sliced;
    segments.push({ run, start, end: start + sliced.length });
  }

  return { lineText, segments, truncated };
}

function buildSpanRect(segments: IndexedRunSegment[], spanStart: number, spanEnd: number) {
  const boxes = segments
    .filter((seg) => seg.end > spanStart && seg.start < spanEnd)
    .map((seg) =>
      sliceRunSubRect(
        seg.run,
        Math.max(0, spanStart - seg.start),
        Math.min(seg.end - seg.start, spanEnd - seg.start)
      )
    );
  if (boxes.length === 0) return null;

  const minX = clamp01(Math.min(...boxes.map((b) => b.x)) - 0.005);
  const minY = clamp01(Math.min(...boxes.map((b) => b.y)) - 0.003);
  const maxX = clamp01(Math.max(...boxes.map((b) => b.x2)) + 0.006);
  const maxY = clamp01(Math.max(...boxes.map((b) => b.y2)) + 0.003);

  return normalizeRect({
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  });
}

function scanPiiMatchesInternal(runs: PdfTextRun[]): { matches: PiiMatch[]; truncated: boolean } {
  const lines = groupRunsIntoLines(runs);
  const candidates: Array<PiiMatch & { priority: number; spanStart: number; spanEnd: number; lineIdx: number }> = [];
  let truncated = false;

  lines.forEach((line, lineIdx) => {
    const indexed = indexLineSegments(line);
    if (indexed.truncated) truncated = true;
    const { lineText, segments } = indexed;

    for (const rule of PII_RULES) {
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
          const spanEnd = spanStart + matchedText.length;

          if (rule.validate && !rule.validate(matchedText, lineText, spanStart)) {
            continue;
          }

          const rawRect = buildSpanRect(segments, spanStart, spanEnd);
          if (!rawRect) continue;

          accepted += 1;
          candidates.push({
            id: makeMatchId(rule.category, rawRect),
            category: rule.category,
            label: rule.label,
            maskedPreview: rule.mask(matchedText),
            rawRect,
            priority: rule.priority,
            spanStart,
            spanEnd,
            lineIdx,
          });
        }
        if (hit !== null) {
          truncated = true;
        }
      }
    }
  });

  // Deduplicate overlapping matches cleanly by highest rule priority first
  candidates.sort((a, b) => b.priority - a.priority || b.rawRect.width - a.rawRect.width);
  const kept: typeof candidates = [];
  for (const item of candidates) {
    const duplicateSpan = kept.some(
      (k) =>
        (k.lineIdx === item.lineIdx &&
          Math.max(k.spanStart, item.spanStart) < Math.min(k.spanEnd, item.spanEnd)) ||
        rectsOverlap(k.rawRect, item.rawRect)
    );
    if (!duplicateSpan) {
      kept.push(item);
    }
  }

  return {
    matches: kept
      .sort((a, b) => a.rawRect.y - b.rawRect.y || a.rawRect.x - b.rawRect.x)
      .map(({ id, category, label, maskedPreview, rawRect }) => ({
        id,
        category,
        label,
        maskedPreview,
        rawRect,
      })),
    truncated,
  };
}

/**
 * Pure line-reconstruction & ReDoS-bounded regex PII scanner over normalized PDF text runs.
 */
export function buildPiiMatchesFromRuns(runs: PdfTextRun[]): PiiMatch[] {
  return scanPiiMatchesInternal(runs).matches;
}

type PdfJsModule = typeof import('pdfjs-dist');

async function loadPdfJs(pdfjsLoader?: () => Promise<PdfJsModule>): Promise<PdfJsModule> {
  const pdfjs = pdfjsLoader ? await pdfjsLoader() : await import('pdfjs-dist');
  if (typeof window !== 'undefined') {
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  }
  return pdfjs;
}

async function extractRunsFromPdfPage(
  pdfPage: Awaited<ReturnType<Awaited<ReturnType<PdfJsModule['getDocument']>['promise']>['getPage']>>,
  Util: PdfJsModule['Util']
): Promise<{ textItemCount: number; runs: PdfTextRun[] }> {
  const baseViewport = pdfPage.getViewport({ scale: 1 });
  const viewW = Math.max(1, baseViewport.width);
  const viewH = Math.max(1, baseViewport.height);
  const content = await pdfPage.getTextContent();
  const runs: PdfTextRun[] = [];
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
    const span = Math.max(4, item.width || trimmed.length * fontHeight * 0.52);

    const corners = [
      [tx + vx * (-0.22 * fontHeight), ty + vy * (-0.22 * fontHeight)],
      [tx + ux * span + vx * (-0.22 * fontHeight), ty + uy * span + vy * (-0.22 * fontHeight)],
      [tx + vx * (0.9 * fontHeight), ty + vy * (0.9 * fontHeight)],
      [tx + ux * span + vx * (0.9 * fontHeight), ty + uy * span + vy * (0.9 * fontHeight)],
    ];
    const minX = Math.min(...corners.map((c) => c[0]));
    const maxX = Math.max(...corners.map((c) => c[0]));
    const minY = Math.min(...corners.map((c) => c[1]));
    const maxY = Math.max(...corners.map((c) => c[1]));

    const direction: TextRunDirection =
      Math.abs(ux) >= Math.abs(uy) ? (ux >= 0 ? 'ltr' : 'rtl') : uy >= 0 ? 'ttb' : 'btt';

    runs.push({
      text: trimmed,
      rawRect: normalizeRect({
        x: minX / viewW,
        y: minY / viewH,
        width: (maxX - minX) / viewW,
        height: (maxY - minY) / viewH,
      }),
      direction,
    });
  }

  return { textItemCount, runs };
}

function scanKeywordMatchesInternal(
  runs: PdfTextRun[],
  query: string
): { matches: PiiMatch[]; truncated: boolean } {
  const clean = query.trim().toLowerCase();
  if (!clean) return { matches: [], truncated: false };

  const lines = groupRunsIntoLines(runs);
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
      const rawRect = buildSpanRect(segments, idx, spanEnd);
      if (rawRect) {
        matches.push({
          id: makeMatchId('keyword', rawRect),
          category: 'national-id',
          label: 'Keyword match',
          maskedPreview: lineText.slice(idx, spanEnd),
          rawRect,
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
export function buildKeywordMatchesFromRuns(runs: PdfTextRun[], query: string): PiiMatch[] {
  return scanKeywordMatchesInternal(runs, query).matches;
}

async function visitPdfPageRuns(
  pages: DocumentPage[],
  pdfjsLoader: (() => Promise<PdfJsModule>) | undefined,
  onPageRuns: (page: DocumentPage, runs: PdfTextRun[], textItemCount: number) => void,
  onNonPdfOrMissing?: (page: DocumentPage) => void,
  pdfPasswords?: ReadonlyMap<Blob, string>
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

  const pdfjs = await loadPdfJs(pdfjsLoader);
  for (const [blob, groupPages] of pdfGroups.entries()) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const password = pdfPasswords?.get(blob);
    const loadingTask = pdfjs.getDocument({
      data: bytes.slice(),
      enableXfa: false,
      ...(password !== undefined ? { password } : {}),
    });
    let pdfDoc: Awaited<typeof loadingTask.promise> | null = null;
    try {
      pdfDoc = await loadingTask.promise;
      for (const page of groupPages) {
        const pageNum = page.pdfPageNumber ?? 1;
        if (pageNum < 1 || pageNum > pdfDoc.numPages) {
          onNonPdfOrMissing?.(page);
          continue;
        }
        const pdfPage = await pdfDoc.getPage(pageNum);
        try {
          const { textItemCount, runs } = await extractRunsFromPdfPage(pdfPage, pdfjs.Util);
          onPageRuns(page, runs, textItemCount);
        } finally {
          pdfPage.cleanup();
        }
      }
    } finally {
      await pdfDoc?.cleanup();
      await loadingTask.destroy();
    }
  }
}

/**
 * Scans selected studio DocumentPages (grouping by underlying PDF Blob so each PDF opens once).
 */
export async function scanDocumentPagesForPii(
  pages: DocumentPage[],
  pdfjsLoader?: () => Promise<PdfJsModule>,
  pdfPasswords?: ReadonlyMap<Blob, string>
): Promise<Record<string, PiiPageScanResult>> {
  const results: Record<string, PiiPageScanResult> = {};
  await visitPdfPageRuns(
    pages,
    pdfjsLoader,
    (page, runs, textItemCount) => {
      const scanned = scanPiiMatchesInternal(runs);
      results[page.id] = {
        hasTextLayer: textItemCount > 0,
        textItemCount,
        matches: scanned.matches,
        ...(scanned.truncated ? { truncated: true } : {}),
      };
    },
    (page) => {
      results[page.id] = { hasTextLayer: false, textItemCount: 0, matches: [] };
    },
    pdfPasswords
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
  pdfPasswords?: ReadonlyMap<Blob, string>
): Promise<{ matchesByPage: Record<string, PiiMatch[]>; truncated: boolean }> {
  const matchesByPage: Record<string, PiiMatch[]> = {};
  let truncated = false;
  if (!query.trim()) return { matchesByPage, truncated };
  await visitPdfPageRuns(
    pages,
    pdfjsLoader,
    (page, runs) => {
      const res = scanKeywordMatchesInternal(runs, query);
      if (res.truncated) truncated = true;
      if (res.matches.length > 0) matchesByPage[page.id] = res.matches;
    },
    undefined,
    pdfPasswords
  );
  return { matchesByPage, truncated };
}
