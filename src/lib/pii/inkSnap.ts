import { browserCanvasFactory, purgeCanvas } from '../canvasLifecycle';
import { boundingRect, clampRect } from '../geometry';
import type { CanvasFactory, NormalizedRect } from '../types';
import type { PiiMatch, PiiMatchPart } from './types';

/** Target longest side (px) when inspecting dark ink next to invisible OCR matches. */
const SNAP_RENDER_MAX_EDGE = 1600;
/** Brightness drop (0-255) below local background that counts as glyph ink. */
const INK_CONTRAST_THRESHOLD = 45;
/** Floor for local paper luminance so dark areas never invert the threshold. */
const MIN_PAPER_LUMINANCE = 160;
/** Single blank pixel tolerated inside anti-aliased strokes without crossing word spaces. */
const MAX_STROKE_GAP_PX = 1;
/** Extra margin (px) added only to edges that actually expanded into ink. */
const SNAPPED_EDGE_MARGIN_PX = 2;

export interface InkBuffer {
  luma: Uint8Array;
  width: number;
  height: number;
}

/** Extracts 8-bit grayscale luminance (0-255) from RGBA pixel bytes. */
export function rgbaToLuminance(rgba: ArrayLike<number>, width: number, height: number): InkBuffer {
  const len = width * height;
  const luma = new Uint8Array(len);
  for (let i = 0, p = 0; i < len; i += 1, p += 4) {
    luma[i] = Math.round((rgba[p] * 299 + rgba[p + 1] * 587 + rgba[p + 2] * 114) / 1000);
  }
  return { luma, width, height };
}

function estimateLocalPaperLum(
  { luma, width, height }: InkBuffer,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  pad: number
): number {
  const wx0 = Math.max(0, x0 - pad);
  const wy0 = Math.max(0, y0 - pad);
  const wx1 = Math.min(width, x1 + pad);
  const wy1 = Math.min(height, y1 + pad);
  const hist = new Uint32Array(256);
  let total = 0;
  const step = wx1 - wx0 > 400 ? 2 : 1;
  for (let y = wy0; y < wy1; y += step) {
    const row = y * width;
    for (let x = wx0; x < wx1; x += step) {
      hist[luma[row + x]] += 1;
      total += 1;
    }
  }
  const target = Math.floor(total * 0.85);
  let seen = 0;
  for (let v = 0; v < 256; v += 1) {
    seen += hist[v];
    if (seen >= target) return Math.max(MIN_PAPER_LUMINANCE, v);
  }
  return 255;
}

function walkEdgeOutward(
  start: number,
  step: -1 | 1,
  limit: number,
  maxSteps: number,
  hasInkAt: (pos: number) => boolean
): number {
  const checkIndex = (edge: number) => (step < 0 ? edge - 1 : edge);
  const touched =
    hasInkAt(checkIndex(start) - step) ||
    hasInkAt(checkIndex(start)) ||
    hasInkAt(checkIndex(start) + step);
  if (!touched) return start;

  let best = start;
  let gap = 0;
  for (let walked = 0; walked < maxSteps; walked += 1) {
    const probe = step < 0 ? best - 1 - gap : best + gap;
    if (probe < 0 || probe >= limit) break;
    if (hasInkAt(probe)) {
      best = step < 0 ? probe : probe + 1;
      gap = 0;
    } else if (gap < MAX_STROKE_GAP_PX) {
      gap += 1;
    } else {
      break;
    }
  }
  return best;
}

/**
 * Expands `box` outward across contiguous dark pixels along any boundary that intersects
 * or touches glyph ink, stopping at clean whitespace gaps so neighboring words are left alone.
 */
export function expandBoxToAdjacentInk(
  buffer: InkBuffer,
  box: NormalizedRect
): { box: NormalizedRect; tightInk: NormalizedRect } {
  const { luma, width, height } = buffer;
  const x0 = Math.max(0, Math.min(width - 1, Math.floor(box.x * width)));
  const y0 = Math.max(0, Math.min(height - 1, Math.floor(box.y * height)));
  const x1 = Math.max(x0 + 1, Math.min(width, Math.ceil((box.x + box.width) * width)));
  const y1 = Math.max(y0 + 1, Math.min(height, Math.ceil((box.y + box.height) * height)));

  const linePx = Math.max(4, Math.min(x1 - x0, y1 - y0));
  const bgLum = estimateLocalPaperLum(buffer, x0, y0, x1, y1, linePx);
  const inkCutoff = bgLum - INK_CONTRAST_THRESHOLD;

  const isHorizontal = x1 - x0 >= y1 - y0;
  const maxCross = Math.max(4, Math.round(linePx * 0.6));
  const maxAlong = Math.max(10, Math.round(linePx * 1.1));
  const maxX = isHorizontal ? maxAlong : maxCross;
  const maxY = isHorizontal ? maxCross : maxAlong;

  const colHasInk = (x: number, ys: number, ye: number): boolean => {
    if (x < 0 || x >= width) return false;
    for (let y = ys; y < ye; y += 1) {
      if (luma[y * width + x] < inkCutoff) return true;
    }
    return false;
  };

  const rowHasInk = (y: number, xs: number, xe: number): boolean => {
    if (y < 0 || y >= height) return false;
    const span = xe - xs;
    let dark = 0;
    const row = y * width;
    for (let x = xs; x < xe; x += 1) {
      if (luma[row + x] < inkCutoff) dark += 1;
    }
    // Avoid tracking full-width horizontal table borders immediately above or below a line.
    if (span >= linePx * 3 && dark >= span * 0.88) return false;
    return dark > 0;
  };

  let nx0 = x0;
  let ny0 = y0;
  let nx1 = x1;
  let ny1 = y1;

  for (let pass = 0; pass < 2; pass += 1) {
    ny0 = walkEdgeOutward(ny0, -1, height, maxY - (y0 - ny0), (y) => rowHasInk(y, nx0, nx1));
    ny1 = walkEdgeOutward(ny1, 1, height, maxY - (ny1 - y1), (y) => rowHasInk(y, nx0, nx1));
    nx0 = walkEdgeOutward(nx0, -1, width, maxX - (x0 - nx0), (x) => colHasInk(x, ny0, ny1));
    nx1 = walkEdgeOutward(nx1, 1, width, maxX - (nx1 - x1), (x) => colHasInk(x, ny0, ny1));
  }

  const tightInk = clampRect({
    x: nx0 / width,
    y: ny0 / height,
    width: (nx1 - nx0) / width,
    height: (ny1 - ny0) / height,
  });

  if (nx0 < x0) nx0 = Math.max(0, nx0 - SNAPPED_EDGE_MARGIN_PX);
  if (ny0 < y0) ny0 = Math.max(0, ny0 - SNAPPED_EDGE_MARGIN_PX);
  if (nx1 > x1) nx1 = Math.min(width, nx1 + SNAPPED_EDGE_MARGIN_PX);
  if (ny1 > y1) ny1 = Math.min(height, ny1 + SNAPPED_EDGE_MARGIN_PX);

  const snappedBox = clampRect({
    x: Math.min(box.x, nx0 / width),
    y: Math.min(box.y, ny0 / height),
    width: Math.max(box.x + box.width, nx1 / width) - Math.min(box.x, nx0 / width),
    height: Math.max(box.y + box.height, ny1 / height) - Math.min(box.y, ny0 / height),
  });

  return { box: snappedBox, tightInk };
}

/** Browser canvas factory when available (DOM or working OffscreenCanvas); undefined in plain Node. */
export function getDefaultCanvasFactory(): CanvasFactory | undefined {
  return typeof document !== 'undefined' || typeof OffscreenCanvas !== 'undefined'
    ? browserCanvasFactory
    : undefined;
}

interface RenderablePdfPage<TViewport extends { width: number; height: number }> {
  getViewport(params: { scale: number }): TViewport;
  render(params: { canvas: HTMLCanvasElement; canvasContext: CanvasRenderingContext2D; viewport: TViewport }): {
    promise: Promise<void>;
    cancel?: () => void;
  };
}

/** Renders `pdfPage` once into an 8-bit grayscale buffer and snaps invisible OCR matches onto adjacent ink. */
export async function snapHiddenMatchesToPageInk<TViewport extends { width: number; height: number }>(
  pdfPage: RenderablePdfPage<TViewport>,
  matches: PiiMatch[],
  factory: CanvasFactory
): Promise<PiiMatch[]> {
  if (!matches.some((m) => m.fromInvisible)) return matches;

  const base = pdfPage.getViewport({ scale: 1 });
  const longest = Math.max(1, base.width, base.height);
  const viewport = pdfPage.getViewport({ scale: SNAP_RENDER_MAX_EDGE / longest });
  const width = Math.max(1, Math.round(viewport.width));
  const height = Math.max(1, Math.round(viewport.height));
  const canvas = factory.create(width, height);
  let renderTask: { promise: Promise<void>; cancel?: () => void } | null = null;
  try {
    const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D | null;
    if (!ctx || typeof ctx.getImageData !== 'function') return matches;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    renderTask = pdfPage.render({
      canvas: canvas as unknown as HTMLCanvasElement,
      canvasContext: ctx,
      viewport,
    });
    await renderTask.promise;
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const buffer = rgbaToLuminance(data, canvas.width, canvas.height);

    return matches.map((match) => {
      if (!match.fromInvisible) return match;
      const sourceParts: PiiMatchPart[] = match.parts ?? [{ box: match.rawRect, glyphs: match.rawRect }];
      const parts = sourceParts.map((part): PiiMatchPart => {
        const { box, tightInk } = expandBoxToAdjacentInk(buffer, part.box);
        const glyphs = boundingRect([part.glyphs, tightInk]);
        return { box, glyphs };
      });
      return {
        ...match,
        rawRect: boundingRect(parts.map((part) => part.box)),
        ...(match.parts ? { parts } : {}),
      };
    });
  } finally {
    renderTask?.cancel?.();
    purgeCanvas(canvas);
  }
}
