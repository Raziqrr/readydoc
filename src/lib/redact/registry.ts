import type { Canvas2DLike, CanvasLike, NormalizedRect, RedactionMode, RedactionRenderer, RenderBounds } from '../types';
import { normalizeRect } from '../geometry';

function toPixelRect(box: NormalizedRect, bounds: RenderBounds) {
  const n = normalizeRect(box);
  return {
    x: Math.round(n.x * bounds.width),
    y: Math.round(n.y * bounds.height),
    w: Math.max(2, Math.round(n.width * bounds.width)),
    h: Math.max(2, Math.round(n.height * bounds.height)),
  };
}

const solidBlackRenderer: RedactionRenderer = {
  mode: 'solid-black',
  draw(ctx: Canvas2DLike, _source: CanvasLike, box: NormalizedRect & { color?: string }, bounds: RenderBounds): void {
    const r = toPixelRect(box, bounds);
    ctx.save();
    ctx.fillStyle = box.color || '#000000';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.restore();
  },
};

const solidWhiteRenderer: RedactionRenderer = {
  mode: 'solid-white',
  draw(ctx: Canvas2DLike, _source: CanvasLike, box: NormalizedRect & { color?: string }, bounds: RenderBounds): void {
    const r = toPixelRect(box, bounds);
    ctx.save();
    ctx.fillStyle = box.color || '#ffffff';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.restore();
  },
};

const pixelateRenderer: RedactionRenderer = {
  mode: 'pixelate',
  draw(
    ctx: Canvas2DLike,
    sourceCanvas: CanvasLike,
    box: NormalizedRect & { blurBlockSize?: number },
    bounds: RenderBounds
  ): void {
    const r = toPixelRect(box, bounds);
    const refLongest = Math.max(bounds.width, bounds.height);
    const blockSize =
      typeof box.blurBlockSize === 'number' && Number.isFinite(box.blurBlockSize)
        ? Math.max(4, Math.round((Math.min(48, Math.max(6, box.blurBlockSize)) / 1000) * refLongest))
        : Math.max(8, Math.round(Math.min(r.w, r.h) * 0.28));

    if (typeof ctx.getImageData !== 'function' || typeof ctx.putImageData !== 'function') {
      // Fallback for minimal mock contexts
      ctx.save();
      ctx.fillStyle = '#64748b';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.restore();
      return;
    }

    const safeW = Math.min(r.w, Math.max(1, sourceCanvas.width - r.x));
    const safeH = Math.min(r.h, Math.max(1, sourceCanvas.height - r.y));
    if (safeW <= 0 || safeH <= 0) return;

    const img = ctx.getImageData(r.x, r.y, safeW, safeH);
    const data = img.data;
    for (let by = 0; by < safeH; by += blockSize) {
      for (let bx = 0; bx < safeW; bx += blockSize) {
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let count = 0;
        const maxY = Math.min(safeH, by + blockSize);
        const maxX = Math.min(safeW, bx + blockSize);
        for (let py = by; py < maxY; py += 1) {
          for (let px = bx; px < maxX; px += 1) {
            const idx = (py * safeW + px) * 4;
            sumR += data[idx];
            sumG += data[idx + 1];
            sumB += data[idx + 2];
            count += 1;
          }
        }
        const avgR = Math.round(sumR / count);
        const avgG = Math.round(sumG / count);
        const avgB = Math.round(sumB / count);
        for (let py = by; py < maxY; py += 1) {
          for (let px = bx; px < maxX; px += 1) {
            const idx = (py * safeW + px) * 4;
            data[idx] = avgR;
            data[idx + 1] = avgG;
            data[idx + 2] = avgB;
            data[idx + 3] = 255;
          }
        }
      }
    }
    ctx.putImageData(img, r.x, r.y);
  },
};

export const REDACTION_RENDERERS: Record<RedactionMode, RedactionRenderer> = {
  'solid-black': solidBlackRenderer,
  'solid-white': solidWhiteRenderer,
  pixelate: pixelateRenderer,
};
