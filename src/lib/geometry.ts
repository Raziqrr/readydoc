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

/** Cuts a rectangle to the page. Keeps thin ones thin, unlike {@link normalizeRect}, which is for boxes drawn by hand. */
export function clampRect(rect: NormalizedRect): NormalizedRect {
  const x = clamp01(rect.x);
  const y = clamp01(rect.y);
  return { x, y, width: clamp01(rect.x + rect.width) - x, height: clamp01(rect.y + rect.height) - y };
}

export function rectsIntersect(a: NormalizedRect, b: NormalizedRect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

/** Smallest rectangle around all of `rects` (at least one is needed). */
export function boundingRect(rects: readonly NormalizedRect[]): NormalizedRect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    width: Math.max(...rects.map((r) => r.x + r.width)) - x,
    height: Math.max(...rects.map((r) => r.y + r.height)) - y,
  };
}

/** Area of the overlap between two rectangles (0 when they only touch or miss). */
export function intersectionArea(a: NormalizedRect, b: NormalizedRect): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

/**
 * Fraction (0..1) of `target` covered by the union of `boxes`. Overlapping boxes are
 * counted once, so two half-boxes that meet in the middle cover the target fully.
 */
export function rectCoverageRatio(target: NormalizedRect, boxes: readonly NormalizedRect[]): number {
  const targetArea = target.width * target.height;
  if (!(targetArea > 0)) return 0;

  const targetRight = target.x + target.width;
  const targetBottom = target.y + target.height;
  const clipped = boxes
    .map((box) => ({
      left: Math.max(box.x, target.x),
      top: Math.max(box.y, target.y),
      right: Math.min(box.x + box.width, targetRight),
      bottom: Math.min(box.y + box.height, targetBottom),
    }))
    .filter((box) => box.right > box.left && box.bottom > box.top);
  if (clipped.length === 0) return 0;

  // Sweep vertical slabs between distinct x edges; merge the y-intervals crossing each slab.
  const xEdges = [...new Set(clipped.flatMap((box) => [box.left, box.right]))].sort((a, b) => a - b);
  let coveredArea = 0;
  for (let i = 0; i < xEdges.length - 1; i += 1) {
    const slabLeft = xEdges[i];
    const slabRight = xEdges[i + 1];
    const intervals = clipped
      .filter((box) => box.left <= slabLeft && box.right >= slabRight)
      .map((box) => [box.top, box.bottom] as const)
      .sort((a, b) => a[0] - b[0]);

    let coveredHeight = 0;
    let runStart = 0;
    let runEnd = -Infinity;
    for (const [top, bottom] of intervals) {
      if (top > runEnd) {
        if (runEnd > runStart) coveredHeight += runEnd - runStart;
        runStart = top;
        runEnd = bottom;
      } else if (bottom > runEnd) {
        runEnd = bottom;
      }
    }
    if (runEnd > runStart) coveredHeight += runEnd - runStart;
    coveredArea += coveredHeight * (slabRight - slabLeft);
  }
  return Math.min(1, coveredArea / targetArea);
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
  const src = clampRect(rawRect);
  if (!(src.width > 0 && src.height > 0)) return null; // off the page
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
    return clampRect(oriented);
  }

  const crop = normalizeRect(prep.crop);
  const ix1 = Math.max(oriented.x, crop.x);
  const iy1 = Math.max(oriented.y, crop.y);
  const ix2 = Math.min(oriented.x + oriented.width, crop.x + crop.width);
  const iy2 = Math.min(oriented.y + oriented.height, crop.y + crop.height);

  if (ix2 <= ix1 || iy2 <= iy1) {
    return null;
  }

  return clampRect({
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

/**
 * Returns true when a normalized crop rectangle covers effectively the entire page.
 */
export function isNearFullCrop(rect: NormalizedRect): boolean {
  return (
    rect.x <= 0.005 &&
    rect.y <= 0.005 &&
    rect.width >= 0.99 &&
    rect.height >= 0.99
  );
}

/**
 * Computes a fast, clamped single-page projected byte estimate from a baseline byte count
 * and normalized crop rectangle. Returns null when the baseline is missing or invalid.
 */
export function estimateCroppedBytes(baseBytes: number | null | undefined, rect: NormalizedRect): number | null {
  if (typeof baseBytes !== 'number' || !Number.isFinite(baseBytes) || baseBytes <= 0) {
    return null;
  }
  const safe = normalizeRect(rect);
  const areaRatio = Math.max(0.01, Math.min(1, safe.width * safe.height));
  return Math.max(1024, Math.round(baseBytes * areaRatio));
}

export type CropAspectPreset = 'free' | 'id-card' | 'a4' | '1-1' | '4-3';

export interface CropAspectPresetOption {
  id: CropAspectPreset;
  label: string;
  /** Ratio expressed as long-side / short-side (>= 1), or null for freeform. */
  longOverShort: number | null;
}

export const CROP_ASPECT_PRESETS: CropAspectPresetOption[] = [
  { id: 'free', label: 'Free', longOverShort: null },
  { id: 'id-card', label: 'ID Card', longOverShort: 85.6 / 53.98 },
  { id: 'a4', label: 'A4', longOverShort: 297 / 210 },
  { id: '1-1', label: '1:1', longOverShort: 1 },
  { id: '4-3', label: '4:3', longOverShort: 4 / 3 },
];

/**
 * Resolves a crop aspect preset to an exact width/height ratio matched to the oriented page.
 */
export function resolveCropAspectRatio(
  preset: CropAspectPreset,
  docW: number,
  docH: number
): number | null {
  const entry = CROP_ASPECT_PRESETS.find((p) => p.id === preset);
  if (!entry || entry.longOverShort === null) return null;
  if (entry.longOverShort === 1) return 1;
  return docW >= docH ? entry.longOverShort : 1 / entry.longOverShort;
}

/**
 * Fits a normalized crop rectangle to `targetAspect` (width / height in pixels),
 * centered on `currentRect`'s midpoint and clamped inside [0..1] without distortion.
 */
export function fitCropRectToAspectRatio(
  currentRect: NormalizedRect,
  docW: number,
  docH: number,
  targetAspect: number | null
): NormalizedRect {
  const safe = normalizeRect(currentRect);
  if (!targetAspect || !Number.isFinite(targetAspect) || targetAspect <= 0) return safe;
  const wDoc = Math.max(1, docW);
  const hDoc = Math.max(1, docH);

  const curW = safe.width * wDoc;
  const curH = safe.height * hDoc;
  const cx = (safe.x + safe.width / 2) * wDoc;
  const cy = (safe.y + safe.height / 2) * hDoc;

  // Choose the largest inscribed rectangle matching targetAspect bounded by current box (or doc).
  let nextW = Math.min(curW, curH * targetAspect);
  let nextH = nextW / targetAspect;
  if (nextW < Math.min(wDoc, 16) || nextH < Math.min(hDoc, 16)) {
    nextW = Math.min(wDoc, hDoc * targetAspect);
    nextH = nextW / targetAspect;
  }
  if (nextW > wDoc) {
    nextW = wDoc;
    nextH = nextW / targetAspect;
  }
  if (nextH > hDoc) {
    nextH = hDoc;
    nextW = nextH * targetAspect;
  }

  const xPx = Math.max(0, Math.min(wDoc - nextW, cx - nextW / 2));
  const yPx = Math.max(0, Math.min(hDoc - nextH, cy - nextH / 2));

  return normalizeRect({
    x: xPx / wDoc,
    y: yPx / hDoc,
    width: nextW / wDoc,
    height: nextH / hDoc,
  });
}

/**
 * Draws a normalized rectangle anchored at (startX, startY) across all 4 quadrants,
 * constrained to `targetAspect` (width / height in pixels) and clamped inside [0..1].
 */
export function drawRectWithAspect(
  startX: number,
  startY: number,
  currX: number,
  currY: number,
  docW: number,
  docH: number,
  targetAspect: number
): NormalizedRect {
  const wDoc = Math.max(1, docW);
  const hDoc = Math.max(1, docH);
  const ax = clamp01(startX) * wDoc;
  const ay = clamp01(startY) * hDoc;
  const cx = clamp01(currX) * wDoc;
  const cy = clamp01(currY) * hDoc;

  if (!Number.isFinite(targetAspect) || targetAspect <= 0) {
    return normalizeRect({
      x: Math.min(ax, cx) / wDoc,
      y: Math.min(ay, cy) / hDoc,
      width: Math.abs(cx - ax) / wDoc,
      height: Math.abs(cy - ay) / hDoc,
    });
  }

  // Minimum box matching targetAspect that also clears normalizeRect()'s 0.01 floor on both axes.
  const rawMinH = Math.max(hDoc * 0.01, (wDoc * 0.01) / targetAspect);
  const rawMinW = rawMinH * targetAspect;
  const fitScale = Math.min(1, wDoc / rawMinW, hDoc / rawMinH);
  const minRatioW = rawMinW * fitScale;
  const minRatioH = rawMinH * fitScale;

  let signX = cx >= ax ? 1 : -1;
  let signY = cy >= ay ? 1 : -1;
  if (signX > 0 && wDoc - ax < minRatioW) signX = -1;
  else if (signX < 0 && ax < minRatioW) signX = 1;
  if (signY > 0 && hDoc - ay < minRatioH) signY = -1;
  else if (signY < 0 && ay < minRatioH) signY = 1;

  const maxW = signX > 0 ? wDoc - ax : ax;
  const maxH = signY > 0 ? hDoc - ay : ay;
  const maxBoxW = Math.min(maxW, maxH * targetAspect);

  const rawW = Math.abs(cx - ax);
  const rawH = Math.abs(cy - ay);
  const desiredW = Math.max(rawW, rawH * targetAspect);
  const minW = Math.min(maxBoxW, Math.max(minRatioW, wDoc * 0.02, hDoc * 0.02 * targetAspect));
  const nextW = maxBoxW < minRatioW ? minRatioW : Math.min(maxBoxW, Math.max(minW, desiredW));
  const nextH = nextW / targetAspect;

  const xPx = Math.max(0, Math.min(wDoc - nextW, signX > 0 ? ax : ax - nextW));
  const yPx = Math.max(0, Math.min(hDoc - nextH, signY > 0 ? ay : ay - nextH));
  return normalizeRect({
    x: xPx / wDoc,
    y: yPx / hDoc,
    width: nextW / wDoc,
    height: nextH / hDoc,
  });
}

/**
 * Resizes a crop rectangle while preserving `targetAspect` (width / height in pixels).
 * `move` translates freely; corners pin the opposite corner; edges pin the opposite edge.
 */
export function applyAspectLockToRect(
  initial: NormalizedRect,
  handle: 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w',
  dx: number,
  dy: number,
  docW: number,
  docH: number,
  targetAspect: number
): NormalizedRect {
  const safe = normalizeRect(initial);
  if (handle === 'move') {
    return {
      x: clamp01(Math.min(1 - safe.width, safe.x + dx)),
      y: clamp01(Math.min(1 - safe.height, safe.y + dy)),
      width: safe.width,
      height: safe.height,
    };
  }

  const wDoc = Math.max(1, docW);
  const hDoc = Math.max(1, docH);
  const left = safe.x * wDoc;
  const top = safe.y * hDoc;
  const right = (safe.x + safe.width) * wDoc;
  const bottom = (safe.y + safe.height) * hDoc;
  const dxPx = dx * wDoc;
  const dyPx = dy * hDoc;
  const minW = Math.max(wDoc * 0.02, hDoc * 0.02 * targetAspect);

  if (handle === 'n' || handle === 's') {
    const midX = (left + right) / 2;
    const anchorY = handle === 'n' ? bottom : top;
    const movingY = handle === 'n' ? top + dyPx : bottom + dyPx;
    const maxHByY = handle === 'n' ? anchorY : hDoc - anchorY;
    const maxWByX = Math.min(midX, wDoc - midX) * 2;
    const maxW = Math.min(maxWByX, maxHByY * targetAspect);
    const rawH = Math.abs(anchorY - movingY);
    const nextW = Math.min(maxW, Math.max(Math.min(maxW, minW), rawH * targetAspect));
    const nextH = nextW / targetAspect;
    const nextTop = handle === 'n' ? anchorY - nextH : anchorY;
    return normalizeRect({
      x: (midX - nextW / 2) / wDoc,
      y: nextTop / hDoc,
      width: nextW / wDoc,
      height: nextH / hDoc,
    });
  }

  if (handle === 'e' || handle === 'w') {
    const midY = (top + bottom) / 2;
    const anchorX = handle === 'w' ? right : left;
    const movingX = handle === 'w' ? left + dxPx : right + dxPx;
    const maxWByX = handle === 'w' ? anchorX : wDoc - anchorX;
    const maxHByY = Math.min(midY, hDoc - midY) * 2;
    const maxW = Math.min(maxWByX, maxHByY * targetAspect);
    const rawW = Math.abs(anchorX - movingX);
    const nextW = Math.min(maxW, Math.max(Math.min(maxW, minW), rawW));
    const nextH = nextW / targetAspect;
    const nextLeft = handle === 'w' ? anchorX - nextW : anchorX;
    return normalizeRect({
      x: nextLeft / wDoc,
      y: (midY - nextH / 2) / hDoc,
      width: nextW / wDoc,
      height: nextH / hDoc,
    });
  }

  // Corner handles: pin the opposite corner and stop scaling at the nearest border.
  const pinLeft = handle.includes('e');
  const pinTop = handle.includes('s');
  const anchorX = pinLeft ? left : right;
  const anchorY = pinTop ? top : bottom;
  const movingX = pinLeft ? right + dxPx : left + dxPx;
  const movingY = pinTop ? bottom + dyPx : top + dyPx;
  const maxWByX = pinLeft ? wDoc - anchorX : anchorX;
  const maxHByY = pinTop ? hDoc - anchorY : anchorY;
  const maxW = Math.min(maxWByX, maxHByY * targetAspect);
  const rawW = pinLeft ? Math.max(0, movingX - anchorX) : Math.max(0, anchorX - movingX);
  const rawH = pinTop ? Math.max(0, movingY - anchorY) : Math.max(0, anchorY - movingY);
  const desiredW = Math.max(rawW, rawH * targetAspect);
  const nextW = Math.min(maxW, Math.max(Math.min(maxW, minW), desiredW));
  const nextH = nextW / targetAspect;
  const nextLeft = pinLeft ? anchorX : anchorX - nextW;
  const nextTop = pinTop ? anchorY : anchorY - nextH;
  return normalizeRect({
    x: nextLeft / wDoc,
    y: nextTop / hDoc,
    width: nextW / wDoc,
    height: nextH / hDoc,
  });
}
