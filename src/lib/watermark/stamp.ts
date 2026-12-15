import type { Canvas2DLike, RenderBounds, WatermarkLayer, WatermarkLayerRenderer } from '../types';
import { buildLayerLines, getReferenceScale, toRadians } from './textFormat';

export const stampRenderer: WatermarkLayerRenderer = {
  style: 'stamp',
  draw(ctx: Canvas2DLike, bounds: RenderBounds, layer: WatermarkLayer): void {
    const scale = getReferenceScale(bounds);
    const lines = buildLayerLines(layer);
    const fontPx = Math.max(9, Math.round(layer.fontSize * 0.85 * scale));
    const padX = fontPx * 0.85;
    const padY = fontPx * 0.6;
    const lineStep = fontPx * 1.28;

    ctx.save();
    ctx.globalAlpha = layer.opacity;
    ctx.strokeStyle = layer.color;
    ctx.fillStyle = layer.color;
    ctx.lineWidth = Math.max(1.5, layer.lineWidth * scale);

    let maxWidth = 0;
    lines.forEach((line, i) => {
      const size = i === 0 ? fontPx : Math.max(8, Math.round(fontPx * 0.82));
      ctx.font = `${i === 0 ? '700' : '600'} ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      maxWidth = Math.max(maxWidth, ctx.measureText(line).width);
    });

    const boxW = maxWidth + padX * 2;
    const boxH = lines.length * lineStep + padY * 1.6;
    const margin = 20 * scale;
    const anchor = layer.cornerAnchor ?? 'br';
    const defaultCx =
      anchor === 'center'
        ? bounds.width / 2
        : anchor === 'tl' || anchor === 'bl'
          ? boxW / 2 + margin
          : bounds.width - boxW / 2 - margin;
    const defaultCy =
      anchor === 'center'
        ? bounds.height / 2
        : anchor === 'tl' || anchor === 'tr'
          ? boxH / 2 + margin
          : bounds.height - boxH / 2 - margin;

    const cx = layer.posX !== undefined ? bounds.width * layer.posX : defaultCx;
    const cy = layer.posY !== undefined ? bounds.height * layer.posY : defaultCy;

    ctx.translate(cx, cy);
    ctx.rotate(toRadians(layer.angle));

    if (layer.showRails !== false) {
      ctx.strokeRect(-boxW / 2, -boxH / 2, boxW, boxH);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const startY = -((lines.length - 1) * lineStep) / 2;
    lines.forEach((line, i) => {
      const size = i === 0 ? fontPx : Math.max(8, Math.round(fontPx * 0.82));
      ctx.font = `${i === 0 ? '700' : '600'} ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillText(line, 0, startY + i * lineStep);
    });

    ctx.restore();
  },
};
