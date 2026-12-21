import { describe, expect, it } from 'vitest';
import { REDACTION_RENDERERS } from '../src/lib/redact/registry';
import type { Canvas2DLike, CanvasLike } from '../src/lib/types';

function createPixelCanvasMock(
  width: number,
  height: number,
  fillFn: (x: number, y: number) => [number, number, number, number]
) {
  const buffer = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a] = fillFn(x, y);
      const idx = (y * width + x) * 4;
      buffer[idx] = r;
      buffer[idx + 1] = g;
      buffer[idx + 2] = b;
      buffer[idx + 3] = a;
    }
  }

  let fillCalls = 0;
  let strokeCalls = 0;

  const ctx: Canvas2DLike = {
    globalAlpha: 1,
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'butt',
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'top',
    imageSmoothingEnabled: true,
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    fill() {
      fillCalls += 1;
    },
    stroke() {
      strokeCalls += 1;
    },
    fillRect() {
      fillCalls += 1;
    },
    strokeRect() {
      strokeCalls += 1;
    },
    clearRect() {},
    fillText() {},
    measureText: () => ({ width: 10 }),
    drawImage() {},
    getImageData(sx: number, sy: number, sw: number, sh: number) {
      const data = new Uint8ClampedArray(sw * sh * 4);
      for (let py = 0; py < sh; py += 1) {
        for (let px = 0; px < sw; px += 1) {
          const srcIdx = ((sy + py) * width + (sx + px)) * 4;
          const dstIdx = (py * sw + px) * 4;
          data[dstIdx] = buffer[srcIdx];
          data[dstIdx + 1] = buffer[srcIdx + 1];
          data[dstIdx + 2] = buffer[srcIdx + 2];
          data[dstIdx + 3] = buffer[srcIdx + 3];
        }
      }
      return { data, width: sw, height: sh, colorSpace: 'srgb' } as ImageData;
    },
    putImageData(img: ImageData, dx: number, dy: number) {
      for (let py = 0; py < img.height; py += 1) {
        for (let px = 0; px < img.width; px += 1) {
          const srcIdx = (py * img.width + px) * 4;
          const dstIdx = ((dy + py) * width + (dx + px)) * 4;
          buffer[dstIdx] = img.data[srcIdx];
          buffer[dstIdx + 1] = img.data[srcIdx + 1];
          buffer[dstIdx + 2] = img.data[srcIdx + 2];
          buffer[dstIdx + 3] = img.data[srcIdx + 3];
        }
      }
    },
  };

  const canvas: CanvasLike = {
    width,
    height,
    getContext: () => ctx,
  };

  return {
    canvas,
    ctx,
    getStats: () => ({ fillCalls, strokeCalls }),
    pixelAt: (x: number, y: number) => {
      const i = (y * width + x) * 4;
      return [buffer[i], buffer[i + 1], buffer[i + 2], buffer[i + 3]];
    },
  };
}

describe('Cover Box shapes, frame borders, and origin/main blur variants', () => {
  it('applies smooth pixelate blur inside oval mask without modifying outer corner pixels', () => {
    const mock = createPixelCanvasMock(100, 100, (x) =>
      x >= 45 && x <= 55 ? [255, 0, 0, 255] : [0, 0, 255, 255]
    );

    REDACTION_RENDERERS.pixelate.draw(
      mock.ctx,
      mock.canvas,
      {
        x: 0.1,
        y: 0.1,
        width: 0.8,
        height: 0.8,
        mode: 'pixelate',
        blurVariant: 'smooth',
        blurBlockSize: 28,
        shape: 'oval',
        borderWidth: 2,
      },
      { width: 100, height: 100 }
    );

    const center = mock.pixelAt(50, 50);
    expect(center[0]).toBeGreaterThan(20);
    expect(center[0]).toBeLessThan(220);
    expect(center[2]).toBeGreaterThan(40);

    // Top-left corner inside bounding box [10,10] is outside the oval mask -> untouched blue.
    expect(mock.pixelAt(12, 12)).toEqual([0, 0, 255, 255]);
    expect(mock.getStats().strokeCalls).toBe(1);
  });

  it('draws solid, pattern, auto-bg, and mask-stars boxes with rounded/oval shapes and borders', () => {
    const solidMock = createPixelCanvasMock(100, 100, () => [255, 255, 255, 255]);
    REDACTION_RENDERERS['solid-black'].draw(
      solidMock.ctx,
      solidMock.canvas,
      {
        x: 0.1,
        y: 0.1,
        width: 0.5,
        height: 0.5,
        mode: 'solid-black',
        color: '#1e3a8a',
        shape: 'rounded',
        borderWidth: 3,
      },
      { width: 100, height: 100 }
    );
    expect(solidMock.ctx.fillStyle).toBe('#1e3a8a');
    expect(solidMock.getStats().fillCalls).toBe(1);
    expect(solidMock.getStats().strokeCalls).toBe(1);

    const maskMock = createPixelCanvasMock(100, 100, () => [245, 245, 245, 255]);
    REDACTION_RENDERERS['mask-stars'].draw(
      maskMock.ctx,
      maskMock.canvas,
      {
        x: 0.1,
        y: 0.2,
        width: 0.8,
        height: 0.4,
        mode: 'mask-stars',
        maskChar: 'X',
        shape: 'oval',
        borderWidth: 2,
      },
      { width: 100, height: 100 }
    );
    expect(maskMock.getStats().fillCalls).toBe(1);
    expect(maskMock.getStats().strokeCalls).toBe(1);
  });
});
