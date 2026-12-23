import type { RenderBounds, WatermarkLayer } from '../types';

export function getReferenceScale(bounds: RenderBounds): number {
  return Math.max(0.35, Math.hypot(bounds.width, bounds.height) / 1000);
}

/** The words of a layer, main text first. Empty when the user typed none. */
export function buildLayerLines(layer: WatermarkLayer): string[] {
  const lines: string[] = [];
  const main = layer.text.trim();
  if (main) lines.push(main);

  const metaParts: string[] = [];
  if (layer.recipient.trim()) {
    metaParts.push(`TO: ${layer.recipient.trim()}`);
  }
  if (layer.includeDate && layer.dateText.trim()) {
    metaParts.push(layer.dateText.trim());
  }
  if (metaParts.length > 0) {
    lines.push(metaParts.join(' · '));
  }
  return lines;
}

/** True when a layer has nothing to draw. The two lines of a cross-line watermark are a mark even without words. */
export function isLayerBlank(layer: WatermarkLayer): boolean {
  const hasRails = layer.style === 'palang' && layer.showRails !== false;
  return !hasRails && buildLayerLines(layer).length === 0;
}

export function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function clampOpacity(opacity: number): number {
  if (!Number.isFinite(opacity)) return 0.35;
  return Math.min(1, Math.max(0.05, opacity));
}

export function clampNorm(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}
