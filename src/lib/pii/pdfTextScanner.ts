import type { DocumentPage } from '../types';
import { clamp01, normalizeRect } from '../geometry';
import { MAX_SCAN_LINE_LENGTH, PII_RULES } from './rules';
import type { PdfTextRun, PiiMatch, PiiPageScanResult } from './types';

interface IndexedRunSegment {
  run: PdfTextRun;
  start: number;
  end: number;
}

interface TextLineGroup {
  runs: PdfTextRun[];
  centerY: number;
  maxHeight: number;
}

function makeMatchId(category: string, rect: { x: number; y: number }): string {
  const rx = Math.round(rect.x * 1000);
  const ry = Math.round(rect.y * 1000);
  return `pii-${category}-${rx}-${ry}-${Math.random().toString(36).slice(2, 6)}`;
}

function groupRunsIntoLines(runs: PdfTextRun[]): TextLineGroup[] {
  const nonEmpty = runs.filter((r) => r.text.length > 0);
  if (nonEmpty.length === 0) return [];

  const sorted = [...nonEmpty].sort((a, b) => {
    const cyA = a.rawRect.y + a.rawRect.height / 2;
    const cyB = b.rawRect.y + b.rawRect.height / 2;
    if (Math.abs(cyA - cyB) > Math.max(a.rawRect.height, b.rawRect.height) * 0.45) {
      return cyA - cyB;
    }
    return a.rawRect.x - b.rawRect.x;
  });

  const lines: TextLineGroup[] = [];
  for (const run of sorted) {
    const cy = run.rawRect.y + run.rawRect.height / 2;
    const last = lines[lines.length - 1];
    if (
      last &&
      Math.abs(cy - last.centerY) <= Math.max(last.maxHeight, run.rawRect.height) * 0.55
    ) {
      last.runs.push(run);
      last.maxHeight = Math.max(last.maxHeight, run.rawRect.height);
    } else {
      lines.push({ runs: [run], centerY: cy, maxHeight: run.rawRect.height });
    }
  }

  for (const line of lines) {
    line.runs.sort((a, b) => a.rawRect.x - b.rawRect.x);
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
  const f2 = Math.min(1, Math.max(f1, relEnd / len));
  const x = run.rawRect.x + run.rawRect.width * f1;
  const x2 = run.rawRect.x + run.rawRect.width * Math.max(f1 + 0.02, f2);
  return {
    x,
    y: run.rawRect.y,
    x2,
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

function indexLineSegments(line: TextLineGroup): { lineText: string; segments: IndexedRunSegment[] } {
  const segments: IndexedRunSegment[] = [];
  let lineText = '';

  for (let i = 0; i < line.runs.length; i += 1) {
    const run = line.runs[i];
    if (i > 0 && lineText.length < MAX_SCAN_LINE_LENGTH) {
      const prev = line.runs[i - 1];
      const gap = run.rawRect.x - (prev.rawRect.x + prev.rawRect.width);
      // Add space separator when spans are visually separated horizontally
      if (gap > Math.max(0.002, run.rawRect.height * 0.16) && !lineText.endsWith(' ') && !run.text.startsWith(' ')) {
        lineText += ' ';
      }
    }
    if (lineText.length >= MAX_SCAN_LINE_LENGTH) break;
    const room = MAX_SCAN_LINE_LENGTH - lineText.length;
    const sliced = run.text.slice(0, room);
    const start = lineText.length;
    lineText += sliced;
    segments.push({ run, start, end: start + sliced.length });
  }

  return { lineText, segments };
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

/**
 * Pure line-reconstruction & ReDoS-bounded regex PII scanner over normalized PDF text runs.
 */
export function buildPiiMatchesFromRuns(runs: PdfTextRun[]): PiiMatch[] {
  const lines = groupRunsIntoLines(runs);
  const candidates: Array<PiiMatch & { priority: number; spanStart: number; spanEnd: number; lineIdx: number }> = [];

  lines.forEach((line, lineIdx) => {
    const { lineText, segments } = indexLineSegments(line);

    for (const rule of PII_RULES) {
      for (const pattern of rule.patterns) {
        const re = new RegExp(pattern.source, pattern.flags);
        let hit: RegExpExecArray | null;
        let guard = 0;
        while ((hit = re.exec(lineText)) !== null && guard < 200) {
          guard += 1;
          if (hit[0].length === 0) {
            re.lastIndex += 1;
            continue;
          }

          // If rule captures an inner value (e.g., group 1 after "ID No:"), box only the secret
          let matchedText = hit[0];
          let spanStart = hit.index;
          if (hit.length > 1 && typeof hit[1] === 'string' && hit[1].length > 0) {
            const innerOffset = hit[0].indexOf(hit[1]);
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

  return kept
    .sort((a, b) => a.rawRect.y - b.rawRect.y || a.rawRect.x - b.rawRect.x)
    .map(({ id, category, label, maskedPreview, rawRect }) => ({
      id,
      category,
      label,
      maskedPreview,
      rawRect,
    }));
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

    // Handle horizontal vs 90deg rotated PDF text streams cleanly
    const isHorizontal = Math.abs(tm[0]) >= Math.abs(tm[1]);
    let rawX: number;
    let rawY: number;
    let rawW: number;
    let rawH: number;

    if (isHorizontal) {
      const spanW = Math.max(4, item.width || trimmed.length * fontHeight * 0.52);
      rawX = (tm[0] >= 0 ? tx : tx - spanW) / viewW;
      rawY = (ty - fontHeight * 0.85) / viewH;
      rawW = spanW / viewW;
      rawH = (fontHeight * 1.12) / viewH;
    } else {
      const spanH = Math.max(4, item.width || trimmed.length * fontHeight * 0.52);
      rawX = (tx - fontHeight * 0.85) / viewW;
      rawY = (tm[1] >= 0 ? ty : ty - spanH) / viewH;
      rawW = (fontHeight * 1.12) / viewW;
      rawH = spanH / viewH;
    }

    runs.push({
      text: trimmed,
      rawRect: normalizeRect({ x: rawX, y: rawY, width: rawW, height: rawH }),
    });
  }

  return { textItemCount, runs };
}

/**
 * Searches normalized PDF text lines for exact case-insensitive literal occurrences
 * so users can redact names, employers, or addresses across long documents.
 */
export function buildKeywordMatchesFromRuns(runs: PdfTextRun[], query: string): PiiMatch[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return [];

  const lines = groupRunsIntoLines(runs);
  const matches: PiiMatch[] = [];

  for (const line of lines) {
    const { lineText, segments } = indexLineSegments(line);
    const lower = lineText.toLowerCase();
    let offset = 0;
    let guard = 0;
    while (guard < 200) {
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
  }

  return matches.sort((a, b) => a.rawRect.y - b.rawRect.y || a.rawRect.x - b.rawRect.x);
}

async function visitPdfPageRuns(
  pages: DocumentPage[],
  pdfjsLoader: (() => Promise<PdfJsModule>) | undefined,
  onPageRuns: (page: DocumentPage, runs: PdfTextRun[], textItemCount: number) => void,
  onNonPdfOrMissing?: (page: DocumentPage) => void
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
    const loadingTask = pdfjs.getDocument({ data: bytes.slice() });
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
  pdfjsLoader?: () => Promise<PdfJsModule>
): Promise<Record<string, PiiPageScanResult>> {
  const results: Record<string, PiiPageScanResult> = {};
  await visitPdfPageRuns(
    pages,
    pdfjsLoader,
    (page, runs, textItemCount) => {
      results[page.id] = {
        hasTextLayer: textItemCount > 0,
        textItemCount,
        matches: buildPiiMatchesFromRuns(runs),
      };
    },
    (page) => {
      results[page.id] = { hasTextLayer: false, textItemCount: 0, matches: [] };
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
  pdfjsLoader?: () => Promise<PdfJsModule>
): Promise<Record<string, PiiMatch[]>> {
  const results: Record<string, PiiMatch[]> = {};
  if (!query.trim()) return results;
  await visitPdfPageRuns(pages, pdfjsLoader, (page, runs) => {
    const matches = buildKeywordMatchesFromRuns(runs, query);
    if (matches.length > 0) results[page.id] = matches;
  });
  return results;
}
