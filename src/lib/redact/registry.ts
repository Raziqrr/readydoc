import type {
  Canvas2DLike,
  CanvasLike,
  NormalizedRect,
  RedactionBox,
  RedactionMode,
  RedactionRenderer,
  RedactionShape,
  RenderBounds,
} from '../types';
import { normalizeRect } from '../geometry';

type StyledRect = Partial<RedactionBox> & NormalizedRect;

function toPixelRect(box: NormalizedRect, bounds: RenderBounds) {
  const n = normalizeRect(box);
  return {
    x: Math.round(n.x * bounds.width),
    y: Math.round(n.y * bounds.height),
    w: Math.max(2, Math.round(n.width * bounds.width)),
    h: Math.max(2, Math.round(n.height * bounds.height)),
  };
}

function clampByte(n: number): number {
  return Math.min(255, Math.max(0, Math.round(n)));
}

export function rgbToHex([r, g, b]: [number, number, number]): string {
  const toHex = (v: number) => clampByte(v).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Parses #rrggbb hex or rgb/rgba(...) CSS strings, defaulting to dark slate on unknown input.
 */
export function parseRgbColor(value: string | undefined): [number, number, number] {
  const raw = (value ?? '').trim();
  const hex = raw.replace('#', '');
  if (/^[0-9a-f]{6}$/i.test(hex)) {
    return [
      Number.parseInt(hex.slice(0, 2), 16),
      Number.parseInt(hex.slice(2, 4), 16),
      Number.parseInt(hex.slice(4, 6), 16),
    ];
  }
  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(raw);
  if (rgbMatch) {
    return [
      clampByte(Number(rgbMatch[1])),
      clampByte(Number(rgbMatch[2])),
      clampByte(Number(rgbMatch[3])),
    ];
  }
  return [15, 23, 42];
}

function luminance([r, g, b]: [number, number, number]): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function traceShapePath(
  ctx: Canvas2DLike,
  r: { x: number; y: number; w: number; h: number },
  shape: RedactionShape
): void {
  ctx.beginPath();
  if (shape === 'oval' && typeof ctx.ellipse === 'function') {
    ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
    return;
  }
  if (shape === 'oval') {
    // Fallback polygon approximation when running on minimal canvas mocks without ellipse().
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const rx = r.w / 2;
    const ry = r.h / 2;
    const steps = 32;
    for (let i = 0; i <= steps; i += 1) {
      const theta = (i / steps) * Math.PI * 2;
      const px = cx + Math.cos(theta) * rx;
      const py = cy + Math.sin(theta) * ry;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath?.();
    return;
  }
  if (shape === 'rounded' && typeof ctx.roundRect === 'function') {
    const radius = Math.min(r.w, r.h) * 0.22;
    ctx.roundRect(r.x, r.y, r.w, r.h, radius);
    return;
  }
  ctx.moveTo(r.x, r.y);
  ctx.lineTo(r.x + r.w, r.y);
  ctx.lineTo(r.x + r.w, r.y + r.h);
  ctx.lineTo(r.x, r.y + r.h);
  ctx.closePath?.();
}

function isInsideShape(px: number, py: number, w: number, h: number, shape: RedactionShape): boolean {
  if (shape === 'rect') return true;
  if (shape === 'oval') {
    const rx = Math.max(0.5, w / 2);
    const ry = Math.max(0.5, h / 2);
    const dx = (px + 0.5 - rx) / rx;
    const dy = (py + 0.5 - ry) / ry;
    return dx * dx + dy * dy <= 1;
  }
  // rounded rectangle with 22% corner radius
  const rad = Math.min(w, h) * 0.22;
  const cx = px + 0.5;
  const cy = py + 0.5;
  if (cx >= rad && cx <= w - rad) return true;
  if (cy >= rad && cy <= h - rad) return true;
  const qx = cx < rad ? rad - cx : cx - (w - rad);
  const qy = cy < rad ? rad - cy : cy - (h - rad);
  return qx * qx + qy * qy <= rad * rad;
}

function drawShapeBorder(
  ctx: Canvas2DLike,
  r: { x: number; y: number; w: number; h: number },
  box: StyledRect,
  bounds: RenderBounds
): void {
  const rawBorder = box.borderWidth ?? 0;
  if (rawBorder <= 0) return;
  const shape = box.shape ?? 'rect';
  const refLongest = Math.max(bounds.width, bounds.height);
  const lineWidth = Math.max(1, Math.round((Math.min(12, rawBorder) / 1000) * refLongest));
  ctx.save();
  ctx.strokeStyle = box.borderColor || '#0f172a';
  ctx.lineWidth = lineWidth;
  traceShapePath(ctx, r, shape);
  ctx.stroke();
  ctx.restore();
}

function fillShape(
  ctx: Canvas2DLike,
  r: { x: number; y: number; w: number; h: number },
  shape: RedactionShape,
  fillStyle: string
): void {
  ctx.fillStyle = fillStyle;
  if (shape === 'rect') {
    ctx.fillRect(r.x, r.y, r.w, r.h);
    return;
  }
  traceShapePath(ctx, r, shape);
  if (typeof ctx.fill === 'function') {
    ctx.fill();
  } else {
    ctx.fillRect(r.x, r.y, r.w, r.h);
  }
}

function clipShapePath(
  ctx: Canvas2DLike,
  r: { x: number; y: number; w: number; h: number },
  shape: RedactionShape
): void {
  traceShapePath(ctx, r, shape);
  ctx.clip?.();
}

export function samplePerimeterBackground(
  ctx: Canvas2DLike,
  sourceCanvas: CanvasLike,
  r: { x: number; y: number; w: number; h: number },
  fallbackHex?: string
): { css: string; hex: string; rgb: [number, number, number] } {
  const fallbackResult = () => {
    const rgb = parseRgbColor(fallbackHex ?? '#ffffff');
    return { css: `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`, hex: rgbToHex(rgb), rgb };
  };

  if (typeof ctx.getImageData !== 'function') {
    return fallbackResult();
  }

  const pad = 3;
  const sx = Math.max(0, r.x - pad);
  const sy = Math.max(0, r.y - pad);
  const ex = Math.min(sourceCanvas.width, r.x + r.w + pad);
  const ey = Math.min(sourceCanvas.height, r.y + r.h + pad);
  const sw = ex - sx;
  const sh = ey - sy;
  if (sw <= 0 || sh <= 0) {
    return fallbackResult();
  }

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
    return fallbackResult();
  }

  // Average inliers near median luminance so bright paper OR dark cards dominate without bucket cliffs.
  samples.sort((a, b) => a.lum - b.lum);
  const medianLum = samples[Math.floor(samples.length / 2)].lum;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let count = 0;
  for (let i = 0; i < samples.length; i += 1) {
    if (Math.abs(samples[i].lum - medianLum) <= 24) {
      sumR += samples[i].r;
      sumG += samples[i].g;
      sumB += samples[i].b;
      count += 1;
    }
  }
  const avg: [number, number, number] =
    count > 0
      ? [clampByte(sumR / count), clampByte(sumG / count), clampByte(sumB / count)]
      : [
          samples[Math.floor(samples.length / 2)].r,
          samples[Math.floor(samples.length / 2)].g,
          samples[Math.floor(samples.length / 2)].b,
        ];
  return { css: `rgb(${avg[0]}, ${avg[1]}, ${avg[2]})`, hex: rgbToHex(avg), rgb: avg };
}

/**
 * Resolves a box's perimeter background from bounds/normalized coordinates (used pre-draw by compositor).
 */
export function sampleBoxPerimeterBackground(
  ctx: Canvas2DLike,
  sourceCanvas: CanvasLike,
  box: NormalizedRect,
  bounds: RenderBounds,
  fallbackHex = '#ffffff'
): { css: string; hex: string; rgb: [number, number, number] } {
  return samplePerimeterBackground(ctx, sourceCanvas, toPixelRect(box, bounds), fallbackHex);
}

function drawSolidBox(
  ctx: Canvas2DLike,
  box: StyledRect,
  bounds: RenderBounds,
  defaultColor: string
): void {
  const r = toPixelRect(box, bounds);
  const shape = box.shape ?? 'rect';
  ctx.save();
  fillShape(ctx, r, shape, box.color || defaultColor);
  ctx.restore();
  drawShapeBorder(ctx, r, box, bounds);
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

/**
 * O(W * H) 3-pass separable sliding-window box blur approximating smooth Gaussian diffusion.
 */
function applySmoothBoxBlur(
  data: Uint8ClampedArray,
  safeW: number,
  safeH: number,
  radius: number
): void {
  if (safeW <= 0 || safeH <= 0 || radius <= 0) return;
  const r = Math.max(1, Math.min(radius, Math.max(safeW, safeH)));
  const tmp = new Uint8ClampedArray(data.length);

  for (let pass = 0; pass < 3; pass += 1) {
    for (let y = 0; y < safeH; y += 1) {
      const rowBase = y * safeW;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      const initEnd = Math.min(safeW - 1, r);
      for (let kx = 0; kx <= initEnd; kx += 1) {
        const idx = (rowBase + kx) * 4;
        sumR += data[idx];
        sumG += data[idx + 1];
        sumB += data[idx + 2];
      }
      let count = initEnd + 1;

      for (let x = 0; x < safeW; x += 1) {
        if (x > 0) {
          const addX = x + r;
          if (addX < safeW) {
            const idx = (rowBase + addX) * 4;
            sumR += data[idx];
            sumG += data[idx + 1];
            sumB += data[idx + 2];
            count += 1;
          }
          const remX = x - r - 1;
          if (remX >= 0) {
            const idx = (rowBase + remX) * 4;
            sumR -= data[idx];
            sumG -= data[idx + 1];
            sumB -= data[idx + 2];
            count -= 1;
          }
        }
        const outIdx = (rowBase + x) * 4;
        tmp[outIdx] = Math.round(sumR / count);
        tmp[outIdx + 1] = Math.round(sumG / count);
        tmp[outIdx + 2] = Math.round(sumB / count);
        tmp[outIdx + 3] = 255;
      }
    }

    for (let x = 0; x < safeW; x += 1) {
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      const initEnd = Math.min(safeH - 1, r);
      for (let ky = 0; ky <= initEnd; ky += 1) {
        const idx = (ky * safeW + x) * 4;
        sumR += tmp[idx];
        sumG += tmp[idx + 1];
        sumB += tmp[idx + 2];
      }
      let count = initEnd + 1;

      for (let y = 0; y < safeH; y += 1) {
        if (y > 0) {
          const addY = y + r;
          if (addY < safeH) {
            const idx = (addY * safeW + x) * 4;
            sumR += tmp[idx];
            sumG += tmp[idx + 1];
            sumB += tmp[idx + 2];
            count += 1;
          }
          const remY = y - r - 1;
          if (remY >= 0) {
            const idx = (remY * safeW + x) * 4;
            sumR -= tmp[idx];
            sumG -= tmp[idx + 1];
            sumB -= tmp[idx + 2];
            count -= 1;
          }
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
    const avgR = clampByte(Math.round(sumR / count) + shift);
    const avgG = clampByte(Math.round(sumG / count) + shift);
    const avgB = clampByte(Math.round(sumB / count) + shift);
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
  draw(ctx: Canvas2DLike, sourceCanvas: CanvasLike, box: StyledRect, bounds: RenderBounds): void {
    const r = toPixelRect(box, bounds);
    const shape = box.shape ?? 'rect';
    const refLongest = Math.max(bounds.width, bounds.height);
    const blockSize =
      typeof box.blurBlockSize === 'number' && Number.isFinite(box.blurBlockSize)
        ? Math.max(4, Math.round((Math.min(48, Math.max(6, box.blurBlockSize)) / 1000) * refLongest))
        : Math.max(8, Math.round(Math.min(r.w, r.h) * 0.28));

    if (typeof ctx.getImageData !== 'function' || typeof ctx.putImageData !== 'function') {
      ctx.save();
      fillShape(ctx, r, shape, '#64748b');
      ctx.restore();
      drawShapeBorder(ctx, r, box, bounds);
      return;
    }

    const sx = Math.max(0, r.x);
    const sy = Math.max(0, r.y);
    if (sx >= sourceCanvas.width || sy >= sourceCanvas.height) return;
    const safeW = Math.min(r.w - (sx - r.x), sourceCanvas.width - sx);
    const safeH = Math.min(r.h - (sy - r.y), sourceCanvas.height - sy);
    if (safeW <= 0 || safeH <= 0) return;

    const img = ctx.getImageData(sx, sy, safeW, safeH);
    const original = shape === 'rect' ? null : new Uint8ClampedArray(img.data);
    const variant = box.blurVariant ?? 'mosaic';
    if (variant === 'smooth') {
      const radius = Math.min(26, Math.max(6, Math.round(blockSize * 0.6)));
      applySmoothBoxBlur(img.data, safeW, safeH, radius);
    } else if (variant === 'bars') {
      applyScanBarsBlur(img.data, safeW, safeH, blockSize);
    } else {
      applyMosaicBlock(img.data, safeW, safeH, blockSize);
    }
    if (original) {
      for (let py = 0; py < safeH; py += 1) {
        for (let px = 0; px < safeW; px += 1) {
          if (!isInsideShape(px + (sx - r.x), py + (sy - r.y), r.w, r.h, shape)) {
            const idx = (py * safeW + px) * 4;
            img.data[idx] = original[idx];
            img.data[idx + 1] = original[idx + 1];
            img.data[idx + 2] = original[idx + 2];
            img.data[idx + 3] = original[idx + 3];
          }
        }
      }
    }
    ctx.putImageData(img, sx, sy);
    drawShapeBorder(ctx, r, box, bounds);
  },
};

const autoBgRenderer: RedactionRenderer = {
  mode: 'auto-bg',
  draw(ctx: Canvas2DLike, sourceCanvas: CanvasLike, box: StyledRect, bounds: RenderBounds): void {
    const r = toPixelRect(box, bounds);
    const shape = box.shape ?? 'rect';
    // Transient box.color may be injected pre-draw by compositor to prevent adjacent box bleed.
    const bgCss = box.color
      ? box.color
      : samplePerimeterBackground(ctx, sourceCanvas, r, '#ffffff').css;
    ctx.save();
    fillShape(ctx, r, shape, bgCss);
    ctx.restore();
    drawShapeBorder(ctx, r, box, bounds);
  },
};

const patternRenderer: RedactionRenderer = {
  mode: 'pattern',
  draw(ctx: Canvas2DLike, _sourceCanvas: CanvasLike, box: StyledRect, bounds: RenderBounds): void {
    const r = toPixelRect(box, bounds);
    const shape = box.shape ?? 'rect';
    const baseHex = box.color || '#0f172a';
    const baseRgb = parseRgbColor(baseHex);
    const isDark = luminance(baseRgb) < 140;
    const stroke = isDark ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.24)';
    const altFill = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.14)';
    const variant = box.patternVariant ?? 'hatch';

    ctx.save();
    fillShape(ctx, r, shape, baseHex);
    clipShapePath(ctx, r, shape);

    if (variant === 'noise') {
      const cell = Math.max(3, Math.round(Math.min(bounds.width, bounds.height) * 0.005));
      ctx.fillStyle = altFill;
      let seed = (r.x * 73856093) ^ (r.y * 19349663) ^ 1337;
      for (let py = r.y; py < r.y + r.h; py += cell) {
        const tileH = Math.min(cell, r.y + r.h - py);
        for (let px = r.x; px < r.x + r.w; px += cell) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          if ((seed & 1) === 0) {
            const tileW = Math.min(cell, r.x + r.w - px);
            ctx.fillRect(px, py, tileW, tileH);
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
    drawShapeBorder(ctx, r, box, bounds);
  },
};

const maskStarsRenderer: RedactionRenderer = {
  mode: 'mask-stars',
  draw(ctx: Canvas2DLike, sourceCanvas: CanvasLike, box: StyledRect, bounds: RenderBounds): void {
    const r = toPixelRect(box, bounds);
    const shape = box.shape ?? 'rect';
    const bg = box.color
      ? { css: box.color, rgb: parseRgbColor(box.color) }
      : samplePerimeterBackground(ctx, sourceCanvas, r, '#ffffff');
    const isLightBg = luminance(bg.rgb) >= 128;
    const ch = box.maskChar ?? '*';

    ctx.save();
    fillShape(ctx, r, shape, bg.css);
    clipShapePath(ctx, r, shape);

    const fontPx = Math.max(7, Math.min(36, Math.round(r.h * 0.64)));
    ctx.fillStyle = isLightBg ? '#0f172a' : '#ffffff';
    ctx.font = `700 ${fontPx}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    const sampleWidth = Math.max(fontPx * 0.62, ctx.measureText(ch).width);
    const repeatCount = Math.max(1, Math.floor((r.w - 4) / sampleWidth));
    const maskString = ch.repeat(Math.min(48, repeatCount));
    ctx.fillText(maskString, r.x + r.w / 2, r.y + r.h / 2 + fontPx * 0.06, Math.max(6, r.w - 4));
    ctx.restore();
    drawShapeBorder(ctx, r, box, bounds);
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
