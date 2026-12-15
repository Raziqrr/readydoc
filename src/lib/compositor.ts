import type { CanvasFactory, CanvasLike, DocumentPage, WatermarkLayer } from './types';
import { getOrientedDimensions, normalizeRect, scaleDimensionsToMaxEdge } from './geometry';
import { REDACTION_RENDERERS } from './redact/registry';
import { WATERMARK_RENDERERS } from './watermark/registry';

/**
 * Returns true if the layer is active and targets the given page.
 */
export function doesLayerApplyToPage(layer: WatermarkLayer, page: DocumentPage): boolean {
  if (!layer.enabled || !page.applyWatermark) return false;
  if (layer.pageScope === 'selected') {
    return (layer.pageIds ?? []).includes(page.id);
  }
  return true;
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
  factory: CanvasFactory
): CanvasLike {
  const oriented = getOrientedDimensions(sourceCanvas.width, sourceCanvas.height, page.prep);
  const scaled = scaleDimensionsToMaxEdge(oriented.width, oriented.height, maxEdge);
  const outCanvas = factory.create(scaled.width, scaled.height);
  const ctx = outCanvas.getContext('2d');
  if (!ctx) throw new Error('Failed to create compositor 2D context.');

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

  // 2. Burn irreversible redactions into pixels BEFORE watermarks.
  for (const box of page.redactions) {
    const renderer = REDACTION_RENDERERS[box.mode];
    renderer.draw(ctx, outCanvas, box, bounds);
  }

  // 3. Draw modular watermark layers in order for matching page scope.
  for (const layer of layers) {
    if (!doesLayerApplyToPage(layer, page)) continue;
    const renderer = WATERMARK_RENDERERS[layer.style];
    renderer.draw(ctx, bounds, layer);
  }

  return outCanvas;
}
