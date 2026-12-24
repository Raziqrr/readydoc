import type { Canvas2DLike, RenderBounds, WatermarkLayer, WatermarkLayerRenderer } from '../types';
import { buildLayerLines, clampNorm, clampOpacity, getReferenceScale, toRadians } from './textFormat';

export const diagonalRenderer: WatermarkLayerRenderer = {
  style: 'diagonal',
  draw(ctx: Canvas2DLike, bounds: RenderBounds, layer: WatermarkLayer): void {
    const scale = getReferenceScale(bounds);
    const lines = buildLayerLines(layer);
    if (lines.length === 0) return;
    const fontPx = Math.max(12, Math.round(layer.fontSize * 1.25 * scale));

    ctx.save();
    ctx.globalAlpha = clampOpacity(layer.opacity);
    ctx.fillStyle = layer.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cx = layer.posX !== undefined ? bounds.width * clampNorm(layer.posX, 0.5) : bounds.width / 2;
    const cy = layer.posY !== undefined ? bounds.height * clampNorm(layer.posY, 0.5) : bounds.height / 2;
    ctx.translate(cx, cy);
    ctx.rotate(toRadians(layer.angle));

    const lineStep = fontPx * 1.25;
    const startY = -((lines.length - 1) * lineStep) / 2;
    const maxTextWidth = Math.hypot(bounds.width, bounds.height) * 0.88;

    const weightNum =
      layer.fontWeight === 'normal' ? '500' : layer.fontWeight === 'heavy' ? '900' : '800';
    lines.forEach((line, index) => {
      const isMain = index === 0;
      const size = isMain ? fontPx : Math.max(10, Math.round(fontPx * 0.65));
      ctx.font = `${isMain ? weightNum : '600'} ${size}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
      ctx.fillText(line, 0, startY + index * lineStep, maxTextWidth);
    });

    ctx.restore();
  },
};
