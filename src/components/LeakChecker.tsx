import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  FileSearch,
  FileText,
  FileUp,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { PdfPasswordRequiredError, type LeakCheckReport } from '../lib/leakCheck';
import { SessionRamVault } from '../lib/ramVault';
import { trackToolEvent } from '../lib/analytics';
import { RedactionXrayDemo } from './RedactionXrayDemo';
import type { DocumentPage } from '../lib/types';
import { COMMON_COPY } from '../copy/common';
import { LEAK_CHECKER_COPY } from '../copy/leakChecker';

const Workspace = lazy(() => import('./Workspace').then((m) => ({ default: m.Workspace })));

function SafeSecurityGraphic({ strongPassword }: { strongPassword: boolean }) {
  return (
    <div className="flex shrink-0 items-center gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2 shadow-sm">
      <svg
        width="44"
        height="44"
        viewBox="0 0 48 48"
        fill="none"
        role="img"
        aria-label={strongPassword ? LEAK_CHECKER_COPY.shield.encryptedLabel : LEAK_CHECKER_COPY.shield.label}
      >
        <path
          d="M24 4L8 10.5V22.5C8 33.2 14.9 42.1 24 45C33.1 42.1 40 33.2 40 22.5V10.5L24 4Z"
          fill="#ECFDF5"
          stroke="#059669"
          strokeWidth="2.5"
        />
        {strongPassword ? (
          <>
            <rect x="17" y="21" width="14" height="11" rx="2.5" fill="#059669" />
            <path
              d="M20 21V17.5C20 15.3 21.8 13.5 24 13.5C26.2 13.5 28 15.3 28 17.5V21"
              stroke="#059669"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle cx="24" cy="26.5" r="1.6" fill="#FFFFFF" />
          </>
        ) : (
          <path
            d="M16.5 24.5L21.5 29.5L32 19"
            stroke="#059669"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
      <div className="text-left">
        <div className="text-[11px] font-extrabold tracking-tight text-emerald-900">
          {strongPassword ? LEAK_CHECKER_COPY.shield.encrypted : LEAK_CHECKER_COPY.shield.safe}
        </div>
        <div className="text-[10px] font-semibold text-emerald-700">
          {strongPassword ? LEAK_CHECKER_COPY.shield.bypassBlocked : LEAK_CHECKER_COPY.shield.noLeaks}
        </div>
      </div>
    </div>
  );
}

export function LeakChecker() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const runLeakyRef = useRef<() => void>(() => {});
  const handleFileSelectRef = useRef<(fileList: FileList | File[]) => Promise<void>>(async () => {});
  const ramVaultRef = useRef<SessionRamVault>(new SessionRamVault());
  const [checking, setChecking] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<LeakCheckReport | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [isSampleReport, setIsSampleReport] = useState(false);
  const [fixInStudio, setFixInStudio] = useState(false);
  const [lockedFilePrompt, setLockedFilePrompt] = useState<{
    file: File;
    incorrect: boolean;
  } | null>(null);
  const [unlockPasswordInput, setUnlockPasswordInput] = useState('');
  const [showUnlockPassword, setShowUnlockPassword] = useState(false);

  const getInitialPassword = useCallback(
    (blob: Blob) => ramVaultRef.current.getPassword(blob),
    []
  );

  useEffect(() => {
    const win = window as Window & {
      __rdLeakHydrated?: boolean;
      __rdPendingSample?: string | null;
      __rdPendingFiles?: { target: string; files: File[] } | null;
    };
    win.__rdLeakHydrated = true;
    const pendingFiles = win.__rdPendingFiles;
    if (pendingFiles?.target === 'leak-check' && pendingFiles.files.length > 0) {
      win.__rdPendingFiles = null;
      win.__rdPendingSample = null;
      void handleFileSelectRef.current(pendingFiles.files);
    } else if (win.__rdPendingSample === 'leak-check') {
      win.__rdPendingSample = null;
      runLeakyRef.current();
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let localUrl: string | null = null;
    if (!report) {
      setPreviewUrl(null);
      setPreviewLoading(false);
      return;
    }

    async function renderPreview(target: LeakCheckReport) {
      setPreviewLoading(true);
      setPreviewUrl(null);
      let canvasToPurge: import('../lib/types').CanvasLike | null = null;
      let purgeCanvasFn: ((canvas: import('../lib/types').CanvasLike) => void) | null = null;
      try {
        const [{ decodePageSourceToCanvas }, { browserCanvasFactory, canvasToBlob, purgeCanvas }] =
          await Promise.all([import('../lib/ingest'), import('../lib/canvasLifecycle')]);
        purgeCanvasFn = purgeCanvas;
        const pw =
          target.kind === 'pdf'
            ? await ramVaultRef.current.getPassword(target.file)
            : undefined;
        const pageDescriptor: DocumentPage = {
          id: `leak-preview-${target.file.name}`,
          sourceName: target.file.name,
          sourceType: target.kind === 'pdf' ? 'pdf' : 'image',
          sourceBlob: target.file,
          thumbnailUrl: '',
          ...(target.kind === 'pdf' ? { pdfPageNumber: 1 } : {}),
          width: 480,
          height: 480,
          prep: { rotation: 0, crop: null },
          redactions: [],
          applyWatermark: false,
        };
        const canvas = await decodePageSourceToCanvas(
          pageDescriptor,
          480,
          browserCanvasFactory,
          undefined,
          pw
        );
        canvasToPurge = canvas;
        if (cancelled) {
          purgeCanvas(canvas);
          canvasToPurge = null;
          return;
        }
        const previewMime = target.kind === 'pdf' ? 'image/jpeg' : 'image/png';
        const blob = await canvasToBlob(canvas, previewMime, previewMime === 'image/png' ? 1 : 0.85);
        purgeCanvas(canvas);
        canvasToPurge = null;
        if (cancelled) return;
        localUrl = URL.createObjectURL(blob);
        setPreviewUrl(localUrl);
      } catch {
        if (!cancelled) setPreviewUrl(null);
      } finally {
        if (canvasToPurge && purgeCanvasFn) {
          purgeCanvasFn(canvasToPurge);
        }
        if (!cancelled) setPreviewLoading(false);
      }
    }

    void renderPreview(report);
    return () => {
      cancelled = true;
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [report]);

  async function runInspection(file: File, password?: string) {
    setChecking(true);
    setError(null);
    setFixInStudio(false);
    try {
      const { inspectDocumentFile } = await import('../lib/leakCheck');
      let crackedByProbe = false;
      const nextReport = await inspectDocumentFile(file, {
        ...(password !== undefined ? { password } : {}),
        onTrivialPasswordCracked: async (crackedPw) => {
          crackedByProbe = true;
          await ramVaultRef.current.setPassword(file, crackedPw);
        },
      });
      if (password !== undefined && password.length > 0) {
        await ramVaultRef.current.setPassword(file, password);
      } else if (!crackedByProbe) {
        ramVaultRef.current.deletePassword(file);
      }
      setLockedFilePrompt(null);
      setUnlockPasswordInput('');
      setReport(nextReport);
      setIsSampleReport(false);
      trackToolEvent('leak_check_run', { verdict: nextReport.verdict, is_sample: false });
    } catch (err) {
      setReport(null);
      if (
        err instanceof PdfPasswordRequiredError ||
        (err instanceof Error && err.message.toLowerCase().includes('password'))
      ) {
        setLockedFilePrompt({
          file,
          incorrect:
            (err instanceof PdfPasswordRequiredError && err.reason === 'incorrect-password') ||
            password !== undefined,
        });
      } else {
        setLockedFilePrompt(null);
        setError(err instanceof Error ? err.message : LEAK_CHECKER_COPY.errors.file);
      }
    } finally {
      setChecking(false);
    }
  }

  async function handleFileSelect(fileList: FileList | File[]) {
    const first = Array.from(fileList)[0];
    if (!first) return;
    setUnlockPasswordInput('');
    setLockedFilePrompt(null);
    ramVaultRef.current.clearAll();
    await runInspection(first);
  }
  handleFileSelectRef.current = handleFileSelect;

  async function handleRunLeakySample() {
    setChecking(true);
    setError(null);
    setFixInStudio(false);
    setLockedFilePrompt(null);
    ramVaultRef.current.clearAll();
    try {
      const [{ createLeakySamplePdfFile }, { inspectDocumentFile }] = await Promise.all([
        import('../lib/sample'),
        import('../lib/leakCheck'),
      ]);
      const sampleFile = await createLeakySamplePdfFile();
      const nextReport = await inspectDocumentFile(sampleFile);
      setReport(nextReport);
      setIsSampleReport(true);
      trackToolEvent('sample_tried', { tool_tab: 'leak_checker' });
      trackToolEvent('leak_check_run', { verdict: nextReport.verdict, is_sample: true });
    } catch (err) {
      setReport(null);
      setError(err instanceof Error ? err.message : LEAK_CHECKER_COPY.errors.sample);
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
            {LEAK_CHECKER_COPY.fix.fixing} <span className="font-bold text-slate-950">{report.file.name}</span> {LEAK_CHECKER_COPY.fix.inRam}
          </p>
          <button
            type="button"
            onClick={() => setFixInStudio(false)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] px-3 py-1.5 text-xs font-bold text-[#155ec2] hover:bg-[#e4efff]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {LEAK_CHECKER_COPY.fix.back}
          </button>
        </div>

        <Suspense
          fallback={
            <div className="pop-card rounded-2xl p-6 text-xs font-semibold text-slate-600">
              {LEAK_CHECKER_COPY.fix.opening}
            </div>
          }
        >
          <Workspace
            initialFiles={[report.file]}
            getInitialPassword={getInitialPassword}
            initialTab={report.recommendedTab}
            initialToolMode={report.recommendedTab === 'redact' ? 'redact' : 'preview'}
            initialPdfPasswordEnabled={Boolean(report.canOpenWithoutPassword)}
            initialWatermarkEnabled={false}
            studioBadge={LEAK_CHECKER_COPY.fix.badge}
            studioHeadline={LEAK_CHECKER_COPY.fix.headline}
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
        data-rd-dropzone="leak-check"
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
          data-rd-file-input="leak-check"
          accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/*"
          className="hidden"
          aria-label={LEAK_CHECKER_COPY.intake.choose}
          onChange={(e) => {
            if (e.target.files) void handleFileSelect(e.target.files);
            e.target.value = '';
          }}
        />

        <div className="mb-5">
          <p className="text-xs font-semibold text-[#155ec2]">{LEAK_CHECKER_COPY.intake.name}</p>
          <h1 className="font-display mt-1 text-2xl font-bold tracking-tight text-slate-950 sm:text-4xl">
            {LEAK_CHECKER_COPY.intake.headline}
          </h1>
          <p className="mt-2 max-w-[65ch] text-sm text-slate-600 sm:text-base">
            {LEAK_CHECKER_COPY.intake.intro}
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
            {checking ? LEAK_CHECKER_COPY.intake.inspecting : LEAK_CHECKER_COPY.intake.drop}
          </h2>
          <p className="mt-1 text-xs font-medium text-slate-600">
            {LEAK_CHECKER_COPY.intake.supports}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={checking}
              onClick={() => fileInputRef.current?.click()}
              className="pop-pill-btn inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[#55abff] px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-[#70b9ff] disabled:opacity-60"
            >
              {checking ? LEAK_CHECKER_COPY.intake.checking : LEAK_CHECKER_COPY.intake.chooseFile}
            </button>
            <button
              type="button"
              data-rd-sample-trigger="leak-check"
              disabled={checking}
              onClick={() => void handleRunLeakySample()}
              className="inline-flex min-h-[44px] cursor-pointer items-center rounded-xl border border-[#cfe2fb] bg-white px-4 py-2.5 text-xs font-bold text-[#155ec2] hover:bg-[#eef5ff] disabled:opacity-60"
            >
              {checking ? LEAK_CHECKER_COPY.intake.checkingSample : LEAK_CHECKER_COPY.intake.trySample}
            </button>
          </div>
        </div>

        {lockedFilePrompt && (
          <form
            aria-label={LEAK_CHECKER_COPY.password.dialog}
            onSubmit={(e) => {
              e.preventDefault();
              void runInspection(lockedFilePrompt.file, unlockPasswordInput);
            }}
            className="mt-4 space-y-2.5 rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] p-4"
          >
            <div className="flex items-start gap-2">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#155ec2]" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-slate-950">
                  {LEAK_CHECKER_COPY.password.requiredFor(lockedFilePrompt.file.name)}
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  {lockedFilePrompt.incorrect
                    ? LEAK_CHECKER_COPY.password.rejected
                    : LEAK_CHECKER_COPY.password.help}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-[200px] flex-1 items-center gap-1.5">
                <input
                  type={showUnlockPassword ? 'text' : 'password'}
                  aria-label={LEAK_CHECKER_COPY.password.label}
                  autoComplete="new-password"
                  value={unlockPasswordInput}
                  onChange={(e) => setUnlockPasswordInput(e.target.value)}
                  placeholder={LEAK_CHECKER_COPY.password.placeholder}
                  className="min-w-0 flex-1 rounded-xl border border-[#cfe2fb] bg-white px-3 py-2 text-xs font-medium text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowUnlockPassword((s) => !s)}
                  aria-label={showUnlockPassword ? COMMON_COPY.password.hide : COMMON_COPY.password.show}
                  className="inline-flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded-xl border border-[#cfe2fb] bg-white text-slate-600 hover:bg-[#eef5ff]"
                >
                  {showUnlockPassword ? (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
              <button
                type="submit"
                disabled={checking || unlockPasswordInput.length === 0}
                className="pop-pill-btn cursor-pointer rounded-xl bg-[#55abff] px-4 py-2 text-xs font-bold text-slate-950 hover:bg-[#70b9ff] disabled:opacity-60"
              >
                {checking ? LEAK_CHECKER_COPY.password.unlocking : LEAK_CHECKER_COPY.password.unlock}
              </button>
            </div>
          </form>
        )}

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
            {error}
          </div>
        )}

        {!report && (
          <RedactionXrayDemo
            onTrySample={() => {
              if (!checking) void handleRunLeakySample();
            }}
          />
        )}
      </section>

      {report && (
        <section aria-label={LEAK_CHECKER_COPY.result.label} className="pop-card space-y-4 rounded-2xl p-5 sm:p-7">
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
                  ? LEAK_CHECKER_COPY.result.leaks
                  : report.verdict === 'warning'
                    ? LEAK_CHECKER_COPY.result.metadata
                    : LEAK_CHECKER_COPY.result.clean}
              </div>
              <h2 className="font-display text-lg font-bold text-slate-950 sm:text-xl">
                {report.headline}
              </h2>
              <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">{report.summary}</p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {report.verdict === 'clean' && (
                <SafeSecurityGraphic
                  strongPassword={report.securityStatus === 'strong-password'}
                />
              )}
              <div className="rounded-xl bg-[#f5f9ff] px-3 py-2 text-right text-xs">
                <div className="font-bold text-slate-900">{report.file.name}</div>
                <div className="tabular-nums text-slate-500">
                  {LEAK_CHECKER_COPY.result.fileInfo((report.fileSizeBytes / 1024).toFixed(1), report.kind.toUpperCase())}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-[#dcebfa] bg-[#f8fbff] p-3.5 sm:flex-row sm:items-center">
            <div className="flex h-36 w-full shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white sm:h-32 sm:w-44">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={LEAK_CHECKER_COPY.result.previewAlt(report.file.name)}
                  className="h-full w-full object-contain"
                />
              ) : previewLoading ? (
                <span className="text-[11px] font-semibold text-[#155ec2]">{LEAK_CHECKER_COPY.result.rendering}</span>
              ) : (
                <div className="flex flex-col items-center gap-1 text-slate-400">
                  <FileText className="h-6 w-6" aria-hidden="true" />
                  <span className="text-[10px] font-semibold">{LEAK_CHECKER_COPY.result.noPreview}</span>
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1 text-xs">
              <div className="font-bold text-slate-950">
                {report.kind === 'pdf' ? LEAK_CHECKER_COPY.result.pagePreview : LEAK_CHECKER_COPY.result.imagePreview}
              </div>
              <p className="leading-relaxed text-slate-600">
                {isSampleReport
                  ? LEAK_CHECKER_COPY.result.sampleNote
                  : report.kind === 'pdf'
                    ? LEAK_CHECKER_COPY.result.pdfNote
                    : LEAK_CHECKER_COPY.result.imageNote}
              </p>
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
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-950 sm:text-sm">{item.title}</div>
                  <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-600">
                    {item.detail}
                  </p>
                  {report.canOpenWithoutPassword &&
                    item.severity === 'high' &&
                    (item.allowOpenWithoutPassword || /bypass|trivial|cracked|stripped/i.test(item.title)) && (
                      <div className="mt-2.5">
                        <button
                          type="button"
                          onClick={() => setFixInStudio(true)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-900 hover:bg-red-50"
                        >
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                          {LEAK_CHECKER_COPY.result.openWithoutPassword}
                        </button>
                      </div>
                    )}
                </div>
              </li>
            ))}
          </ul>

          {report.verdict === 'clean' &&
            report.verifiedProtections &&
            report.verifiedProtections.length > 0 && (
              <div
                aria-label={LEAK_CHECKER_COPY.result.protections}
                className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4"
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                  <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  <span>{LEAK_CHECKER_COPY.result.safeAgainst}</span>
                </div>
                <ul className="space-y-1.5">
                  {report.verifiedProtections.map((prot, idx) => (
                    <li key={idx} className="text-xs text-emerald-950">
                      <span className="font-bold">{prot.method}:</span>{' '}
                      <span className="text-emerald-800">{prot.detail}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#eef5ff] p-4">
            <div className="text-xs font-medium text-slate-700">
              {report.verdict === 'clean'
                ? LEAK_CHECKER_COPY.result.studioTitle
                : LEAK_CHECKER_COPY.result.studioHelp}
            </div>
            <button
              type="button"
              onClick={() => setFixInStudio(true)}
              className="pop-pill-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#55abff] px-4 py-2 text-xs font-bold text-slate-950 hover:bg-[#70b9ff] sm:text-sm"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {report.verdict === 'clean' ? LEAK_CHECKER_COPY.result.openStudio : LEAK_CHECKER_COPY.result.fixNow}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
