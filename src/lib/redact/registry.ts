import type {
  Canvas2DLike,
  CanvasLike,
  NormalizedRect,
  RedactionBox,
  RedactionMode,
  RedactionRenderer,
  RenderBounds,
} from '../types';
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

function parseHexRgb(hex: string | undefined): [number, number, number] {
  const clean = (hex ?? '').trim().replace('#', '');
  if (clean.length === 6) {
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return [r, g, b];
    }
  }
  return [15, 23, 42];
}

function luminance([r, g, b]: [number, number, number]): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function samplePerimeterBackground(
  ctx: Canvas2DLike,
  sourceCanvas: CanvasLike,
  r: { x: number; y: number; w: number; h: number },
  fallbackHex?: string
): { css: string; rgb: [number, number, number] } {
  if (typeof ctx.getImageData !== 'function') {
    const rgb = parseHexRgb(fallbackHex ?? '#ffffff');
    return { css: `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`, rgb };
  }

  const pad = 3;
  const sx = Math.max(0, r.x - pad);
  const sy = Math.max(0, r.y - pad);
  const ex = Math.min(sourceCanvas.width, r.x + r.w + pad);
  const ey = Math.min(sourceCanvas.height, r.y + r.h + pad);
  const sw = Math.max(1, ex - sx);
  const sh = Math.max(1, ey - sy);

  const img = ctx.getImageData(sx, sy, sw, sh);
  const data = img.data;
  const samples: Array<{ lum: number; r: number; g: number; b: number }> = [];

  for (let py = 0; py < sh; py += 1) {
    const absY = sy + py;
    for (let px = 0; px < sw; px += 1) {
      const absX = sx + px;
      const insideBox = absX >= r.x && absX < r.x + r.w && absY >= r.y && absY < r.y + r.h;
      if (insideBox) continue;
      const idx = (py * sw + px) * 4;
      if (data[idx + 3] < 20) continue;
      const cr = data[idx];
      const cg = data[idx + 1];
      const cb = data[idx + 2];
      samples.push({ lum: luminance([cr, cg, cb]), r: cr, g: cg, b: cb });
    }
  }

  if (samples.length === 0) {
    const rgb = parseHexRgb(fallbackHex ?? '#ffffff');
    return { css: `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`, rgb };
  }

  // Prefer the brighter half (paper surface rather than ink letters crossing the edge).
  samples.sort((a, b) => a.lum - b.lum);
  const start = Math.floor(samples.length * 0.5);
  const end = Math.max(start + 1, Math.floor(samples.length * 0.9));
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  const count = end - start;
  for (let i = start; i < end; i += 1) {
    sumR += samples[i].r;
    sumG += samples[i].g;
    sumB += samples[i].b;
  }
  const avg: [number, number, number] = [
    Math.round(sumR / count),
    Math.round(sumG / count),
    Math.round(sumB / count),
  ];
  return { css: `rgb(${avg[0]}, ${avg[1]}, ${avg[2]})`, rgb: avg };
}

function drawSolidBox(
  ctx: Canvas2DLike,
  box: NormalizedRect & { color?: string },
  bounds: RenderBounds,
  defaultColor: string
): void {
  const r = toPixelRect(box, bounds);
  ctx.save();
  ctx.fillStyle = box.color || defaultColor;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.restore();
}

const solidBlackRenderer: RedactionRenderer = {
  mode: 'solid-black',
  draw(ctx, _source, box, bounds): void {
    drawSolidBox(ctx, box, bounds, '#000000');
  },
};

const solidWhiteRenderer: RedactionRenderer = {
  mode: 'solid-white',
  draw(ctx, _source, box, bounds): void {
    drawSolidBox(ctx, box, bounds, '#ffffff');
  },
};

function applyMosaicBlock(
  data: Uint8ClampedArray,
  safeW: number,
  safeH: number,
  blockSize: number
): void {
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
}

function applySmoothBoxBlur(
  data: Uint8ClampedArray,
  safeW: number,
  safeH: number,
  radius: number
): void {
  const tmp = new Uint8ClampedArray(data.length);
  for (let pass = 0; pass < 2; pass += 1) {
    for (let y = 0; y < safeH; y += 1) {
      for (let x = 0; x < safeW; x += 1) {
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let count = 0;
        const x0 = Math.max(0, x - radius);
        const x1 = Math.min(safeW - 1, x + radius);
        for (let kx = x0; kx <= x1; kx += 1) {
          const idx = (y * safeW + kx) * 4;
          sumR += data[idx];
          sumG += data[idx + 1];
          sumB += data[idx + 2];
          count += 1;
        }
        const outIdx = (y * safeW + x) * 4;
        tmp[outIdx] = Math.round(sumR / count);
        tmp[outIdx + 1] = Math.round(sumG / count);
        tmp[outIdx + 2] = Math.round(sumB / count);
        tmp[outIdx + 3] = 255;
      }
    }
    for (let y = 0; y < safeH; y += 1) {
      for (let x = 0; x < safeW; x += 1) {
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let count = 0;
        const y0 = Math.max(0, y - radius);
        const y1 = Math.min(safeH - 1, y + radius);
        for (let ky = y0; ky <= y1; ky += 1) {
          const idx = (ky * safeW + x) * 4;
          sumR += tmp[idx];
          sumG += tmp[idx + 1];
          sumB += tmp[idx + 2];
          count += 1;
        }
        const outIdx = (y * safeW + x) * 4;
        data[outIdx] = Math.round(sumR / count);
        data[outIdx + 1] = Math.round(sumG / count);
        data[outIdx + 2] = Math.round(sumB / count);
        data[outIdx + 3] = 255;
      }
    }
  }
}

function applyScanBarsBlur(
  data: Uint8ClampedArray,
  safeW: number,
  safeH: number,
  bandHeight: number
): void {
  const step = Math.max(3, Math.round(bandHeight * 0.55));
  for (let by = 0; by < safeH; by += step) {
    const maxY = Math.min(safeH, by + step);
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let count = 0;
    for (let py = by; py < maxY; py += 1) {
      for (let px = 0; px < safeW; px += 1) {
        const idx = (py * safeW + px) * 4;
        sumR += data[idx];
        sumG += data[idx + 1];
        sumB += data[idx + 2];
        count += 1;
      }
    }
    const bandIndex = Math.floor(by / step);
    const shift = bandIndex % 2 === 0 ? 8 : -8;
    const avgR = Math.min(255, Math.max(0, Math.round(sumR / count) + shift));
    const avgG = Math.min(255, Math.max(0, Math.round(sumG / count) + shift));
    const avgB = Math.min(255, Math.max(0, Math.round(sumB / count) + shift));
    for (let py = by; py < maxY; py += 1) {
      for (let px = 0; px < safeW; px += 1) {
        const idx = (py * safeW + px) * 4;
        data[idx] = avgR;
        data[idx + 1] = avgG;
        data[idx + 2] = avgB;
        data[idx + 3] = 255;
      }
    }
  }
}

const pixelateRenderer: RedactionRenderer = {
  mode: 'pixelate',
  draw(ctx: Canvas2DLike, sourceCanvas: CanvasLike, box: RedactionBox, bounds: RenderBounds): void {
    const r = toPixelRect(box, bounds);
    const refLongest = Math.max(bounds.width, bounds.height);
    const blockSize =
      typeof box.blurBlockSize === 'number' && Number.isFinite(box.blurBlockSize)
        ? Math.max(4, Math.round((Math.min(48, Math.max(6, box.blurBlockSize)) / 1000) * refLongest))
        : Math.max(8, Math.round(Math.min(r.w, r.h) * 0.28));

    if (typeof ctx.getImageData !== 'function' || typeof ctx.putImageData !== 'function') {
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
    const variant = box.blurVariant ?? 'mosaic';
    if (variant === 'smooth') {
      const radius = Math.min(24, Math.max(3, Math.round(blockSize * 0.55)));
      applySmoothBoxBlur(img.data, safeW, safeH, radius);
    } else if (variant === 'bars') {
      applyScanBarsBlur(img.data, safeW, safeH, blockSize);
    } else {
      applyMosaicBlock(img.data, safeW, safeH, blockSize);
    }
    ctx.putImageData(img, r.x, r.y);
  },
};

const autoBgRenderer: RedactionRenderer = {
  mode: 'auto-bg',
  draw(ctx: Canvas2DLike, sourceCanvas: CanvasLike, box: RedactionBox, bounds: RenderBounds): void {
    const r = toPixelRect(box, bounds);
    const bg = samplePerimeterBackground(ctx, sourceCanvas, r, box.color ?? '#ffffff');
    ctx.save();
    ctx.fillStyle = bg.css;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.restore();
  },
};

const patternRenderer: RedactionRenderer = {
  mode: 'pattern',
  draw(ctx: Canvas2DLike, _sourceCanvas: CanvasLike, box: RedactionBox, bounds: RenderBounds): void {
    const r = toPixelRect(box, bounds);
    const baseHex = box.color || '#0f172a';
    const baseRgb = parseHexRgb(baseHex);
    const isDark = luminance(baseRgb) < 140;
    const stroke = isDark ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.24)';
    const altFill = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.14)';
    const variant = box.patternVariant ?? 'hatch';

    ctx.save();
    ctx.fillStyle = baseHex;
    ctx.fillRect(r.x, r.y, r.w, r.h);

    ctx.beginPath();
    ctx.moveTo(r.x, r.y);
    ctx.lineTo(r.x + r.w, r.y);
    ctx.lineTo(r.x + r.w, r.y + r.h);
    ctx.lineTo(r.x, r.y + r.h);
    ctx.clip?.();

    if (variant === 'noise') {
      const cell = Math.max(3, Math.round(Math.min(bounds.width, bounds.height) * 0.005));
      ctx.fillStyle = altFill;
      let seed = (r.x * 73856093) ^ (r.y * 19349663) ^ 1337;
      for (let py = r.y; py < r.y + r.h; py += cell) {
        for (let px = r.x; px < r.x + r.w; px += cell) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          if ((seed & 1) === 0) {
            ctx.fillRect(px, py, cell, cell);
          }
        }
      }
    } else {
      const spacing = Math.max(6, Math.round(Math.min(bounds.width, bounds.height) * 0.01));
      ctx.strokeStyle = stroke;
      ctx.lineWidth = Math.max(1, Math.round(spacing * 0.2));
      ctx.beginPath();
      for (let offset = -r.h; offset < r.w + r.h; offset += spacing) {
        ctx.moveTo(r.x + offset, r.y);
        ctx.lineTo(r.x + offset - r.h, r.y + r.h);
      }
      if (variant === 'grid') {
        for (let offset = -r.h; offset < r.w + r.h; offset += spacing) {
          ctx.moveTo(r.x + offset, r.y);
          ctx.lineTo(r.x + offset + r.h, r.y + r.h);
        }
      }
      ctx.stroke();
    }
    ctx.restore();
  },
};

const maskStarsRenderer: RedactionRenderer = {
  mode: 'mask-stars',
  draw(ctx: Canvas2DLike, sourceCanvas: CanvasLike, box: RedactionBox, bounds: RenderBounds): void {
    const r = toPixelRect(box, bounds);
    // Erase underlying digits cleanly using box color or sampled perimeter background.
    const bg = box.color
      ? { css: box.color, rgb: parseHexRgb(box.color) }
      : samplePerimeterBackground(ctx, sourceCanvas, r, '#ffffff');
    const isLightBg = luminance(bg.rgb) >= 128;
    const ch = box.maskChar ?? '*';

    ctx.save();
    ctx.fillStyle = bg.css;
    ctx.fillRect(r.x, r.y, r.w, r.h);

    const fontPx = Math.max(9, Math.min(36, Math.round(r.h * 0.62)));
    ctx.fillStyle = isLightBg ? '#0f172a' : '#ffffff';
    ctx.font = `700 ${fontPx}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    const sampleWidth = Math.max(fontPx * 0.62, ctx.measureText(ch).width);
    const repeatCount = Math.max(3, Math.floor((r.w - 4) / sampleWidth));
    const maskString = ch.repeat(Math.min(48, repeatCount));
    ctx.fillText(maskString, r.x + r.w / 2, r.y + r.h / 2 + fontPx * 0.06, Math.max(8, r.w - 4));
    ctx.restore();
  },
};

export const REDACTION_RENDERERS: Record<RedactionMode, RedactionRenderer> = {
  'solid-black': solidBlackRenderer,
  'solid-white': solidWhiteRenderer,
  pixelate: pixelateRenderer,
  'auto-bg': autoBgRenderer,
  pattern: patternRenderer,
  'mask-stars': maskStarsRenderer,
};
