import type { NormalizedRect, PagePrep, RotationDeg } from './types';

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function normalizeRect(rect: NormalizedRect): NormalizedRect {
  const x1 = clamp01(Math.min(rect.x, rect.x + rect.width));
  const y1 = clamp01(Math.min(rect.y, rect.y + rect.height));
  const x2 = clamp01(Math.max(rect.x, rect.x + rect.width));
  const y2 = clamp01(Math.max(rect.y, rect.y + rect.height));
  return {
    x: x1,
    y: y1,
    width: Math.max(0.01, x2 - x1),
    height: Math.max(0.01, y2 - y1),
  };
}

export function rectsIntersect(a: NormalizedRect, b: NormalizedRect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export function rotateStep(current: RotationDeg, delta: 90 | -90): RotationDeg {
  const next = (current + delta + 360) % 360;
  return next as RotationDeg;
}

export function getOrientedDimensions(
  srcWidth: number,
  srcHeight: number,
  prep: PagePrep
): { width: number; height: number } {
  const isQuarterTurn = prep.rotation === 90 || prep.rotation === 270;
  const orientedW = isQuarterTurn ? srcHeight : srcWidth;
  const orientedH = isQuarterTurn ? srcWidth : srcHeight;
  if (!prep.crop) {
    return { width: orientedW, height: orientedH };
  }
  const crop = normalizeRect(prep.crop);
  return {
    width: Math.max(1, Math.round(orientedW * crop.width)),
    height: Math.max(1, Math.round(orientedH * crop.height)),
  };
}

/**
 * Maps a normalized [0..1] rectangle in unrotated, uncropped source space
 * into post-rotation, post-crop stage space matching compositor.ts.
 * Returns null when the rectangle lies outside the active crop region.
 */
export function transformRawRectToStage(
  rawRect: NormalizedRect,
  prep: PagePrep
): NormalizedRect | null {
  const src = normalizeRect(rawRect);
  const x1 = src.x;
  const y1 = src.y;
  const x2 = src.x + src.width;
  const y2 = src.y + src.height;

  let oriented: NormalizedRect;
  switch (prep.rotation) {
    case 90:
      oriented = { x: 1 - y2, y: x1, width: y2 - y1, height: x2 - x1 };
      break;
    case 180:
      oriented = { x: 1 - x2, y: 1 - y2, width: x2 - x1, height: y2 - y1 };
      break;
    case 270:
      oriented = { x: y1, y: 1 - x2, width: y2 - y1, height: x2 - x1 };
      break;
    case 0:
    default:
      oriented = { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
      break;
  }

  if (!prep.crop) {
    return normalizeRect(oriented);
  }

  const crop = normalizeRect(prep.crop);
  const ix1 = Math.max(oriented.x, crop.x);
  const iy1 = Math.max(oriented.y, crop.y);
  const ix2 = Math.min(oriented.x + oriented.width, crop.x + crop.width);
  const iy2 = Math.min(oriented.y + oriented.height, crop.y + crop.height);

  if (ix2 <= ix1 || iy2 <= iy1) {
    return null;
  }

  return normalizeRect({
    x: (ix1 - crop.x) / crop.width,
    y: (iy1 - crop.y) / crop.height,
    width: (ix2 - ix1) / crop.width,
    height: (iy2 - iy1) / crop.height,
  });
}

export function scaleDimensionsToMaxEdge(
  width: number,
  height: number,
  maxEdge: number
): { width: number; height: number; scale: number } {
  const longest = Math.max(width, height);
  if (longest <= maxEdge || longest === 0) {
    return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)), scale: 1 };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    scale,
  };
}

export function sanitizeFilename(raw: string, fallback = 'readydoc-export'): string {
  const stripped = raw
    .replace(/\.[^.]+$/, '')
    .replace(/\.\.+/g, '-')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 80);
  return stripped || fallback;
}
