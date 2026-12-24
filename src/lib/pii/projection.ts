import { boundingRect, rectCoverageRatio, transformRawRectToStage } from '../geometry';
import type { DocumentPage, NormalizedRect, RedactionBox } from '../types';
import { PII_COVERAGE_FULL_MIN } from './constants';
import type { PiiCategory, PiiConfidence, PiiMatch, PiiMatchPart } from './types';

export interface ProjectedPiiSuggestion {
  id: string;
  category: PiiCategory;
  label: string;
  maskedPreview: string;
  confidence: PiiConfidence;
  /** True when at least one underlying PDF run was drawn invisibly (render mode 3/7). */
  fromInvisible?: boolean;
  /** Outline of all parts, in stage space. */
  stageRect: NormalizedRect;
  /** One entry per line of text, in stage space. */
  parts: PiiMatchPart[];
}

export interface ProjectedPiiMatch extends ProjectedPiiSuggestion {
  /** Share (0..1) hidden by the page's redaction boxes, taken from the least covered line. */
  coverage: number;
}

/** An oval only covers the rectangle that fits inside it: width and height times 1/sqrt(2). */
const OVAL_INSCRIBED_RATIO = Math.SQRT1_2;

/** The rectangle a redaction box really covers, with ovals shrunk to what an ellipse covers. */
function coverRect(box: RedactionBox): NormalizedRect {
  if (box.shape !== 'oval') return box;
  const width = box.width * OVAL_INSCRIBED_RATIO;
  const height = box.height * OVAL_INSCRIBED_RATIO;
  return {
    x: box.x + (box.width - width) / 2,
    y: box.y + (box.height - height) / 2,
    width,
    height,
  };
}

/** Share (0..1) of a match hidden by `boxes`. Each line must be hidden, so the worst one decides. */
export function matchCoverage(parts: readonly PiiMatchPart[], boxes: readonly RedactionBox[]): number {
  const covers = boxes.map(coverRect);
  return Math.min(...parts.map((part) => rectCoverageRatio(part.glyphs, covers)));
}

export function isFullyCovered(coverage: number): boolean {
  return coverage >= PII_COVERAGE_FULL_MIN;
}

/** Parts of a match; one built without them counts as a single line filling its rectangle. */
function matchParts(match: PiiMatch): PiiMatchPart[] {
  return match.parts ?? [{ box: match.rawRect, glyphs: match.rawRect }];
}

/**
 * Projects raw PDF PII matches into the page's rotation/crop stage space. Lines whose glyphs fall
 * outside the crop are dropped. Unlike {@link projectPiiSuggestions} nothing else is filtered, and
 * each match reports how much of it existing redaction boxes already cover.
 */
export function projectMatchesToStage(
  matches: readonly PiiMatch[] | undefined,
  page: Pick<DocumentPage, 'prep' | 'redactions'> | null
): ProjectedPiiMatch[] {
  if (!matches || !page) return [];
  const projected: ProjectedPiiMatch[] = [];

  for (const match of matches) {
    const parts = matchParts(match).flatMap((part): PiiMatchPart[] => {
      const box = transformRawRectToStage(part.box, page.prep);
      const glyphs = transformRawRectToStage(part.glyphs, page.prep);
      return box && glyphs ? [{ box, glyphs }] : [];
    });
    if (parts.length === 0) continue;
    projected.push({
      id: match.id,
      category: match.category,
      label: match.label,
      maskedPreview: match.maskedPreview,
      confidence: match.confidence ?? 'high',
      ...(match.fromInvisible ? { fromInvisible: true } : {}),
      stageRect: boundingRect(parts.map((part) => part.box)),
      parts,
      coverage: matchCoverage(parts, page.redactions),
    });
  }

  return projected;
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
  return projectMatchesToStage(matches, page)
    .filter((match) => !ignoredIds.has(match.id) && !isFullyCovered(match.coverage))
    .map(({ coverage: _coverage, ...suggestion }) => suggestion);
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
  suggestions: readonly Pick<ProjectedPiiSuggestion, 'id' | 'label' | 'stageRect'>[]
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
