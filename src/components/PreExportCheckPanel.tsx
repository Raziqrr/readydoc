import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { AlertTriangle, ShieldCheck, X } from 'lucide-react';
import {
  countReadableSecrets,
  FIXABLE_FINDING_KINDS,
  PRE_EXPORT_FINDING,
  PRE_EXPORT_SEVERITY,
  type PreExportFinding,
  type PreExportFindingKind,
  type PreExportReport,
} from '../lib/preExportCheck';
import { describeFinding, describePageWarning, PRE_EXPORT_COPY } from '../lib/preExportCopy';
import { focusIfLost } from './focus';
import type { PiiScanProgress } from './usePiiScans';

/** Everything the inspector needs to show and drive the pre-export check (one prop, not twelve). */
export interface PreExportCheckControls {
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  /** True while an export runs: the setting it started with has to stay. */
  locked: boolean;
  running: boolean;
  /** False while the export itself already shows its progress. */
  showProgress: boolean;
  report: PreExportReport | null;
  scanProgress: PiiScanProgress | null;
  onGoToPage: (pageId: string) => void;
  /** Covers the secret with solid black (adds a box, or swaps a blur for solid black). */
  onFixFinding: (finding: PreExportFinding) => void;
  onFixAll: () => void;
  onExportAnyway: () => void;
  onRecheck: () => void;
  onDismiss: () => void;
}

/** Findings with a Hide button of their own, including guesses that "Hide all" leaves alone. */
const HIDEABLE_KINDS: readonly PreExportFindingKind[] = [...FIXABLE_FINDING_KINDS, PRE_EXPORT_FINDING.POSSIBLE];

/** Page-level warnings worth a line. Form fields being read as well is good news, so it is left out. */
const SHOWN_PAGE_WARNINGS: readonly PreExportFindingKind[] = [
  PRE_EXPORT_FINDING.HIDDEN_TEXT_ON_SCAN,
  PRE_EXPORT_FINDING.NO_TEXT_LAYER,
  PRE_EXPORT_FINDING.SCAN_TRUNCATED,
  PRE_EXPORT_FINDING.PICTURE_ANNOTATION,
];

/** Tailwind's `lg` breakpoint, where the inspector moves beside the page. */
const WIDE_LAYOUT_QUERY = '(min-width: 1024px)';

const quietButtonClass =
  'cursor-pointer rounded-lg px-2 font-semibold text-[#155ec2] hover:bg-[#eaf2ff] focus-visible:outline-2 focus-visible:outline-[#155ec2]';

/** The report asks for a decision, so it takes the place of the Download button until that is made. */
export function isExportPaused({ enabled, running, report }: PreExportCheckControls): boolean {
  return enabled && !running && report !== null && !report.passed;
}

const ofKind = (report: PreExportReport, kind: PreExportFindingKind) => report.findings.filter((f) => f.kind === kind);

interface FindingRowsProps {
  findings: readonly PreExportFinding[];
  controls: PreExportCheckControls;
  /** Off when one main button below already does the same. */
  showHide?: boolean;
  showPage: boolean;
}

function FindingRows({ findings, controls, showHide = true, showPage }: FindingRowsProps) {
  return findings.map((finding, index) => {
    const { name, value, note } = describeFinding(finding);
    return (
      <li
        key={`${finding.pageId}-${finding.matchId ?? finding.kind}-${index}`}
        className="flex min-h-10 items-center gap-1 py-1 pr-1.5 pl-3 lg:min-h-8 lg:py-0.5"
      >
        <span className="min-w-0 flex-1" title={[name, value].filter(Boolean).join(' ')}>
          <span className="block truncate">
            <span className="font-semibold text-slate-900">{name}</span>
            {value && <span className="tabular-nums ml-1.5 text-slate-600">{value}</span>}
          </span>
          {note && <span className="block text-[11px] leading-tight text-amber-800">{note}</span>}
        </span>
        {showPage && (
          <button
            type="button"
            aria-label={PRE_EXPORT_COPY.goToPage(finding.pageNumber)}
            onClick={() => controls.onGoToPage(finding.pageId)}
            className={`${quietButtonClass} tabular-nums min-h-9 shrink-0 text-[11px] lg:min-h-7`}
          >
            {PRE_EXPORT_COPY.page(finding.pageNumber)}
          </button>
        )}
        {showHide && HIDEABLE_KINDS.includes(finding.kind) && (
          <button
            type="button"
            aria-label={PRE_EXPORT_COPY.hideFinding([name, value].filter(Boolean).join(' '))}
            onClick={() => controls.onFixFinding(finding)}
            className={`${quietButtonClass} min-h-9 shrink-0 text-xs lg:min-h-7`}
          >
            {PRE_EXPORT_COPY.hide}
          </button>
        )}
      </li>
    );
  });
}

function ListHeading({ children }: { children: ReactNode }) {
  return <li className="bg-[#f5f9ff] px-3 py-1 text-[11px] font-semibold text-slate-600">{children}</li>;
}

/** Scrolls on its own, so a long list never pushes the buttons below it out of a short window. */
function FindingList({ children }: { children: ReactNode }) {
  return (
    <ul
      tabIndex={0}
      aria-label={PRE_EXPORT_COPY.findingsLabel}
      className="sky-scrollbar max-h-[max(5.5rem,17vh)] lg:max-h-[max(7rem,26vh)] divide-y divide-[#e8f0fb] overflow-y-auto bg-white"
    >
      {children}
    </ul>
  );
}

interface ReportProps {
  report: PreExportReport;
  controls: PreExportCheckControls;
}

interface ReportHeaderProps {
  title: string;
  hint: string;
  onDismiss: () => void;
  titleRef?: RefObject<HTMLParagraphElement | null>;
}

function ReportHeader({ title, hint, onDismiss, titleRef }: ReportHeaderProps) {
  return (
    <div className="flex items-start gap-2 bg-amber-50 py-2 pr-1.5 pl-3">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p ref={titleRef} tabIndex={-1} className="tabular-nums text-[13px] leading-snug font-bold text-slate-950">
          {title}
        </p>
        <p className="text-[11px] leading-snug text-slate-600">{hint}</p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={PRE_EXPORT_COPY.dismiss}
        className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-amber-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-[#155ec2] lg:h-7 lg:w-7"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

const reportBoxClass = 'overflow-hidden rounded-xl border border-amber-300 text-xs';

function PausedReport({ report, controls }: ReportProps) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => {
    // On a phone the panel sits below the pinned page preview, which "nearest" would leave on top of it.
    // Lining up the lower edge keeps the whole panel between that preview and the bottom bar.
    const isWide = window.matchMedia(WIDE_LAYOUT_QUERY).matches;
    boxRef.current?.scrollIntoView({ block: isWide ? 'nearest' : 'end' });
    focusIfLost(titleRef.current); // the Download button that was pressed is gone
  }, []);

  const blocking = report.findings.filter((f) => f.severity === PRE_EXPORT_SEVERITY.BLOCKING);
  const possible = ofKind(report, PRE_EXPORT_FINDING.POSSIBLE);
  const fixableCount = countReadableSecrets(report);
  const showPage = report.totalPages > 1;

  return (
    <div ref={boxRef} role="alert" className={`${reportBoxClass} scroll-mb-20 lg:scroll-mb-0`}>
      <ReportHeader
        title={fixableCount > 0 ? PRE_EXPORT_COPY.pausedTitle(fixableCount) : PRE_EXPORT_COPY.unfinishedTitle}
        hint={PRE_EXPORT_COPY.pausedHint}
        titleRef={titleRef}
        onDismiss={controls.onDismiss}
      />
      <FindingList>
        <FindingRows findings={blocking} controls={controls} showHide={fixableCount > 1} showPage={showPage} />
        {possible.length > 0 && <ListHeading>{PRE_EXPORT_COPY.possibleHeading}</ListHeading>}
        <FindingRows findings={possible} controls={controls} showPage={showPage} />
      </FindingList>
      <div className="flex items-center gap-1.5 border-t border-[#e8f0fb] bg-white p-2">
        <button
          type="button"
          onClick={fixableCount > 0 ? controls.onFixAll : controls.onRecheck}
          className="pop-pill-btn min-h-10 flex-1 cursor-pointer rounded-xl bg-[#55abff] px-3 text-sm font-bold text-slate-950 hover:bg-[#70b9ff]"
        >
          {fixableCount > 0 ? PRE_EXPORT_COPY.hideAll(fixableCount) : PRE_EXPORT_COPY.retry}
        </button>
        <button type="button" onClick={controls.onExportAnyway} className={`${quietButtonClass} min-h-10 text-xs`}>
          {PRE_EXPORT_COPY.exportAnyway}
        </button>
      </div>
    </div>
  );
}

function PassedReport({ report, controls }: ReportProps) {
  const kept = ofKind(report, PRE_EXPORT_FINDING.ACKNOWLEDGED);
  const possible = ofKind(report, PRE_EXPORT_FINDING.POSSIBLE);
  const showPage = report.totalPages > 1;
  const warnings = SHOWN_PAGE_WARNINGS.map((kind) => ofKind(report, kind)).filter((group) => group.length > 0);
  const warningLines = warnings.map((group) => (
    <p key={group[0].kind} className="tabular-nums text-[11px] leading-snug text-amber-900">
      {describePageWarning(group)}
    </p>
  ));

  // "No readable secrets" is only true when nothing was kept on purpose or left as a guess.
  if (kept.length > 0 || possible.length > 0) {
    return (
      <div role="status" className={reportBoxClass}>
        <ReportHeader
          title={PRE_EXPORT_COPY.keptTitle(kept.length, possible.length)}
          hint={PRE_EXPORT_COPY.passedNote(report.checkedPages)}
          onDismiss={controls.onDismiss}
        />
        <FindingList>
          {kept.length > 0 && <ListHeading>{PRE_EXPORT_COPY.keptHeading}</ListHeading>}
          <FindingRows findings={kept} controls={controls} showPage={showPage} />
          {possible.length > 0 && <ListHeading>{PRE_EXPORT_COPY.possibleHeading}</ListHeading>}
          <FindingRows findings={possible} controls={controls} showPage={showPage} />
        </FindingList>
        {warningLines.length > 0 && <div className="border-t border-[#e8f0fb] bg-white px-3 py-1.5">{warningLines}</div>}
      </div>
    );
  }

  return (
    <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
      <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
      <div className="min-w-0 space-y-0.5">
        <p className="text-xs font-bold text-emerald-900">{PRE_EXPORT_COPY.passedTitle}</p>
        <p className="tabular-nums text-[11px] leading-snug text-emerald-900">
          {PRE_EXPORT_COPY.passedNote(report.checkedPages)}
        </p>
        {warningLines}
      </div>
    </div>
  );
}

function CheckToggle({ controls, showHint }: { controls: PreExportCheckControls; showHint: boolean }) {
  return (
    <label
      className={`flex items-start gap-2 text-xs ${controls.locked ? 'pointer-events-none opacity-60' : 'cursor-pointer'}`}
    >
      <input
        type="checkbox"
        checked={controls.enabled}
        disabled={controls.locked}
        onChange={(event) => controls.onEnabledChange(event.target.checked)}
        className="mt-0.5 cursor-pointer accent-[#155ec2]"
      />
      <span>
        <span className="font-semibold text-slate-900">{PRE_EXPORT_COPY.toggleLabel}</span>
        {showHint && <span className="block text-[11px] text-slate-600">{PRE_EXPORT_COPY.toggleHint}</span>}
      </span>
    </label>
  );
}

export default function PreExportCheckPanel({ controls }: { controls: PreExportCheckControls }) {
  const { enabled, report, running, showProgress, scanProgress } = controls;
  if (report && isExportPaused(controls)) {
    return (
      <div data-testid="pre-export-check">
        <PausedReport report={report} controls={controls} />
      </div>
    );
  }

  const shownReport = enabled && !running ? report : null;
  return (
    <div className="space-y-2" data-testid="pre-export-check">
      <CheckToggle controls={controls} showHint={!shownReport} />
      {enabled && showProgress && (scanProgress || running) && (
        <p aria-live="polite" className="tabular-nums text-[11px] font-semibold text-[#155ec2]">
          {running ? PRE_EXPORT_COPY.checking : PRE_EXPORT_COPY.scanning(scanProgress?.done ?? 0, scanProgress?.total ?? 0)}
        </p>
      )}
      {shownReport && <PassedReport report={shownReport} controls={controls} />}
    </div>
  );
}
