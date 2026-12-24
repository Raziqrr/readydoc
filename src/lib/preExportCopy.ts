import {
  PRE_EXPORT_FINDING,
  type PreExportFinding,
  type PreExportFindingKind,
} from './preExportCheck';

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** All user-facing wording of the pre-export check, so tone and translation live in one place. */
export const PRE_EXPORT_COPY = {
  toggleLabel: 'Check for leaks before export',
  toggleHint: 'Looks for secrets that would still be readable in the file.',
  scanning: (done: number, total: number) => `Reading pages ${done}/${total}…`,
  checking: 'Checking for leaks…',
  pausedTitle: (secrets: number) => `${count(secrets, 'secret is', 'secrets are')} still readable`,
  pausedHint: 'Export is paused until you decide.',
  unfinishedTitle: 'The check could not finish',
  passedTitle: 'No readable secrets found',
  passedNote: (pages: number) => `${count(pages, 'page', 'pages')} checked. Text in pictures is not.`,
  keptTitle: (kept: number, possible: number) =>
    kept > 0
      ? `${count(kept, 'secret', 'secrets')} kept readable`
      : `${count(possible, 'possible secret', 'possible secrets')} not hidden`,
  changedDuringCheck: 'The document changed during the check. Download again.',
  findingsLabel: 'What the check found',
  possibleHeading: 'Might be private',
  keptHeading: 'You chose to keep',
  page: (pageNumber: number) => `Page ${pageNumber}`,
  goToPage: (pageNumber: number) => `Go to page ${pageNumber}`,
  hide: 'Hide',
  hideFinding: (name: string) => `Hide ${name}`,
  hideAll: (n: number) => (n === 1 ? 'Hide it' : `Hide all ${n}`),
  exportAnyway: 'Export anyway',
  exportedAnyway: (secrets: number) =>
    secrets > 0 ? `Exported with ${count(secrets, 'secret', 'secrets')} still readable` : 'Exported without a finished leak check',
  fileCheckPassed: 'No hidden text or metadata',
  retry: 'Try again',
  dismiss: 'Close',
} as const;

export interface FindingText {
  name: string;
  /** The masked secret, e.g. "•••• 1111". */
  value?: string;
  /** Only for what the heading above the list does not already say. */
  note?: string;
}

const secret = (finding: PreExportFinding, note?: string): FindingText => ({
  name: finding.label ?? 'Secret',
  value: finding.maskedPreview,
  note,
});

const FINDING_TEXT: Record<PreExportFindingKind, (finding: PreExportFinding) => FindingText> = {
  [PRE_EXPORT_FINDING.UNCOVERED]: (f) => secret(f),
  [PRE_EXPORT_FINDING.PARTIAL]: (f) => secret(f, `Only ${Math.floor((f.coverage ?? 0) * 100)}% covered`),
  [PRE_EXPORT_FINDING.WEAK_MODE]: (f) => secret(f, 'Blur can be reversed'),
  [PRE_EXPORT_FINDING.POSSIBLE]: (f) => secret(f),
  [PRE_EXPORT_FINDING.ACKNOWLEDGED]: (f) => secret(f),
  [PRE_EXPORT_FINDING.UNSCANNED]: () => ({ name: 'Page could not be read', note: 'Look through it yourself' }),
  [PRE_EXPORT_FINDING.CHECK_FAILED]: () => ({ name: 'Nothing was checked', note: 'Look through the file yourself' }),
  [PRE_EXPORT_FINDING.NO_TEXT_LAYER]: () => ({ name: 'Photo or scan', note: 'Look through it yourself' }),
  [PRE_EXPORT_FINDING.SCAN_TRUNCATED]: () => ({ name: 'Very long text', note: 'Only partly checked' }),
  [PRE_EXPORT_FINDING.PICTURE_ANNOTATION]: () => ({ name: 'Stamp or signature picture', note: 'Look through it yourself' }),
  [PRE_EXPORT_FINDING.ANNOTATION_CONTENT]: () => ({ name: 'Form fields and comments', note: 'Checked too' }),
  [PRE_EXPORT_FINDING.HIDDEN_TEXT_ON_SCAN]: () => ({ name: 'Scan', note: 'Check that the box covers the number' }),
};

export function describeFinding(finding: PreExportFinding): FindingText {
  return FINDING_TEXT[finding.kind](finding);
}

/** Pages named one by one before the rest are only counted. */
const MAX_NAMED_PAGES = 4;

/** One line for the same warning on many pages, e.g. "Photo or scan on pages 1, 2, 3, 4 and 9 more". */
export function describePageWarning(findings: readonly PreExportFinding[]): string {
  const { name, note } = describeFinding(findings[0]);
  const pages = findings.map((f) => f.pageNumber);
  const named = pages.slice(0, MAX_NAMED_PAGES).join(', ');
  const rest = pages.length - MAX_NAMED_PAGES;
  const where = `${pages.length === 1 ? 'page' : 'pages'} ${named}${rest > 0 ? ` and ${rest} more` : ''}`;
  return `${name} on ${where}: ${(note ?? '').toLowerCase()}.`;
}
