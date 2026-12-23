import type { CanvasFactory, CanvasLike, DocumentPage, WatermarkLayer } from './types';
import { purgeCanvas } from './canvasLifecycle';
import { getOrientedDimensions, normalizeRect, scaleDimensionsToMaxEdge } from './geometry';
import { REDACTION_RENDERERS, sampleBoxPerimeterBackground } from './redact/registry';
import { WATERMARK_RENDERERS } from './watermark/registry';
import { isLayerBlank } from './watermark/textFormat';
import { ENGINE_COPY } from '../copy/engine';

/**
 * Parses human page range expressions (e.g., "1-3, 5, 10-12", "odd", "even") into 1-based page numbers.
 */
export function parsePageRange(expr: string, totalPages: number): Set<number> {
  const result = new Set<number>();
  if (totalPages <= 0) return result;
  const normalized = expr.trim().toLowerCase();
  if (!normalized) {
    for (let i = 1; i <= totalPages; i += 1) result.add(i);
    return result;
  }

  for (const part of normalized.split(',')) {
    const token = part.trim();
    if (!token) continue;
    if (token === 'all') {
      for (let i = 1; i <= totalPages; i += 1) result.add(i);
      continue;
    }
    if (token === 'odd') {
      for (let i = 1; i <= totalPages; i += 2) result.add(i);
      continue;
    }
    if (token === 'even') {
      for (let i = 2; i <= totalPages; i += 2) result.add(i);
      continue;
    }
    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const a = Math.max(1, parseInt(rangeMatch[1], 10));
      const b = Math.min(totalPages, parseInt(rangeMatch[2], 10));
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      for (let i = lo; i <= hi; i += 1) result.add(i);
    } else if (/^\d+$/.test(token)) {
      const n = parseInt(token, 10);
      if (n >= 1 && n <= totalPages) result.add(n);
    }
  }
  return result;
}

/** 1-based numbers of the pages a layer limited to some pages is meant for, whether or not it is shown. */
export function layerPageNumbers(
  { pageRange, pageIds = [] }: Pick<WatermarkLayer, 'pageRange' | 'pageIds'>,
  pages: readonly DocumentPage[]
): number[] {
  const range = pageRange?.trim() ? parsePageRange(pageRange, pages.length) : null;
  return pages.flatMap((page, index) => ((range ? range.has(index + 1) : pageIds.includes(page.id)) ? [index + 1] : []));
}

/**
 * Returns true if the layer is active and targets the given page.
 */
export function doesLayerApplyToPage(
  layer: WatermarkLayer,
  page: DocumentPage,
  pageIndex?: number,
  totalPages?: number
): boolean {
  if (!layer.enabled || !page.applyWatermark) return false;
  if (layer.pageScope === 'selected') {
    if (layer.pageRange !== undefined && layer.pageRange.trim() !== '') {
      if (pageIndex === undefined) return false;
      const cap = Math.max(totalPages ?? pageIndex + 1, pageIndex + 1);
      return parsePageRange(layer.pageRange, cap).has(pageIndex + 1);
    }
    if (layer.pageIds && layer.pageIds.length > 0) {
      return layer.pageIds.includes(page.id);
    }
    return false;
  }
  return true;
}

/** True when the layer leaves a mark on the page: it applies there and has something to draw. */
export function doesLayerPrintOnPage(
  layer: WatermarkLayer,
  page: DocumentPage,
  pageIndex?: number,
  totalPages?: number
): boolean {
  return doesLayerApplyToPage(layer, page, pageIndex, totalPages) && !isLayerBlank(layer);
}

export interface RenderPageOptions {
  fillBackground?: string;
}

/**
 * Pure SOLID compositor: applies PagePrep (rotation + crop), burns per-page redactions
 * into pixels, and draws enabled WatermarkLayer strategies matching the page scope.
 */
export function renderPageToCanvas(
  sourceCanvas: CanvasLike,
  page: DocumentPage,
  layers: WatermarkLayer[],
  maxEdge: number,
  factory: CanvasFactory,
  pageIndex?: number,
  totalPages?: number,
  options?: RenderPageOptions
): CanvasLike {
  const oriented = getOrientedDimensions(sourceCanvas.width, sourceCanvas.height, page.prep);
  const scaled = scaleDimensionsToMaxEdge(oriented.width, oriented.height, maxEdge);
  const outCanvas = factory.create(scaled.width, scaled.height);
  const ctx = outCanvas.getContext('2d');
  if (!ctx) {
    purgeCanvas(outCanvas);
    throw new Error(ENGINE_COPY.compositorFailed);
  }

  if (options?.fillBackground) {
    // Only fill opaque paper when flattening to alpha-less targets (e.g. JPEG);
    // keep alpha transparent for PNG so original transparency stays intact.
    ctx.save();
    ctx.fillStyle = options.fillBackground;
    ctx.fillRect(0, 0, scaled.width, scaled.height);
    ctx.restore();
  }

  // 1. Draw rotated + cropped source onto clean canvas (strips all EXIF metadata).
  const isQuarter = page.prep.rotation === 90 || page.prep.rotation === 270;
  const fullOrientedW = isQuarter ? sourceCanvas.height : sourceCanvas.width;
  const fullOrientedH = isQuarter ? sourceCanvas.width : sourceCanvas.height;

  const crop = page.prep.crop
    ? normalizeRect(page.prep.crop)
    : { x: 0, y: 0, width: 1, height: 1 };

  const scaleX = scaled.width / Math.max(1, fullOrientedW * crop.width);
  const scaleY = scaled.height / Math.max(1, fullOrientedH * crop.height);

  ctx.save();
  ctx.scale(scaleX, scaleY);
  ctx.translate(-crop.x * fullOrientedW, -crop.y * fullOrientedH);
  ctx.translate(fullOrientedW / 2, fullOrientedH / 2);
  ctx.rotate((page.prep.rotation * Math.PI) / 180);
  ctx.drawImage(
    sourceCanvas,
    -sourceCanvas.width / 2,
    -sourceCanvas.height / 2,
    sourceCanvas.width,
    sourceCanvas.height
  );
  ctx.restore();

  const bounds = { width: scaled.width, height: scaled.height };

  // Pre-sample perimeter paper/card colors before earlier boxes mutate outCanvas.
  const preSampledHexByIndex = new Map<number, string>();
  for (let i = 0; i < page.redactions.length; i += 1) {
    const box = page.redactions[i];
    if (box.mode === 'auto-bg' || (box.mode === 'mask-stars' && !box.color)) {
      const sampled = sampleBoxPerimeterBackground(ctx, outCanvas, box, bounds, '#ffffff');
      preSampledHexByIndex.set(i, sampled.hex);
    }
  }

  // 2. Burn irreversible redactions into pixels BEFORE watermarks.
  for (let i = 0; i < page.redactions.length; i += 1) {
    const box = page.redactions[i];
    const renderer = REDACTION_RENDERERS[box.mode] ?? REDACTION_RENDERERS['solid-black'];
    const preHex = preSampledHexByIndex.get(i);
    const effectiveBox = preHex ? { ...box, color: preHex } : box;
    renderer.draw(ctx, outCanvas, effectiveBox, bounds);
  }

  // 3. Draw modular watermark layers in order for matching page scope.
  for (const layer of layers) {
    if (!doesLayerPrintOnPage(layer, page, pageIndex, totalPages)) continue;
    const renderer = WATERMARK_RENDERERS[layer.style];
    if (!renderer) continue;
    renderer.draw(ctx, bounds, layer);
  }

  return outCanvas;
}
