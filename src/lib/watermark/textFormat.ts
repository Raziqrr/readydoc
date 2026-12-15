import type { RenderBounds, WatermarkLayer } from '../types';

export function getReferenceScale(bounds: RenderBounds): number {
  return Math.max(0.35, Math.hypot(bounds.width, bounds.height) / 1000);
}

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
  return lines.length > 0 ? lines : ['READYDOC'];
}

export function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}
