import { describe, expect, it } from 'vitest';
import {
  applyAspectLockToRect,
  clamp01,
  drawRectWithAspect,
  estimateCroppedBytes,
  fitCropRectToAspectRatio,
  getOrientedDimensions,
  intersectionArea,
  isNearFullCrop,
  normalizeRect,
  rectCoverageRatio,
  rectsIntersect,
  resolveCropAspectRatio,
  rotateStep,
  sanitizeFilename,
  transformRawRectToStage,
} from '../src/lib/geometry';

describe('Geometry & stage coordinate transforms', () => {
  it('clamps and normalizes negative-width or out-of-bounds rects', () => {
    expect(clamp01(-0.5)).toBe(0);
    expect(clamp01(1.4)).toBe(1);
    expect(clamp01(Number.NaN)).toBe(0);

    const rect = normalizeRect({ x: 0.7, y: 0.6, width: -0.3, height: -0.2 });
    expect(rect.x).toBeCloseTo(0.4, 5);
    expect(rect.y).toBeCloseTo(0.4, 5);
    expect(rect.width).toBeCloseTo(0.3, 5);
    expect(rect.height).toBeCloseTo(0.2, 5);
  });

  it('maps raw unrotated coordinates across 0/90/180/270 rotations', () => {
    const raw = { x: 0.1, y: 0.2, width: 0.3, height: 0.1 };

    expect(transformRawRectToStage(raw, { rotation: 0, crop: null })).toEqual(
      normalizeRect(raw)
    );

    const rot90 = transformRawRectToStage(raw, { rotation: 90, crop: null });
    expect(rot90?.x).toBeCloseTo(0.7, 5);
    expect(rot90?.y).toBeCloseTo(0.1, 5);
    expect(rot90?.width).toBeCloseTo(0.1, 5);
    expect(rot90?.height).toBeCloseTo(0.3, 5);

    const rot180 = transformRawRectToStage(raw, { rotation: 180, crop: null });
    expect(rot180?.x).toBeCloseTo(0.6, 5);
    expect(rot180?.y).toBeCloseTo(0.7, 5);
    expect(rot180?.width).toBeCloseTo(0.3, 5);
    expect(rot180?.height).toBeCloseTo(0.1, 5);

    const rot270 = transformRawRectToStage(raw, { rotation: 270, crop: null });
    expect(rot270?.x).toBeCloseTo(0.2, 5);
    expect(rot270?.y).toBeCloseTo(0.6, 5);
    expect(rot270?.width).toBeCloseTo(0.1, 5);
    expect(rot270?.height).toBeCloseTo(0.3, 5);
  });

  it('re-projects and clips coordinates against an active crop viewport', () => {
    const raw = { x: 0.2, y: 0.2, width: 0.4, height: 0.2 };
    const mapped = transformRawRectToStage(raw, {
      rotation: 0,
      crop: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
    });
    expect(mapped?.x).toBeCloseTo(0.2, 5);
    expect(mapped?.y).toBeCloseTo(0.2, 5);
    expect(mapped?.width).toBeCloseTo(0.8, 5);
    expect(mapped?.height).toBeCloseTo(0.4, 5);

    const outside = transformRawRectToStage(
      { x: 0.05, y: 0.05, width: 0.1, height: 0.1 },
      { rotation: 0, crop: { x: 0.5, y: 0.5, width: 0.4, height: 0.4 } }
    );
    expect(outside).toBeNull();
  });

  it('computes oriented dimensions and sanitized filenames safely', () => {
    expect(rotateStep(90, -90)).toBe(0);
    expect(getOrientedDimensions(1200, 800, { rotation: 270, crop: null })).toEqual({
      width: 800,
      height: 1200,
    });
    expect(sanitizeFilename('../secret/id card.png')).toBe('secret-id-card');
  });

  it('detects marquee rectangle intersections accurately', () => {
    const marquee = { x: 0.2, y: 0.2, width: 0.3, height: 0.25 };
    expect(rectsIntersect(marquee, { x: 0.4, y: 0.3, width: 0.2, height: 0.2 })).toBe(true);
    expect(rectsIntersect(marquee, { x: 0.55, y: 0.3, width: 0.2, height: 0.2 })).toBe(false);
    expect(rectsIntersect(marquee, { x: 0.1, y: 0.5, width: 0.3, height: 0.1 })).toBe(false);
  });

  it('estimates cropped single-page bytes safely and clamps invalid inputs', () => {
    expect(estimateCroppedBytes(null, { x: 0, y: 0, width: 1, height: 1 })).toBeNull();
    expect(estimateCroppedBytes(0, { x: 0, y: 0, width: 0.5, height: 0.5 })).toBeNull();
    expect(estimateCroppedBytes(Number.NaN, { x: 0, y: 0, width: 0.5, height: 0.5 })).toBeNull();
    expect(estimateCroppedBytes(400_000, { x: 0, y: 0, width: 1, height: 1 })).toBe(400_000);
    expect(estimateCroppedBytes(400_000, { x: 0.25, y: 0.25, width: 0.5, height: 0.5 })).toBe(
      100_000
    );
    expect(estimateCroppedBytes(10_000, { x: 0, y: 0, width: 0.05, height: 0.05 })).toBe(1024);
  });

  it('fits, draws, and resizes crop ratios in pixel space without distortion', () => {
    // Orientation auto-matching
    expect(resolveCropAspectRatio('free', 1280, 800)).toBeNull();
    expect(resolveCropAspectRatio('1-1', 1280, 800)).toBe(1);
    expect(resolveCropAspectRatio('a4', 1280, 800)).toBeCloseTo(297 / 210, 4);
    expect(resolveCropAspectRatio('a4', 800, 1280)).toBeCloseTo(210 / 297, 4);

    // 1:1 on non-square 1280x800 must produce exact 800x800 px centered
    const sq = fitCropRectToAspectRatio({ x: 0, y: 0, width: 1, height: 1 }, 1280, 800, 1);
    expect(Math.round(sq.width * 1280)).toBe(800);
    expect(Math.round(sq.height * 800)).toBe(800);
    expect(sq.x).toBeCloseTo((1280 - 800) / 2 / 1280, 4);

    // drawRectWithAspect works across up-left quadrant and keeps ratio
    const drawn = drawRectWithAspect(0.8, 0.8, 0.1, 0.2, 1280, 800, 1);
    expect(Math.round(drawn.width * 1280)).toBeCloseTo(Math.round(drawn.height * 800), -1);
    expect(drawn.x + drawn.width).toBeCloseTo(0.8, 3);
    expect(drawn.y + drawn.height).toBeCloseTo(0.8, 3);

    // applyAspectLockToRect stops cleanly at border without squishing
    const resized = applyAspectLockToRect(sq, 'se', 0.9, 0.9, 1280, 800, 1);
    expect(Math.round(resized.width * 1280)).toBeCloseTo(Math.round(resized.height * 800), -1);
    expect(resized.x + resized.width).toBeLessThanOrEqual(1.0001);
    expect(resized.y + resized.height).toBeLessThanOrEqual(1.0001);

    // move translates freely without changing size
    const moved = applyAspectLockToRect(
      { x: 0.1, y: 0.1, width: 0.25, height: 0.4 },
      'move',
      0.1,
      0.05,
      1280,
      800,
      1
    );
    expect(moved.x).toBeCloseTo(0.2, 5);
    expect(moved.y).toBeCloseTo(0.15, 5);
    expect(moved.width).toBeCloseTo(0.25, 5);
    expect(moved.height).toBeCloseTo(0.4, 5);
  });

  it('detects near-full crops consistently with shared thresholds', () => {
    expect(isNearFullCrop({ x: 0, y: 0, width: 1, height: 1 })).toBe(true);
    expect(isNearFullCrop({ x: 0.004, y: 0.004, width: 0.992, height: 0.992 })).toBe(true);
    expect(isNearFullCrop({ x: 0.01, y: 0, width: 0.99, height: 1 })).toBe(false);
    expect(isNearFullCrop({ x: 0.08, y: 0.08, width: 0.84, height: 0.84 })).toBe(false);
  });

  it('handles portrait presets, edge handles, and border-anchored ratio draws', () => {
    // Portrait orientation auto-matching (800x1280)
    expect(resolveCropAspectRatio('id-card', 800, 1280)).toBeCloseTo(53.98 / 85.6, 4);
    expect(resolveCropAspectRatio('a4', 800, 1280)).toBeCloseTo(210 / 297, 4);
    expect(resolveCropAspectRatio('4-3', 800, 1280)).toBeCloseTo(3 / 4, 4);

    // Edge-handle resizing preserves 1:1 ratio and stays inside [0..1]
    const centerSq = fitCropRectToAspectRatio(
      { x: 0.1, y: 0.1, width: 0.8, height: 0.8 },
      1280,
      800,
      1
    );
    for (const [handle, dx, dy] of [
      ['n', 0, -0.3],
      ['s', 0, 0.3],
      ['e', 0.3, 0],
      ['w', -0.3, 0],
    ] as const) {
      const next = applyAspectLockToRect(centerSq, handle, dx, dy, 1280, 800, 1);
      expect((next.width * 1280) / (next.height * 800)).toBeCloseTo(1, 2);
      expect(next.x).toBeGreaterThanOrEqual(0);
      expect(next.y).toBeGreaterThanOrEqual(0);
      expect(next.x + next.width).toBeLessThanOrEqual(1.0001);
      expect(next.y + next.height).toBeLessThanOrEqual(1.0001);
    }

    // Border-anchored draws pointing outward flip inward and keep exact ratio
    for (const [sx, sy, cx, cy] of [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [1279 / 1280, 799 / 800, 1, 1],
    ] as const) {
      const drawn = drawRectWithAspect(sx, sy, cx, cy, 1280, 800, 1);
      expect((drawn.width * 1280) / (drawn.height * 800)).toBeCloseTo(1, 2);
      expect(drawn.x).toBeGreaterThanOrEqual(0);
      expect(drawn.y).toBeGreaterThanOrEqual(0);
      expect(drawn.x + drawn.width).toBeLessThanOrEqual(1.0001);
      expect(drawn.y + drawn.height).toBeLessThanOrEqual(1.0001);
    }
  });
});

describe('Redaction coverage geometry', () => {
  const target = { x: 0.2, y: 0.2, width: 0.4, height: 0.1 };

  it('measures intersection area and treats touching edges as no overlap', () => {
    expect(intersectionArea(target, { x: 0.4, y: 0.2, width: 0.4, height: 0.1 })).toBeCloseTo(0.02, 6);
    const half = { x: 0, y: 0, width: 0.5, height: 0.5 };
    expect(intersectionArea(half, { x: 0.5, y: 0, width: 0.5, height: 0.5 })).toBe(0);
  });

  it('reports no, partial and full coverage by a single box', () => {
    expect(rectCoverageRatio(target, [])).toBe(0);
    expect(rectCoverageRatio(target, [{ x: 0.8, y: 0.8, width: 0.1, height: 0.1 }])).toBe(0);
    expect(rectCoverageRatio(target, [{ x: 0.2, y: 0.2, width: 0.2, height: 0.1 }])).toBeCloseTo(0.5, 6);
    expect(rectCoverageRatio(target, [{ x: 0.1, y: 0.1, width: 0.7, height: 0.4 }])).toBe(1);
  });

  it('counts overlapping boxes once and adds up adjacent boxes', () => {
    const left = { x: 0.2, y: 0.2, width: 0.25, height: 0.1 };
    const right = { x: 0.4, y: 0.2, width: 0.2, height: 0.1 };
    expect(rectCoverageRatio(target, [left, right])).toBeCloseTo(1, 6);
    expect(rectCoverageRatio(target, [left, left, left])).toBeCloseTo(0.625, 6);

    const top = { x: 0.2, y: 0.2, width: 0.4, height: 0.05 };
    const bottomOverlap = { x: 0.2, y: 0.225, width: 0.4, height: 0.075 };
    expect(rectCoverageRatio(target, [top, bottomOverlap])).toBeCloseTo(1, 6);
  });

  it('ignores degenerate targets', () => {
    expect(rectCoverageRatio({ x: 0, y: 0, width: 0, height: 0.1 }, [target])).toBe(0);
  });
});
