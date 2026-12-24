import { isFullyCovered, matchCoverage, projectMatchesToStage } from './pii/projection';
import { PII_COVERAGE_NONE_MAX } from './pii/constants';
import type { PiiCategory, PiiPageScanResult } from './pii/types';
import type { DocumentPage, NormalizedRect, RedactionMode } from './types';

/** What the pre-export check can report about a page. */
export const PRE_EXPORT_FINDING = {
  /** A detected secret has no redaction over it. */
  UNCOVERED: 'uncovered',
  /** A detected secret is only partly covered, so some of it will still print. */
  PARTIAL: 'partial',
  /** A detected secret is covered only by Pixelate/Blur, which can be reversed. */
  WEAK_MODE: 'weak-mode',
  /** Text that may be a secret (a bare group of digits, for example) is not hidden. */
  POSSIBLE: 'possible',
  /** A PDF page was never scanned (scan failed or was cancelled), so nothing is known about it. */
  UNSCANNED: 'unscanned',
  /** The check itself failed; nothing can be said about the document. */
  CHECK_FAILED: 'check-failed',
  /** No readable text, so secrets in a photo or scan cannot be found automatically. */
  NO_TEXT_LAYER: 'no-text-layer',
  /** Scan limits were hit on this page, so some long lines were not fully checked. */
  SCAN_TRUNCATED: 'scan-truncated',
  /** A stamp or signature shows a picture, whose text cannot be read. */
  PICTURE_ANNOTATION: 'picture-annotation',
  /** Form fields or annotations carry text; it was scanned along with the page text. */
  ANNOTATION_CONTENT: 'annotation-content',
  /** Matches came from an invisible OCR layer over a scanned picture, which may be misaligned. */
  HIDDEN_TEXT_ON_SCAN: 'hidden-text-on-scan',
  /** A secret the user dismissed on purpose. */
  ACKNOWLEDGED: 'acknowledged',
} as const;

export type PreExportFindingKind = (typeof PRE_EXPORT_FINDING)[keyof typeof PRE_EXPORT_FINDING];

export const PRE_EXPORT_SEVERITY = {
  /** Pauses export until the user fixes it or chooses to export anyway. */
  BLOCKING: 'blocking',
  /** Shown to the user, never pauses export. */
  WARNING: 'warning',
  INFO: 'info',
} as const;

export type PreExportSeverity = (typeof PRE_EXPORT_SEVERITY)[keyof typeof PRE_EXPORT_SEVERITY];

export const PRE_EXPORT_FINDING_SEVERITY: Record<PreExportFindingKind, PreExportSeverity> = {
  [PRE_EXPORT_FINDING.UNCOVERED]: PRE_EXPORT_SEVERITY.BLOCKING,
  [PRE_EXPORT_FINDING.PARTIAL]: PRE_EXPORT_SEVERITY.BLOCKING,
  [PRE_EXPORT_FINDING.WEAK_MODE]: PRE_EXPORT_SEVERITY.BLOCKING,
  [PRE_EXPORT_FINDING.POSSIBLE]: PRE_EXPORT_SEVERITY.WARNING,
  [PRE_EXPORT_FINDING.UNSCANNED]: PRE_EXPORT_SEVERITY.BLOCKING,
  [PRE_EXPORT_FINDING.CHECK_FAILED]: PRE_EXPORT_SEVERITY.BLOCKING,
  [PRE_EXPORT_FINDING.NO_TEXT_LAYER]: PRE_EXPORT_SEVERITY.WARNING,
  [PRE_EXPORT_FINDING.SCAN_TRUNCATED]: PRE_EXPORT_SEVERITY.WARNING,
  [PRE_EXPORT_FINDING.PICTURE_ANNOTATION]: PRE_EXPORT_SEVERITY.WARNING,
  [PRE_EXPORT_FINDING.ANNOTATION_CONTENT]: PRE_EXPORT_SEVERITY.INFO,
  [PRE_EXPORT_FINDING.HIDDEN_TEXT_ON_SCAN]: PRE_EXPORT_SEVERITY.WARNING,
  [PRE_EXPORT_FINDING.ACKNOWLEDGED]: PRE_EXPORT_SEVERITY.INFO,
};

/** Redaction modes whose original pixels can be reconstructed by an attacker. */
export const WEAK_REDACTION_MODES: readonly RedactionMode[] = ['pixelate'];

export interface PreExportFinding {
  kind: PreExportFindingKind;
  severity: PreExportSeverity;
  pageId: string;
  /** 1-based position in the export, for "page 3". */
  pageNumber: number;
  /** Present for secret findings. Masked text only; the raw value is never kept. */
  matchId?: string;
  category?: PiiCategory;
  label?: string;
  maskedPreview?: string;
  /** Share (0..1) of the secret already covered. */
  coverage?: number;
  /** Boxes that would hide the secret on the page as exported, one per line of text. */
  stageBoxes?: NormalizedRect[];
  /** Item count for page-level findings (annotation texts). */
  count?: number;
}

export interface PreExportReport {
  /** True when nothing blocks export. */
  passed: boolean;
  findings: PreExportFinding[];
  blockingCount: number;
  warningCount: number;
  totalPages: number;
  /** Pages with a scan result (PDF pages scanned plus image pages counted as inspected). */
  checkedPages: number;
}

export interface EvaluateInput {
  pages: readonly DocumentPage[];
  scansByPage: Readonly<Record<string, PiiPageScanResult | undefined>>;
  ignoredIds: ReadonlySet<string>;
}

function finding(
  kind: PreExportFindingKind,
  page: DocumentPage,
  pageNumber: number,
  extra: Partial<PreExportFinding> = {}
): PreExportFinding {
  return { kind, severity: PRE_EXPORT_FINDING_SEVERITY[kind], pageId: page.id, pageNumber, ...extra };
}

/**
 * Decides, from scan results and the redaction boxes as they will be exported, whether any
 * detected secret would still print. Pure: no I/O, so it is the same on every device.
 */
export function evaluatePreExport({ pages, scansByPage, ignoredIds }: EvaluateInput): PreExportReport {
  const findings: PreExportFinding[] = [];
  let checkedPages = 0;

  pages.forEach((page, index) => {
    const pageNumber = index + 1;
    const scan = scansByPage[page.id];

    if (page.sourceType !== 'pdf') {
      checkedPages += 1;
      findings.push(finding(PRE_EXPORT_FINDING.NO_TEXT_LAYER, page, pageNumber));
      return;
    }
    if (!scan) {
      findings.push(finding(PRE_EXPORT_FINDING.UNSCANNED, page, pageNumber));
      return;
    }
    checkedPages += 1;

    // Text in a form field says nothing about the scan behind it.
    if (!scan.hasTextLayer && (scan.hasPicture || !scan.annotationTextCount)) {
      findings.push(finding(PRE_EXPORT_FINDING.NO_TEXT_LAYER, page, pageNumber));
    }
    if (scan.truncated) findings.push(finding(PRE_EXPORT_FINDING.SCAN_TRUNCATED, page, pageNumber));
    if (scan.annotationPictureCount) {
      findings.push(
        finding(PRE_EXPORT_FINDING.PICTURE_ANNOTATION, page, pageNumber, { count: scan.annotationPictureCount })
      );
    }
    if (scan.annotationTextCount) {
      findings.push(
        finding(PRE_EXPORT_FINDING.ANNOTATION_CONTENT, page, pageNumber, { count: scan.annotationTextCount })
      );
    }

    const strongBoxes = page.redactions.filter((box) => !WEAK_REDACTION_MODES.includes(box.mode));
    let hasHiddenTextOnScan = false;

    for (const match of projectMatchesToStage(scan.matches, page)) {
      if (scan.hasPicture && match.fromInvisible) hasHiddenTextOnScan = true;
      const secret = {
        matchId: match.id,
        category: match.category,
        label: match.label,
        maskedPreview: match.maskedPreview,
        stageBoxes: match.parts.map((part) => part.box),
        coverage: match.coverage,
      };
      const isHidden = isFullyCovered(match.coverage);
      const isSafelyHidden = isHidden && isFullyCovered(matchCoverage(match.parts, strongBoxes));
      if (isSafelyHidden) continue;

      let kind: PreExportFindingKind;
      if (ignoredIds.has(match.id)) kind = PRE_EXPORT_FINDING.ACKNOWLEDGED;
      else if (match.confidence === 'low') kind = PRE_EXPORT_FINDING.POSSIBLE;
      else if (isHidden) kind = PRE_EXPORT_FINDING.WEAK_MODE;
      else if (match.coverage <= PII_COVERAGE_NONE_MAX) kind = PRE_EXPORT_FINDING.UNCOVERED;
      else kind = PRE_EXPORT_FINDING.PARTIAL;
      findings.push(finding(kind, page, pageNumber, secret));
    }

    if (hasHiddenTextOnScan) {
      findings.push(finding(PRE_EXPORT_FINDING.HIDDEN_TEXT_ON_SCAN, page, pageNumber));
    }
  });

  const blockingCount = findings.filter((item) => item.severity === PRE_EXPORT_SEVERITY.BLOCKING).length;
  const warningCount = findings.filter((item) => item.severity === PRE_EXPORT_SEVERITY.WARNING).length;
  return { passed: blockingCount === 0, findings, blockingCount, warningCount, totalPages: pages.length, checkedPages };
}

/** Report for a check that could not run; blocks export so a broken check never reads as "clean". */
export function failedPreExportReport(pages: readonly DocumentPage[]): PreExportReport {
  const first = pages[0];
  const findings: PreExportFinding[] = first
    ? [finding(PRE_EXPORT_FINDING.CHECK_FAILED, first, 1)]
    : [];
  return {
    passed: false,
    findings,
    blockingCount: findings.length,
    warningCount: 0,
    totalPages: pages.length,
    checkedPages: 0,
  };
}

/** Findings "Fix all" may act on. A possible match is left out: it may be ordinary text the user needs. */
export const FIXABLE_FINDING_KINDS: readonly PreExportFindingKind[] = [
  PRE_EXPORT_FINDING.UNCOVERED,
  PRE_EXPORT_FINDING.PARTIAL,
  PRE_EXPORT_FINDING.WEAK_MODE,
];

/** Secrets the report calls "still readable". */
export function countReadableSecrets(report: PreExportReport): number {
  return report.findings.filter((item) => FIXABLE_FINDING_KINDS.includes(item.kind)).length;
}

export type ScanPagesFn = (pages: DocumentPage[]) => Promise<Record<string, PiiPageScanResult>>;

/**
 * Returns scan results for every page, scanning only the PDF pages that have none yet.
 * `scan` is injected so tests and the app share this logic without sharing I/O.
 */
export async function ensureScans(
  pages: readonly DocumentPage[],
  existing: Readonly<Record<string, PiiPageScanResult | undefined>>,
  scan: ScanPagesFn
): Promise<Record<string, PiiPageScanResult>> {
  const merged: Record<string, PiiPageScanResult> = {};
  for (const [id, result] of Object.entries(existing)) if (result) merged[id] = result;

  const missing = pages.filter((page) => page.sourceType === 'pdf' && !merged[page.id]);
  if (missing.length > 0) Object.assign(merged, await scan(missing));
  return merged;
}
