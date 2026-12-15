import type { Canvas2DLike, RenderBounds, WatermarkLayer, WatermarkLayerRenderer } from '../types';
import { buildLayerLines, getReferenceScale, toRadians } from './textFormat';

export const palangRenderer: WatermarkLayerRenderer = {
  style: 'palang',
  draw(ctx: Canvas2DLike, bounds: RenderBounds, layer: WatermarkLayer): void {
    const scale = getReferenceScale(bounds);
    const lines = buildLayerLines(layer);
    const fontPx = Math.max(10, Math.round(layer.fontSize * scale));
    const lineThickness = Math.max(1, layer.lineWidth * scale);
    const gap = Math.max(fontPx * (lines.length * 1.15 + 0.55), layer.bandGap * scale);
    const halfGap = gap / 2;
    const spanLen = Math.hypot(bounds.width, bounds.height) * 1.3;

    const anchorX = layer.palangSpan === 'corner' ? bounds.width * 0.34 : bounds.width * 0.5;
    const anchorY = layer.palangSpan === 'corner' ? bounds.height * 0.34 : bounds.height * 0.5;
    const maxTextWidth =
      layer.palangSpan === 'corner'
        ? Math.min(bounds.width, bounds.height) * 0.68
        : Math.hypot(bounds.width, bounds.height) * 0.85;

    ctx.save();
    ctx.globalAlpha = layer.opacity;
    ctx.strokeStyle = layer.color;
    ctx.fillStyle = layer.color;
    ctx.lineWidth = lineThickness;
    ctx.lineCap = 'round';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.translate(anchorX, anchorY);
    ctx.rotate(toRadians(layer.angle));

    // Parallel rails (//)
    ctx.beginPath();
    ctx.moveTo(-spanLen / 2, -halfGap);
    ctx.lineTo(spanLen / 2, -halfGap);
    ctx.moveTo(-spanLen / 2, halfGap);
    ctx.lineTo(spanLen / 2, halfGap);
    ctx.stroke();

    // Centered purpose & metadata lines between rails
    const lineStep = fontPx * 1.18;
    const startY = -((lines.length - 1) * lineStep) / 2;
    lines.forEach((line, index) => {
      const isMain = index === 0;
      const size = isMain ? fontPx : Math.max(9, Math.round(fontPx * 0.72));
      ctx.font = `${isMain ? '700' : '600'} ${size}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
      ctx.fillText(line, 0, startY + index * lineStep, maxTextWidth);
    });

    ctx.restore();
  },
};
