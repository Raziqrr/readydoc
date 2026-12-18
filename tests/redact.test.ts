import { describe, expect, it } from 'vitest';
import { REDACTION_RENDERERS } from '../src/lib/redact/registry';
import type { Canvas2DLike, CanvasLike, RedactionBox } from '../src/lib/types';

function createPixelMockCanvas(width: number, height: number, fillPixel: (x: number, y: number) => [number, number, number]) {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = fillPixel(x, y);
      const idx = (y * width + x) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = 255;
    }
  }

  let lastFillStyle = '';
  const drawnTexts: string[] = [];

  const ctx: Canvas2DLike = {
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    fillRect(x: number, y: number, w: number, h: number) {
      lastFillStyle = String((ctx as { fillStyle?: string }).fillStyle ?? '');
      const match = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(lastFillStyle);
      const [rr, gg, bb] = match ? [Number(match[1]), Number(match[2]), Number(match[3])] : [15, 23, 42];
      const x0 = Math.max(0, Math.round(x));
      const y0 = Math.max(0, Math.round(y));
      const x1 = Math.min(width, Math.round(x + w));
      const y1 = Math.min(height, Math.round(y + h));
      for (let py = y0; py < y1; py += 1) {
        for (let px = x0; px < x1; px += 1) {
          const idx = (py * width + px) * 4;
          buf[idx] = rr;
          buf[idx + 1] = gg;
          buf[idx + 2] = bb;
          buf[idx + 3] = 255;
        }
      }
    },
    strokeRect() {},
    clearRect() {},
    fillText(text: string) {
      drawnTexts.push(text);
    },
    measureText(text: string) {
      return { width: text.length * 8 };
    },
    drawImage() {},
    getImageData(sx: number, sy: number, sw: number, sh: number) {
      const data = new Uint8ClampedArray(sw * sh * 4);
      for (let y = 0; y < sh; y += 1) {
        for (let x = 0; x < sw; x += 1) {
          const srcIdx = ((sy + y) * width + (sx + x)) * 4;
          const dstIdx = (y * sw + x) * 4;
          data[dstIdx] = buf[srcIdx];
          data[dstIdx + 1] = buf[srcIdx + 1];
          data[dstIdx + 2] = buf[srcIdx + 2];
          data[dstIdx + 3] = buf[srcIdx + 3];
        }
      }
      return { data, width: sw, height: sh, colorSpace: 'srgb' } as ImageData;
    },
    putImageData(img: ImageData, dx: number, dy: number) {
      for (let y = 0; y < img.height; y += 1) {
        for (let x = 0; x < img.width; x += 1) {
          const srcIdx = (y * img.width + x) * 4;
          const dstIdx = ((dy + y) * width + (dx + x)) * 4;
          buf[dstIdx] = img.data[srcIdx];
          buf[dstIdx + 1] = img.data[srcIdx + 1];
          buf[dstIdx + 2] = img.data[srcIdx + 2];
          buf[dstIdx + 3] = img.data[srcIdx + 3];
        }
      }
    },
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    font: '',
    globalAlpha: 1,
    textBaseline: 'alphabetic',
    textAlign: 'left',
    imageSmoothingEnabled: true,
    clip() {},
  };

  const canvas: CanvasLike = {
    width,
    height,
    getContext: () => ctx,
  };

  return { canvas, ctx, buf, drawnTexts, getLastFillStyle: () => lastFillStyle };
}

describe('Redaction renderers (Erase, Blur variants, Pattern, * Mask)', () => {
  it('samples bright perimeter paper tone in auto-bg mode to erase dark center ink', () => {
    // Warm paper background (248, 244, 232) with dark ink block inside center region (x: 20..80, y: 20..60)
    const { canvas, ctx, buf } = createPixelMockCanvas(100, 100, (x, y) =>
      x >= 25 && x < 75 && y >= 25 && y < 55 ? [10, 10, 10] : [248, 244, 232]
    );

    const box: RedactionBox = { id: 'b1', x: 0.2, y: 0.2, width: 0.6, height: 0.4, mode: 'auto-bg' };
    REDACTION_RENDERERS['auto-bg'].draw(ctx, canvas, box, { width: 100, height: 100 });

    const centerIdx = (40 * 100 + 50) * 4;
    expect(buf[centerIdx]).toBeGreaterThan(240);
    expect(buf[centerIdx + 1]).toBeGreaterThan(235);
    expect(buf[centerIdx + 2]).toBeGreaterThan(220);
  });

  it('renders Smooth and Scanlines blur variants without leaving crisp center ink', () => {
    for (const blurVariant of ['mosaic', 'smooth', 'bars'] as const) {
      const { canvas, ctx, buf } = createPixelMockCanvas(100, 80, (x, y) =>
        x >= 49 && x <= 50 && y >= 38 && y <= 41 ? [0, 0, 0] : [255, 255, 255]
      );
      const box: RedactionBox = {
        id: 'b2',
        x: 0.2,
        y: 0.2,
        width: 0.6,
        height: 0.5,
        mode: 'pixelate',
        blurVariant,
        blurBlockSize: 20,
      };
      REDACTION_RENDERERS.pixelate.draw(ctx, canvas, box, { width: 100, height: 80 });
      const centerIdx = (40 * 100 + 50) * 4;
      expect(buf[centerIdx]).toBeGreaterThan(20);
    }
  });

  it('renders mask-stars over sampled background and stamps flattened mask characters', () => {
    const { canvas, ctx, drawnTexts } = createPixelMockCanvas(120, 80, () => [250, 250, 250]);
    const box: RedactionBox = {
      id: 'b3',
      x: 0.1,
      y: 0.2,
      width: 0.7,
      height: 0.3,
      mode: 'mask-stars',
      maskChar: '*',
    };
    REDACTION_RENDERERS['mask-stars'].draw(ctx, canvas, box, { width: 120, height: 80 });
    expect(drawnTexts.length).toBe(1);
    expect(drawnTexts[0]).toMatch(/^\*{3,}$/);
  });

  it('renders opaque hatch, grid, and noise pattern boxes safely', () => {
    for (const patternVariant of ['hatch', 'grid', 'noise'] as const) {
      const { canvas, ctx, buf } = createPixelMockCanvas(100, 80, () => [255, 255, 255]);
      const box: RedactionBox = {
        id: 'b4',
        x: 0.1,
        y: 0.1,
        width: 0.6,
        height: 0.5,
        mode: 'pattern',
        color: '#0f172a',
        patternVariant,
      };
      REDACTION_RENDERERS.pattern.draw(ctx, canvas, box, { width: 100, height: 80 });
      const centerIdx = (30 * 100 + 30) * 4;
      expect(buf[centerIdx]).toBeLessThan(80);
    }
  });
});
