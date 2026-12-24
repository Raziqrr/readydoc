import type { Canvas2DLike, RenderBounds, WatermarkLayer, WatermarkLayerRenderer } from '../types';
import { buildLayerLines, clampOpacity, getReferenceScale, toRadians } from './textFormat';

export const tiledRenderer: WatermarkLayerRenderer = {
  style: 'tiled',
  draw(ctx: Canvas2DLike, bounds: RenderBounds, layer: WatermarkLayer): void {
    const scale = getReferenceScale(bounds);
    const lines = buildLayerLines(layer);
    if (lines.length === 0) return;
    const fontPx = Math.max(9, Math.round(layer.fontSize * scale));
    const diagonal = Math.hypot(bounds.width, bounds.height);

    ctx.save();
    ctx.globalAlpha = clampOpacity(layer.opacity);
    ctx.fillStyle = layer.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    let maxLineWidth = fontPx * 4;
    lines.forEach((line, i) => {
      const size = i === 0 ? fontPx : Math.max(8, Math.round(fontPx * 0.72));
      ctx.font = `${i === 0 ? '700' : '500'} ${size}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
      maxLineWidth = Math.max(maxLineWidth, ctx.measureText(line).width);
    });
    const stepX = maxLineWidth + fontPx * 2.2 * layer.spacing;
    const stepY = fontPx * (lines.length * 1.45 + 1.8) * layer.spacing;

    ctx.translate(bounds.width / 2, bounds.height / 2);
    ctx.rotate(toRadians(layer.angle));

    const extent = diagonal * 0.85;
    let rowIdx = 0;
    for (let y = -extent; y <= extent; y += stepY) {
      const stagger = (rowIdx % 2) * (stepX * 0.5);
      for (let x = -extent - stagger; x <= extent + stagger; x += stepX) {
        lines.forEach((line, i) => {
          const size = i === 0 ? fontPx : Math.max(8, Math.round(fontPx * 0.72));
          ctx.font = `${i === 0 ? '700' : '500'} ${size}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
          ctx.fillText(line, x, y + i * fontPx * 1.15);
        });
      }
      rowIdx += 1;
    }

    ctx.restore();
  },
};
