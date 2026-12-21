import { transformRawRectToStage } from '../geometry';
import type { DocumentPage, NormalizedRect } from '../types';
import type { PiiCategory, PiiMatch } from './types';

export interface ProjectedPiiSuggestion {
  id: string;
  category: PiiCategory;
  label: string;
  maskedPreview: string;
  stageRect: NormalizedRect;
}

function overlapRatio(a: NormalizedRect, b: NormalizedRect): number {
  const ix1 = Math.max(a.x, b.x);
  const iy1 = Math.max(a.y, b.y);
  const ix2 = Math.min(a.x + a.width, b.x + b.width);
  const iy2 = Math.min(a.y + a.height, b.y + b.height);
  if (ix2 <= ix1 || iy2 <= iy1) return 0;
  const inter = (ix2 - ix1) * (iy2 - iy1);
  const aArea = Math.max(1e-6, a.width * a.height);
  return inter / aArea;
}

/**
 * Projects raw PDF PII matches into the active page's current rotation/crop stage space,
 * hiding dismissed matches and any match already covered by an existing redaction box.
 */
export function projectPiiSuggestions(
  matches: readonly PiiMatch[] | undefined,
  page: Pick<DocumentPage, 'prep' | 'redactions'> | null,
  ignoredIds: ReadonlySet<string>
): ProjectedPiiSuggestion[] {
  if (!matches || !page) return [];
  const projected: ProjectedPiiSuggestion[] = [];

  for (const match of matches) {
    if (ignoredIds.has(match.id)) continue;
    const stageRect = transformRawRectToStage(match.rawRect, page.prep);
    if (!stageRect) continue;

    const alreadyCovered = page.redactions.some(
      (box) => overlapRatio(stageRect, box) >= 0.85
    );
    if (alreadyCovered) continue;

    projected.push({
      id: match.id,
      category: match.category,
      label: match.label,
      maskedPreview: match.maskedPreview,
      stageRect,
    });
  }

  return projected;
}

export interface PiiChipPlacement {
  verticalSide: 'top' | 'bottom';
  horizontalAlign: 'left' | 'right';
  compactHoverOnly: boolean;
}

/**
 * Assigns non-overlapping chip badge tracks (top / bottom / hover-only fallback)
 * for projected PII suggestions so adjacent tags on the same line never collide.
 */
export function computePiiChipPlacements(
  suggestions: readonly ProjectedPiiSuggestion[]
): Record<string, PiiChipPlacement> {
  const result: Record<string, PiiChipPlacement> = {};
  if (suggestions.length === 0) return result;

  const sorted = [...suggestions].sort((a, b) => {
    const rowA = Math.round(a.stageRect.y / 0.035);
    const rowB = Math.round(b.stageRect.y / 0.035);
    if (rowA !== rowB) return rowA - rowB;
    return a.stageRect.x - b.stageRect.x;
  });

  let activeRowBand: number | null = null;
  let topTrackEndX = -Infinity;
  let bottomTrackEndX = -Infinity;

  for (const s of sorted) {
    const rowBand = Math.round(s.stageRect.y / 0.035);
    if (activeRowBand === null || rowBand !== activeRowBand) {
      activeRowBand = rowBand;
      topTrackEndX = -Infinity;
      bottomTrackEndX = -Infinity;
    }

    const estChipSpan = Math.max(s.stageRect.width, Math.min(0.24, 0.05 + s.label.length * 0.018));
    const horizontalAlign: 'left' | 'right' = s.stageRect.x > 0.72 ? 'right' : 'left';
    const chipStartX =
      horizontalAlign === 'right'
        ? Math.max(0, s.stageRect.x + s.stageRect.width - estChipSpan)
        : s.stageRect.x;
    const chipEndX = chipStartX + estChipSpan + 0.015;

    let verticalSide: 'top' | 'bottom' = 'top';
    let compactHoverOnly = false;

    if (chipStartX >= topTrackEndX) {
      verticalSide = 'top';
      topTrackEndX = chipEndX;
    } else if (chipStartX >= bottomTrackEndX) {
      verticalSide = 'bottom';
      bottomTrackEndX = chipEndX;
    } else {
      verticalSide = 'top';
      compactHoverOnly = true;
    }

    result[s.id] = {
      verticalSide,
      horizontalAlign,
      compactHoverOnly,
    };
  }

  return result;
}
