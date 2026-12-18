import { describe, expect, it } from 'vitest';
import {
  clamp01,
  getOrientedDimensions,
  normalizeRect,
  rectsIntersect,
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
});
