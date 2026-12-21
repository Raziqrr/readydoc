import type { Canvas2DLike, RenderBounds, WatermarkLayer, WatermarkLayerRenderer } from '../types';
import { buildLayerLines, clampNorm, clampOpacity, getReferenceScale, toRadians } from './textFormat';

export const palangRenderer: WatermarkLayerRenderer = {
  style: 'palang',
  draw(ctx: Canvas2DLike, bounds: RenderBounds, layer: WatermarkLayer): void {
    const scale = getReferenceScale(bounds);
    const lines = buildLayerLines(layer);
    const fontPx = Math.max(10, Math.round(layer.fontSize * scale));
    const lineThickness = Math.max(1, layer.lineWidth * scale);
    const gap = Math.max(fontPx * (lines.length * 1.15 + 0.55), layer.bandGap * scale);
    const halfGap = gap / 2;
    const anchor = layer.cornerAnchor ?? 'tl';
    const defaultCoords =
      layer.palangSpan === 'full' || anchor === 'center'
        ? { x: bounds.width * 0.5, y: bounds.height * 0.5 }
        : anchor === 'tr'
          ? { x: bounds.width * 0.68, y: bounds.height * 0.3 }
          : anchor === 'bl'
            ? { x: bounds.width * 0.32, y: bounds.height * 0.7 }
            : anchor === 'br'
              ? { x: bounds.width * 0.68, y: bounds.height * 0.7 }
              : { x: bounds.width * 0.32, y: bounds.height * 0.3 };

    const anchorCoords = {
      x: layer.posX !== undefined ? bounds.width * clampNorm(layer.posX, 0.5) : defaultCoords.x,
      y: layer.posY !== undefined ? bounds.height * clampNorm(layer.posY, 0.5) : defaultCoords.y,
    };

    // Extend lines past the farthest canvas corner from anchorCoords so rotated rails never cut off mid-page.
    const maxDx = Math.max(Math.abs(anchorCoords.x), Math.abs(bounds.width - anchorCoords.x));
    const maxDy = Math.max(Math.abs(anchorCoords.y), Math.abs(bounds.height - anchorCoords.y));
    const halfExtent = Math.hypot(maxDx, maxDy) + halfGap + lineThickness * 2 + 64;

    const maxTextWidth =
      layer.palangSpan === 'corner'
        ? Math.min(bounds.width, bounds.height) * 0.72
        : Math.hypot(bounds.width, bounds.height) * 0.85;

    const weightNum =
      layer.fontWeight === 'normal' ? '500' : layer.fontWeight === 'heavy' ? '900' : '700';

    ctx.save();
    ctx.globalAlpha = clampOpacity(layer.opacity);
    ctx.strokeStyle = layer.color;
    ctx.fillStyle = layer.color;
    ctx.lineWidth = lineThickness;
    ctx.lineCap = 'round';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.translate(anchorCoords.x, anchorCoords.y);
    ctx.rotate(toRadians(layer.angle));

    if (layer.showRails !== false) {
      ctx.beginPath();
      ctx.moveTo(-halfExtent, -halfGap);
      ctx.lineTo(halfExtent, -halfGap);
      ctx.moveTo(-halfExtent, halfGap);
      ctx.lineTo(halfExtent, halfGap);
      ctx.stroke();
    }

    // Centered purpose & metadata lines between rails
    const lineStep = fontPx * 1.18;
    const startY = -((lines.length - 1) * lineStep) / 2;
    lines.forEach((line, index) => {
      const isMain = index === 0;
      const size = isMain ? fontPx : Math.max(9, Math.round(fontPx * 0.72));
      ctx.font = `${isMain ? weightNum : '600'} ${size}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
      ctx.fillText(line, 0, startY + index * lineStep, maxTextWidth);
    });

    ctx.restore();
  },
};
