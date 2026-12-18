import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileSearch,
  FileUp,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { LeakCheckReport } from '../lib/leakCheck';
import { trackToolEvent } from '../lib/analytics';

const Workspace = lazy(() => import('./Workspace').then((m) => ({ default: m.Workspace })));

export function LeakChecker() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const runLeakyRef = useRef<() => void>(() => {});
  const [checking, setChecking] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<LeakCheckReport | null>(null);
  const [fixInStudio, setFixInStudio] = useState(false);

  useEffect(() => {
    const win = window as Window & {
      __rdLeakHydrated?: boolean;
      __rdPendingSample?: string | null;
    };
    win.__rdLeakHydrated = true;
    if (win.__rdPendingSample === 'leak-check') {
      win.__rdPendingSample = null;
      runLeakyRef.current();
    }
  }, []);

  async function handleFileSelect(fileList: FileList | File[]) {
    const first = Array.from(fileList)[0];
    if (!first) return;
    setChecking(true);
    setError(null);
    setFixInStudio(false);
    try {
      const { inspectDocumentFile } = await import('../lib/leakCheck');
      const nextReport = await inspectDocumentFile(first);
      setReport(nextReport);
      trackToolEvent('leak_check_run', { verdict: nextReport.verdict, is_sample: false });
    } catch (err) {
      setReport(null);
      setError(err instanceof Error ? err.message : 'Could not inspect this file.');
    } finally {
      setChecking(false);
    }
  }

  runLeakyRef.current = () => {
    void handleRunLeakySample();
  };

  async function handleRunLeakySample() {
    setChecking(true);
    setError(null);
    setFixInStudio(false);
    try {
      const [{ createLeakySamplePdfFile }, { inspectDocumentFile }] = await Promise.all([
        import('../lib/sample'),
        import('../lib/leakCheck'),
      ]);
      const sampleFile = await createLeakySamplePdfFile();
      const nextReport = await inspectDocumentFile(sampleFile);
      setReport(nextReport);
      trackToolEvent('sample_tried', { tool_tab: 'leak_checker' });
      trackToolEvent('leak_check_run', { verdict: nextReport.verdict, is_sample: true });
    } catch (err) {
      setReport(null);
      setError(err instanceof Error ? err.message : 'Could not inspect sample PDF.');
    } finally {
      setChecking(false);
    }
  }

  runLeakyRef.current = () => {
    void handleRunLeakySample();
  };

  if (fixInStudio && report) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#cfe2fb] bg-white px-4 py-2.5">
          <p className="text-xs font-semibold text-slate-700">
            Fixing <span className="font-bold text-slate-950">{report.file.name}</span> inside volatile browser RAM
          </p>
          <button
            type="button"
            onClick={() => setFixInStudio(false)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] px-3 py-1.5 text-xs font-bold text-[#155ec2] hover:bg-[#e4efff]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to audit results
          </button>
        </div>

        <Suspense
          fallback={
            <div className="pop-card rounded-2xl p-6 text-xs font-semibold text-slate-600">
              Opening ReadyDoc Studio…
            </div>
          }
        >
          <Workspace
            initialFiles={[report.file]}
            initialTab={report.recommendedTab}
            initialToolMode={report.recommendedTab === 'redact' ? 'redact' : 'preview'}
            initialWatermarkEnabled={false}
            studioBadge="FIX LEAKS"
            studioHeadline="Flatten hidden text and strip metadata."
            leakNotice={
              report.verdict === 'clean'
                ? null
                : `${report.headline}: ${report.findings
                    .filter((f) => f.severity !== 'ok')
                    .map((f) => f.title)
                    .join(' · ')}`
            }
          />
        </Suspense>
      </div>
    );
  }

  const verdictBadgeClass =
    report?.verdict === 'high-risk'
      ? 'border-red-300 bg-red-50 text-red-900'
      : report?.verdict === 'warning'
        ? 'border-amber-300 bg-amber-50 text-amber-950'
        : 'border-emerald-300 bg-emerald-50 text-emerald-900';

  return (
    <div className="space-y-5">
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files) void handleFileSelect(e.dataTransfer.files);
        }}
        className="pop-card rounded-2xl p-5 sm:p-8"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/*"
          className="hidden"
          aria-label="Choose a PDF or photo to check for leaked text and metadata"
          onChange={(e) => {
            if (e.target.files) void handleFileSelect(e.target.files);
            e.target.value = '';
          }}
        />

        <div className="mb-5">
          <p className="text-xs font-semibold text-[#155ec2]">Leak Checker</p>
          <h1 className="font-display mt-1 text-2xl font-bold tracking-tight text-slate-950 sm:text-4xl">
            Check if a redacted PDF still leaks text or GPS tags.
          </h1>
          <p className="mt-2 max-w-[65ch] text-sm text-slate-600 sm:text-base">
            Inspects hidden selectable text layers, PDF overlay annotations, Author/Creator fields, and JPEG EXIF GPS headers locally in your browser. Zero files upload anywhere.
          </p>
        </div>

        <div
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-9 text-center transition-colors ${
            dragOver
              ? 'border-[#155ec2] bg-[#e2efff]'
              : 'border-[#bdd8fc] bg-[#f5f9ff] hover:border-[#55abff]'
          }`}
        >
          <div className="mb-3 rounded-xl border border-[#cfe2fb] bg-white p-3 text-[#155ec2]">
            {checking ? (
              <FileSearch className="h-5 w-5 animate-pulse" aria-hidden="true" />
            ) : (
              <FileUp className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <h2 className="font-display text-lg font-bold text-slate-950">
            {checking ? 'Inspecting file in browser memory…' : 'Drop a PDF or photo to verify'}
          </h2>
          <p className="mt-1 text-xs font-medium text-slate-600">
            Supports PDF, JPG, PNG, WebP, and HEIC. Never leaves this device.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={checking}
              onClick={() => fileInputRef.current?.click()}
              className="pop-pill-btn inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[#55abff] px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-[#70b9ff] disabled:opacity-60"
            >
              {checking ? 'Checking…' : 'Choose file'}
            </button>
            <button
              type="button"
              data-rd-sample-trigger="leak-check"
              disabled={checking}
              onClick={() => void handleRunLeakySample()}
              className="inline-flex min-h-[44px] cursor-pointer items-center rounded-xl border border-[#cfe2fb] bg-white px-4 py-2.5 text-xs font-bold text-[#155ec2] hover:bg-[#eef5ff] disabled:opacity-60"
            >
              {checking ? 'Checking sample…' : 'Test with leaky sample PDF'}
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
            {error}
          </div>
        )}
      </section>

      {report && (
        <section aria-label="Leak check results" className="pop-card space-y-4 rounded-2xl p-5 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#dcebfa] pb-4">
            <div className="space-y-1.5">
              <div className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${verdictBadgeClass}`}>
                {report.verdict === 'high-risk' ? (
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                ) : report.verdict === 'warning' ? (
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {report.verdict === 'high-risk'
                  ? 'Leaks Detected'
                  : report.verdict === 'warning'
                    ? 'Metadata Present'
                    : 'Verified Clean'}
              </div>
              <h2 className="font-display text-lg font-bold text-slate-950 sm:text-xl">
                {report.headline}
              </h2>
              <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">{report.summary}</p>
            </div>

            <div className="rounded-xl bg-[#f5f9ff] px-3 py-2 text-right text-xs">
              <div className="font-bold text-slate-900">{report.file.name}</div>
              <div className="tabular-nums text-slate-500">
                {(report.fileSizeBytes / 1024).toFixed(1)} KB · {report.kind.toUpperCase()}
              </div>
            </div>
          </div>

          <ul className="space-y-2.5">
            {report.findings.map((item, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 rounded-xl border border-[#dcebfa] bg-[#f5f9ff] p-3.5"
              >
                {item.severity === 'high' ? (
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                ) : item.severity === 'warn' ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                )}
                <div>
                  <div className="text-xs font-bold text-slate-950 sm:text-sm">{item.title}</div>
                  <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-600">
                    {item.detail}
                  </p>
                </div>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#eef5ff] p-4">
            <div className="text-xs font-medium text-slate-700">
              {report.verdict === 'clean'
                ? 'Want to watermark or shrink this file under a portal limit anyway?'
                : 'Load directly into ReadyDoc Studio in RAM to flatten pixels and wipe all metadata.'}
            </div>
            <button
              type="button"
              onClick={() => setFixInStudio(true)}
              className="pop-pill-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#55abff] px-4 py-2 text-xs font-bold text-slate-950 hover:bg-[#70b9ff] sm:text-sm"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {report.verdict === 'clean' ? 'Open in ReadyDoc Studio →' : 'Fix & Flatten Now in ReadyDoc →'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
