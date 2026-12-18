import { describe, expect, it } from 'vitest';
import { renderPageToCanvas } from '../src/lib/compositor';
import { REDACTION_RENDERERS, parseRgbColor } from '../src/lib/redact/registry';
import type { Canvas2DLike, CanvasFactory, CanvasLike, DocumentPage, RedactionBox } from '../src/lib/types';

interface ClipRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function createPixelMockCanvas(
  width: number,
  height: number,
  fillPixel: (x: number, y: number) => [number, number, number]
) {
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

  let pathPoints: Array<{ x: number; y: number }> = [];
  const clipStack: Array<ClipRect | null> = [];
  let activeClip: ClipRect | null = null;
  const drawnTexts: Array<{ text: string; fillStyle: string }> = [];
  const clipViolations: string[] = [];

  const ctx: Canvas2DLike = {
    save() {
      clipStack.push(activeClip);
    },
    restore() {
      activeClip = clipStack.pop() ?? null;
    },
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {
      pathPoints = [];
    },
    moveTo(x: number, y: number) {
      pathPoints.push({ x, y });
    },
    lineTo(x: number, y: number) {
      pathPoints.push({ x, y });
    },
    clip() {
      if (pathPoints.length >= 2) {
        const xs = pathPoints.map((p) => p.x);
        const ys = pathPoints.map((p) => p.y);
        const minX = Math.min(...xs);
        const minY = Math.min(...ys);
        const maxX = Math.max(...xs);
        const maxY = Math.max(...ys);
        activeClip = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
      }
    },
    stroke() {},
    fillRect(x: number, y: number, w: number, h: number) {
      const style = String(ctx.fillStyle ?? '');
      const [rr, gg, bb] = parseRgbColor(style);
      const x0 = Math.max(activeClip ? activeClip.x : 0, Math.max(0, Math.round(x)));
      const y0 = Math.max(activeClip ? activeClip.y : 0, Math.max(0, Math.round(y)));
      const x1 = Math.min(
        activeClip ? activeClip.x + activeClip.w : width,
        Math.min(width, Math.round(x + w))
      );
      const y1 = Math.min(
        activeClip ? activeClip.y + activeClip.h : height,
        Math.min(height, Math.round(y + h))
      );
      if (
        activeClip &&
        (x < activeClip.x - 0.5 ||
          y < activeClip.y - 0.5 ||
          x + w > activeClip.x + activeClip.w + 0.5 ||
          y + h > activeClip.y + activeClip.h + 0.5)
      ) {
        clipViolations.push(`fillRect(${x},${y},${w},${h}) outside clip(${activeClip.x},${activeClip.y},${activeClip.w},${activeClip.h})`);
      }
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
      drawnTexts.push({ text, fillStyle: String(ctx.fillStyle ?? '') });
    },
    measureText(text: string) {
      return { width: text.length * 8 };
    },
    drawImage() {},
    getImageData(sx: number, sy: number, sw: number, sh: number) {
      const data = new Uint8ClampedArray(sw * sh * 4);
      for (let y = 0; y < sh; y += 1) {
        for (let x = 0; x < sw; x += 1) {
          const px = sx + x;
          const py = sy + y;
          const dstIdx = (y * sw + x) * 4;
          if (px < 0 || py < 0 || px >= width || py >= height) continue;
          const srcIdx = (py * width + px) * 4;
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
          const px = dx + x;
          const py = dy + y;
          if (px < 0 || py < 0 || px >= width || py >= height) continue;
          const srcIdx = (y * img.width + x) * 4;
          const dstIdx = (py * width + px) * 4;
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
  };

  const canvas: CanvasLike = {
    width,
    height,
    getContext: () => ctx,
  };

  return { canvas, ctx, buf, drawnTexts, clipViolations };
}

describe('Redaction renderers (Erase, Blur variants, Pattern, * Mask)', () => {
  it('samples bright perimeter paper tone in auto-bg mode to erase dark center ink', () => {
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

  it('keeps dark card background in auto-bg mode even when bright white text touches perimeter', () => {
    // Dark card (#0f172a = [15, 23, 42]) with sparse white text crossing the perimeter.
    const { canvas, ctx, buf } = createPixelMockCanvas(100, 100, (x, y) =>
      (x === 35 || x === 36) && y >= 17 && y <= 63 ? [255, 255, 255] : [15, 23, 42]
    );

    const box: RedactionBox = { id: 'dark1', x: 0.2, y: 0.2, width: 0.6, height: 0.4, mode: 'auto-bg' };
    REDACTION_RENDERERS['auto-bg'].draw(ctx, canvas, box, { width: 100, height: 100 });

    const centerIdx = (40 * 100 + 50) * 4;
    expect(buf[centerIdx]).toBeLessThan(35);
    expect(buf[centerIdx + 1]).toBeLessThan(40);
    expect(buf[centerIdx + 2]).toBeLessThan(65);
  });

  it('isolates adjacent boxes via pre-sampling in compositor so solid-black does not bleed into auto-bg', () => {
    const sourceMock = createPixelMockCanvas(100, 100, () => [246, 240, 224]);
    let targetMock: ReturnType<typeof createPixelMockCanvas> | null = null;
    const factory: CanvasFactory = {
      create(w: number, h: number) {
        const m = createPixelMockCanvas(w, h, () => [246, 240, 224]);
        // Override drawImage to copy sourceMock.buf into target buffer directly.
        m.ctx.drawImage = () => {
          m.buf.set(sourceMock.buf);
        };
        targetMock = m;
        return m.canvas;
      },
    };

    const page: DocumentPage = {
      id: 'p-iso',
      sourceName: 'iso.png',
      sourceType: 'image',
      sourceBlob: new Blob(['1']),
      width: 100,
      height: 100,
      thumbnailUrl: '',
      prep: { rotation: 0, crop: null },
      redactions: [
        // Solid black box immediately left of auto-bg box (also share same id to test index-keyed map)
        { id: 'dup', x: 0.1, y: 0.2, width: 0.2, height: 0.4, mode: 'solid-black', color: '#000000' },
        { id: 'dup', x: 0.31, y: 0.2, width: 0.3, height: 0.4, mode: 'auto-bg' },
      ],
      applyWatermark: false,
    };

    renderPageToCanvas(sourceMock.canvas, page, [], 100, factory);
    expect(targetMock).not.toBeNull();
    const eraseCenterIdx = (40 * 100 + 46) * 4;
    expect(targetMock!.buf[eraseCenterIdx]).toBeGreaterThan(235);
    expect(targetMock!.buf[eraseCenterIdx + 2]).toBeGreaterThan(210);
  });

  it('renders Mosaic, sliding-window Smooth, and Scanlines without leaving crisp ink or OOB artifacts', () => {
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

    // Boundary edge clamp check when box sits right at x === 1.0 (must not read OOB transparent black)
    const edgeMock = createPixelMockCanvas(80, 60, () => [255, 255, 255]);
    const edgeBox: RedactionBox = {
      id: 'edge',
      x: 1,
      y: 0.2,
      width: 0.01,
      height: 0.3,
      mode: 'pixelate',
      blurVariant: 'smooth',
    };
    REDACTION_RENDERERS.pixelate.draw(edgeMock.ctx, edgeMock.canvas, edgeBox, { width: 80, height: 60 });
    expect(edgeMock.buf[(20 * 80 + 79) * 4]).toBe(255);
  });

  it('renders mask-stars with contrasting text and clips short/narrow boxes safely', () => {
    const lightMock = createPixelMockCanvas(120, 80, () => [250, 250, 250]);
    const m1Box: RedactionBox = {
      id: 'm1',
      x: 0.1,
      y: 0.2,
      width: 0.7,
      height: 0.3,
      mode: 'mask-stars',
      maskChar: '*',
    };
    REDACTION_RENDERERS['mask-stars'].draw(lightMock.ctx, lightMock.canvas, m1Box, {
      width: 120,
      height: 80,
    });
    expect(lightMock.drawnTexts).toEqual([
      expect.objectContaining({ text: expect.stringMatching(/^\*{3,}$/), fillStyle: '#0f172a' }),
    ]);

    // Ensure pre-sampled rgb(...) or bright hex produces dark text, while dark color produces white text
    const preRgbMock = createPixelMockCanvas(100, 60, () => [10, 10, 10]);
    const m2Box: RedactionBox = {
      id: 'm2',
      x: 0.1,
      y: 0.2,
      width: 0.1,
      height: 0.1,
      mode: 'mask-stars',
      color: 'rgb(248, 244, 232)',
      maskChar: 'X',
    };
    REDACTION_RENDERERS['mask-stars'].draw(preRgbMock.ctx, preRgbMock.canvas, m2Box, {
      width: 100,
      height: 60,
    });
    expect(preRgbMock.drawnTexts[0]?.fillStyle).toBe('#0f172a');
    expect(preRgbMock.drawnTexts[0]?.text).toMatch(/^X+$/);
  });

  it('renders opaque hatch, grid, and clipped noise pattern boxes with zero clip spillover', () => {
    for (const patternVariant of ['hatch', 'grid', 'noise'] as const) {
      const { canvas, ctx, buf, clipViolations } = createPixelMockCanvas(100, 80, () => [255, 255, 255]);
      const box: RedactionBox = {
        id: 'b4',
        x: 0.1,
        y: 0.1,
        width: 0.63,
        height: 0.52,
        mode: 'pattern',
        color: '#0f172a',
        patternVariant,
      };
      REDACTION_RENDERERS.pattern.draw(ctx, canvas, box, { width: 100, height: 80 });
      expect(clipViolations).toEqual([]);
      const centerIdx = (30 * 100 + 30) * 4;
      expect(buf[centerIdx]).toBeLessThan(80);
    }
  });
});
