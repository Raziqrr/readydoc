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
      (box) => overlapRatio(stageRect, box) >= 0.45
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
