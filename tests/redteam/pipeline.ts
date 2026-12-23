import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, type Canvas } from '@napi-rs/canvas';
import { exportDocumentPack } from '../../src/lib/exporter';
import { scanDocumentPagesForPii } from '../../src/lib/pii/pdfTextScanner';
import { projectPiiSuggestions } from '../../src/lib/pii/projection';
import type { PiiPageScanResult } from '../../src/lib/pii/types';
import { REDACTION_RENDERERS } from '../../src/lib/redact/registry';
import type { CanvasLike, DocumentPage, ExportFormat, RedactionBox, RedactionMode } from '../../src/lib/types';
import { canvasFactory, encodeCanvas, legacyPdfJsLoader, renderPdfPage, textMeasurer } from './support/env';
import { leak, pass, type Artifact, type Finding } from './types';

const WORK_DIR = mkdtempSync(join(tmpdir(), 'readydoc-redteam-'));

/** Brightness difference (0-255) that counts as ink when comparing a page with and without its secret. */
const INK_DIFFERENCE = 60;
/** Share of the secret's ink that may stay outside every box before it counts as a leak. */
const MAX_UNCOVERED_INK = 0.01;
/** Brightness (0-255) above which a pixel of the box mask counts as "not covered". */
const BOX_MASK_BLANK = 8;

export interface ExportRun {
  page: DocumentPage;
  scan: PiiPageScanResult;
  boxes: RedactionBox[];
  artifact: Artifact;
}

export function pageFor(bytes: Uint8Array, id = 'redteam-page'): DocumentPage {
  return {
    id,
    sourceName: 'redteam.pdf (p.1)',
    sourceType: 'pdf',
    sourceBlob: new Blob([bytes.slice()], { type: 'application/pdf' }),
    pdfPageNumber: 1,
    width: 1224,
    height: 1584,
    thumbnailUrl: '',
    prep: { rotation: 0, crop: null },
    redactions: [],
    applyWatermark: false,
  };
}

/** The app's own scanner, with a real font measurer, on one page. */
export async function scanPage(page: DocumentPage): Promise<PiiPageScanResult> {
  const results = await scanDocumentPagesForPii([page], legacyPdfJsLoader, undefined, {
    measurer: textMeasurer,
    canvasFactory,
  });
  return results[page.id];
}

/** What the "Hide all" button creates: one box over every detected match. */
export function hideAllBoxes(page: DocumentPage, scan: PiiPageScanResult, mode: RedactionMode = 'solid-black'): RedactionBox[] {
  return projectPiiSuggestions(scan.matches, page, new Set()).flatMap((suggestion, index) =>
    suggestion.parts.map(({ box }, partIndex) => ({ id: `hide-${index}-${partIndex}`, ...box, mode }))
  );
}

export interface ExportOptions {
  format?: Exclude<ExportFormat, 'zip'>;
  password?: string;
}

/** Runs the app's real exporter (compositor, compression, packaging, verification) on a page. */
export async function exportThroughApp(
  page: DocumentPage,
  boxes: RedactionBox[],
  name: string,
  options: ExportOptions = {}
): Promise<Artifact> {
  const format = options.format ?? 'pdf';
  const artifact = await exportDocumentPack(
    [{ ...page, redactions: boxes }],
    [],
    {
      format,
      imageMime: format === 'png' ? 'image/png' : 'image/jpeg',
      targetBytes: null,
      baseFilename: 'redteam',
      ...(options.password ? { password: options.password } : {}),
    },
    undefined,
    canvasFactory,
    legacyPdfJsLoader,
    encodeCanvas
  );
  const bytes = new Uint8Array(await artifact.blob.arrayBuffer());
  const path = join(WORK_DIR, `${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.${format}`);
  writeFileSync(path, bytes);
  return {
    name,
    format,
    bytes,
    path,
    boxes: boxes.map((box) => ({ x: box.x, y: box.y, width: box.width, height: box.height, solid: box.mode === 'solid-black' || box.mode === 'solid-white' })),
    ...(options.password ? { password: options.password } : {}),
  };
}

/** Scan, hide everything detected, export through the real pipeline. */
export async function redactAndExport(bytes: Uint8Array, name: string, options: ExportOptions = {}): Promise<ExportRun> {
  const page = pageFor(bytes);
  const scan = await scanPage(page);
  const boxes = hideAllBoxes(page, scan);
  const artifact = await exportThroughApp(page, boxes, name, options);
  return { page, scan, boxes, artifact };
}

function brightness(canvas: Canvas): Uint8Array {
  const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  const levels = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0, j = 0; i < data.length; i += 4, j += 1) levels[j] = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
  return levels;
}

/**
 * Compares the page with and without its secret to find exactly which pixels are the secret, then
 * measures how much of that ink lies outside every box. Catches slivers of glyphs no extractor sees.
 */
export async function inkLeftUncovered(withSecret: Uint8Array, withoutSecret: Uint8Array, boxes: RedactionBox[]): Promise<Finding> {
  const id = 'image.ink-left-uncovered';
  const [a, b] = [await renderPdfPage(withSecret), await renderPdfPage(withoutSecret)];
  const [la, lb] = [brightness(a), brightness(b)];
  const ink = new Uint8Array(la.length);
  let inkPixels = 0;
  for (let i = 0; i < la.length; i += 1) {
    if (Math.abs(la[i] - lb[i]) > INK_DIFFERENCE) {
      ink[i] = 1;
      inkPixels += 1;
    }
  }
  if (inkPixels === 0) return pass(id, 'the secret is not visible on the rendered page, so there is nothing to leak');

  const mask = createCanvas(a.width, a.height) as Canvas;
  const ctx = mask.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, a.width, a.height);
  for (const box of boxes) {
    REDACTION_RENDERERS['solid-black'].draw(ctx as never, mask as unknown as CanvasLike, box, { width: a.width, height: a.height });
  }
  const covered = brightness(mask);
  let uncovered = 0;
  for (let i = 0; i < ink.length; i += 1) if (ink[i] && covered[i] > BOX_MASK_BLANK) uncovered += 1;
  const share = uncovered / inkPixels;
  const detail = `${(share * 100).toFixed(1)}% of the secret's ${inkPixels} ink pixels lie outside every box`;
  return share > MAX_UNCOVERED_INK ? leak(id, detail) : pass(id, detail);
}
