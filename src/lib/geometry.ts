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
