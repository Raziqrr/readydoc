import type { Canvas2DLike, RenderBounds, WatermarkLayer, WatermarkLayerRenderer } from '../types';
import { buildLayerLines, clampNorm, clampOpacity, getReferenceScale, toRadians } from './textFormat';

export const stampRenderer: WatermarkLayerRenderer = {
  style: 'stamp',
  draw(ctx: Canvas2DLike, bounds: RenderBounds, layer: WatermarkLayer): void {
    const scale = getReferenceScale(bounds);
    const lines = buildLayerLines(layer);
    if (lines.length === 0) return;
    const fontPx = Math.max(9, Math.round(layer.fontSize * 0.85 * scale));
    const padX = fontPx * 0.85;
    const padY = fontPx * 0.6;
    const lineStep = fontPx * 1.28;

    ctx.save();
    ctx.globalAlpha = clampOpacity(layer.opacity);
    ctx.strokeStyle = layer.color;
    ctx.fillStyle = layer.color;
    ctx.lineWidth = Math.max(1.5, layer.lineWidth * scale);

    const maxAllowedW =
      (Math.abs(layer.angle) >= 30 ? Math.min(bounds.width, bounds.height) : bounds.width) * 0.85;

    let measuredMaxW = 0;
    lines.forEach((line, i) => {
      const size = i === 0 ? fontPx : Math.max(8, Math.round(fontPx * 0.82));
      ctx.font = `${i === 0 ? '700' : '600'} ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      measuredMaxW = Math.max(measuredMaxW, ctx.measureText(line).width);
    });

    const boxW = Math.min(maxAllowedW, measuredMaxW + padX * 2);
    const innerMaxTextW = Math.max(24, boxW - padX * 2);
    const boxH = lines.length * lineStep + padY * 1.6;
    const margin = 20 * scale;
    const rad = toRadians(layer.angle);
    const absCos = Math.abs(Math.cos(rad));
    const absSin = Math.abs(Math.sin(rad));
    const halfEx = (boxW / 2) * absCos + (boxH / 2) * absSin;
    const halfEy = (boxW / 2) * absSin + (boxH / 2) * absCos;

    const anchor = layer.cornerAnchor ?? 'br';
    const defaultCx =
      anchor === 'center' || halfEx * 2 + margin * 2 > bounds.width
        ? bounds.width / 2
        : anchor === 'tl' || anchor === 'bl'
          ? halfEx + margin
          : bounds.width - halfEx - margin;
    const defaultCy =
      anchor === 'center' || halfEy * 2 + margin * 2 > bounds.height
        ? bounds.height / 2
        : anchor === 'tl' || anchor === 'tr'
          ? halfEy + margin
          : bounds.height - halfEy - margin;

    const cx = layer.posX !== undefined ? bounds.width * clampNorm(layer.posX, 0.5) : defaultCx;
    const cy = layer.posY !== undefined ? bounds.height * clampNorm(layer.posY, 0.5) : defaultCy;

    ctx.translate(cx, cy);
    ctx.rotate(rad);

    if (layer.showRails !== false) {
      ctx.strokeRect(-boxW / 2, -boxH / 2, boxW, boxH);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const startY = -((lines.length - 1) * lineStep) / 2;
    lines.forEach((line, i) => {
      const size = i === 0 ? fontPx : Math.max(8, Math.round(fontPx * 0.82));
      ctx.font = `${i === 0 ? '700' : '600'} ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillText(line, 0, startY + i * lineStep, innerMaxTextW);
    });

    ctx.restore();
  },
};
