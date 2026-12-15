import { useCallback, useEffect, useRef, useState } from 'react';
import { FileCheck2, FileUp, ShieldCheck, Sparkles } from 'lucide-react';
import type {
  DocumentPage,
  ExportFormat,
  NormalizedRect,
  RedactionMode,
  WatermarkLayer,
} from '../lib/types';
import { exportDocumentPack } from '../lib/exporter';
import { rotateStep } from '../lib/geometry';
import {
  ingestFiles,
  LARGE_BATCH_BYTES_THRESHOLD,
  LARGE_BATCH_PAGE_THRESHOLD,
} from '../lib/ingest';
import { createLayerId, formatDefaultDate, WATERMARK_PRESETS } from '../lib/presets';
import { createSampleMockIdPage } from '../lib/sample';
import { InspectorPanel, type InspectorTab } from './InspectorPanel';
import { PageStrip } from './PageStrip';
import { StageCanvas, type StageToolMode } from './StageCanvas';

export function Workspace() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pages, setPages] = useState<DocumentPage[]>([]);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [layers, setLayers] = useState<WatermarkLayer[]>(() =>
    WATERMARK_PRESETS[0].buildLayers(formatDefaultDate())
  );
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<InspectorTab>('watermark');
  const [toolMode, setToolMode] = useState<StageToolMode>('preview');
  const [activeRedactionMode, setActiveRedactionMode] = useState<RedactionMode>('solid-black');
  const [selectedRedactionId, setSelectedRedactionId] = useState<string | null>(null);

  const [exportFormat, setExportFormat] = useState<ExportFormat>('pdf');
  const [targetBytes, setTargetBytes] = useState<number | null>(1_000_000);
  const [customTargetKb, setCustomTargetKb] = useState<string>('');
  const [baseFilename, setBaseFilename] = useState<string>('readydoc-pack');

  const [ingesting, setIngesting] = useState<boolean>(false);
  const [ingestMessage, setIngestMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [dragOver, setDragOver] = useState<boolean>(false);
  const [pendingLargeFiles, setPendingLargeFiles] = useState<File[] | null>(null);

  const [exporting, setExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [lastExportSummary, setLastExportSummary] = useState<{
    filename: string;
    totalBytes: number;
    lowRes: boolean;
  } | null>(null);
  const [lastRenderMs, setLastRenderMs] = useState<number | null>(null);

  const activePage = pages.find((p) => p.id === activePageId) ?? pages[0] ?? null;

  // Revoke all thumbnail ObjectURLs on unmount
  const pagesRef = useRef<DocumentPage[]>(pages);
  pagesRef.current = pages;
  useEffect(() => {
    return () => {
      for (const p of pagesRef.current) {
        if (p.thumbnailUrl) URL.revokeObjectURL(p.thumbnailUrl);
      }
    };
  }, []);

  const handleFilesConfirmed = useCallback(async (files: File[]) => {
    setIngesting(true);
    setErrors([]);
    setIngestMessage('Checking file headers…');
    try {
      const result = await ingestFiles(files, (msg) => setIngestMessage(msg));
      if (result.errors.length > 0) {
        setErrors(result.errors);
      }
      if (result.pages.length > 0) {
        setPages((prev) => {
          const next = [...prev, ...result.pages];
          return next;
        });
        setActivePageId((current) => current ?? result.pages[0].id);
      }
    } finally {
      setIngesting(false);
      setIngestMessage(null);
      setPendingLargeFiles(null);
    }
  }, []);

  const handleIncomingFiles = useCallback(
    (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;
      const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
      if (
        totalBytes > LARGE_BATCH_BYTES_THRESHOLD ||
        pages.length + files.length > LARGE_BATCH_PAGE_THRESHOLD
      ) {
        setPendingLargeFiles(files);
        return;
      }
      void handleFilesConfirmed(files);
    },
    [handleFilesConfirmed, pages.length]
  );

  async function handleLoadSample() {
    setErrors([]);
    const sample = await createSampleMockIdPage();
    setPages((prev) => [...prev, sample]);
    setActivePageId(sample.id);
    setBaseFilename('sample-id-protected');
  }

  function handleDeletePage(id: string) {
    setPages((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target?.thumbnailUrl) URL.revokeObjectURL(target.thumbnailUrl);
      const next = prev.filter((p) => p.id !== id);
      if (activePageId === id) {
        setActivePageId(next[0]?.id ?? null);
      }
      return next;
    });
  }

  function handleMovePage(id: string, dir: -1 | 1) {
    setPages((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      if (idx === -1) return prev;
      const swap = idx + dir;
      if (swap < 0 || swap >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(swap, 0, item);
      return copy;
    });
  }

  function updateActivePage(updater: (page: DocumentPage) => DocumentPage) {
    if (!activePage) return;
    setPages((prev) => prev.map((p) => (p.id === activePage.id ? updater(p) : p)));
  }

  function handleApplyPreset(presetId: string) {
    const preset = WATERMARK_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const nextLayers = preset.buildLayers(formatDefaultDate());
    setLayers(nextLayers);
    setActiveLayerId(nextLayers[0]?.id ?? null);
  }

  function handleAddLayer() {
    const newLayer: WatermarkLayer = {
      id: createLayerId('layer'),
      name: 'Custom Layer',
      enabled: true,
      style: 'palang',
      text: 'CONFIDENTIAL COPY',
      recipient: '',
      dateText: formatDefaultDate(),
      includeDate: true,
      fontSize: 22,
      color: '#1d4ed8',
      opacity: 0.45,
      angle: -38,
      spacing: 2.1,
      lineWidth: 3,
      bandGap: 60,
      palangSpan: 'corner',
    };
    setLayers((prev) => [...prev, newLayer]);
    setActiveLayerId(newLayer.id);
  }

  function handleDuplicateLayer(id: string) {
    const src = layers.find((l) => l.id === id);
    if (!src) return;
    const copy: WatermarkLayer = {
      ...src,
      id: createLayerId('copy'),
      name: `${src.name} Copy`,
    };
    setLayers((prev) => [...prev, copy]);
    setActiveLayerId(copy.id);
  }

  async function handleExport() {
    if (pages.length === 0) return;
    setExporting(true);
    setExportProgress('Preparing flattened export…');
    setErrors([]);
    try {
      const artifact = await exportDocumentPack(
        pages,
        layers,
        {
          format: exportFormat,
          imageMime: exportFormat === 'png' ? 'image/png' : 'image/jpeg',
          targetBytes,
          baseFilename,
        },
        (current, total, notice) => {
          setExportProgress(
            notice ?? `Processing page ${current} of ${total} locally…`
          );
        }
      );

      const url = URL.createObjectURL(artifact.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = artifact.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);

      setLastExportSummary({
        filename: artifact.filename,
        totalBytes: artifact.totalBytes,
        lowRes: artifact.lowResolutionWarning,
      });
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Export failed.']);
    } finally {
      setExporting(false);
      setExportProgress(null);
    }
  }

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".jpg,.jpeg,.png,.webp,.heic,.heif,.pdf,image/*,application/pdf"
        className="hidden"
        aria-label="Upload documents from your device"
        onChange={(e) => {
          if (e.target.files) handleIncomingFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Trust & Timing Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs text-emerald-950">
        <div className="flex items-center gap-2 font-medium">
          <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <span>Files never leave your device — 100% browser-local processing</span>
        </div>
        <div className="tabular-nums flex items-center gap-3 text-[11px] text-emerald-900">
          {lastRenderMs !== null && <span>Preview: {lastRenderMs} ms</span>}
          <span>0 bytes uploaded</span>
        </div>
      </div>

      {/* Inline Errors */}
      {errors.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900"
        >
          <ul className="list-disc space-y-1 pl-4">
            {errors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Large-Batch Confirmation Guard */}
      {pendingLargeFiles && (
        <div
          role="region"
          aria-label="Large batch confirmation"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <p>
            This batch is large ({pendingLargeFiles.length} files). ReadyDoc streams pages one at a
            time to protect device memory. Continue?
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleFilesConfirmed(pendingLargeFiles)}
              className="rounded-lg bg-amber-900 px-3 py-1.5 font-semibold text-white hover:bg-amber-950"
            >
              Load Batch
            </button>
            <button
              type="button"
              onClick={() => setPendingLargeFiles(null)}
              className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-medium text-amber-950 hover:bg-amber-100"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Empty Dropzone or Active Workspace */}
      {pages.length === 0 ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (e.dataTransfer.files) handleIncomingFiles(e.dataTransfer.files);
          }}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-colors ${
            dragOver
              ? 'border-blue-600 bg-blue-50/70'
              : 'border-slate-300 bg-white hover:border-slate-400'
          }`}
        >
          <div className="mb-3 rounded-full bg-slate-100 p-3 text-slate-700">
            <FileUp className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">
            Drop IDs, photos, or multi-page PDFs
          </h2>
          <p className="mt-1 max-w-md text-sm text-slate-600">
            Supports JPG, PNG, WebP, iPhone HEIC, and PDF. Watermark, redact, crop, and shrink
            under 1 MB without uploading a single byte.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={ingesting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
            >
              <FileCheck2 className="h-4 w-4" aria-hidden="true" />
              {ingesting ? ingestMessage ?? 'Loading…' : 'Choose Files'}
            </button>

            <button
              type="button"
              disabled={ingesting}
              onClick={() => void handleLoadSample()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50"
            >
              <Sparkles className="h-4 w-4 text-blue-700" aria-hidden="true" />
              Try with Sample Mock ID
            </button>
          </div>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (e.dataTransfer.files) handleIncomingFiles(e.dataTransfer.files);
          }}
          className="space-y-4"
        >
          <PageStrip
            pages={pages}
            activeId={activePage?.id ?? null}
            onSelect={(id) => {
              setActivePageId(id);
              setSelectedRedactionId(null);
            }}
            onMove={handleMovePage}
            onDelete={handleDeletePage}
            onToggleWatermark={(id) =>
              setPages((prev) =>
                prev.map((p) => (p.id === id ? { ...p, applyWatermark: !p.applyWatermark } : p))
              )
            }
            onAddMore={() => fileInputRef.current?.click()}
          />

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
            {activePage && (
              <StageCanvas
                page={activePage}
                layers={layers}
                toolMode={toolMode}
                activeRedactionMode={activeRedactionMode}
                selectedRedactionId={selectedRedactionId}
                onSelectRedaction={setSelectedRedactionId}
                onAddRedaction={(box) =>
                  updateActivePage((p) => ({ ...p, redactions: [...p.redactions, box] }))
                }
                onUpdateRedaction={(id, patch) =>
                  updateActivePage((p) => ({
                    ...p,
                    redactions: p.redactions.map((b) => (b.id === id ? { ...b, ...patch } : b)),
                  }))
                }
                onDeleteRedaction={(id) => {
                  updateActivePage((p) => ({
                    ...p,
                    redactions: p.redactions.filter((b) => b.id !== id),
                  }));
                  if (selectedRedactionId === id) setSelectedRedactionId(null);
                }}
                onApplyCrop={(crop: NormalizedRect | null) =>
                  updateActivePage((p) => ({ ...p, prep: { ...p.prep, crop } }))
                }
                onExitCrop={() => setToolMode(activeTab === 'redact' ? 'redact' : 'preview')}
                onRenderTiming={setLastRenderMs}
              />
            )}

            <InspectorPanel
              activeTab={activeTab}
              onTabChange={setActiveTab}
              layers={layers}
              activeLayerId={activeLayerId}
              onSelectLayer={setActiveLayerId}
              onApplyPreset={handleApplyPreset}
              onAddLayer={handleAddLayer}
              onDuplicateLayer={handleDuplicateLayer}
              onDeleteLayer={(id) => {
                setLayers((prev) => {
                  const next = prev.filter((l) => l.id !== id);
                  if (activeLayerId === id) setActiveLayerId(next[0]?.id ?? null);
                  return next;
                });
              }}
              onUpdateLayer={(id, patch) =>
                setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)))
              }
              activePage={activePage}
              toolMode={toolMode}
              onToolModeChange={setToolMode}
              activeRedactionMode={activeRedactionMode}
              onRedactionModeChange={setActiveRedactionMode}
              onRotatePage={(delta) =>
                updateActivePage((p) => ({
                  ...p,
                  prep: { ...p.prep, rotation: rotateStep(p.prep.rotation, delta) },
                }))
              }
              onClearPageRedactions={() => {
                updateActivePage((p) => ({ ...p, redactions: [] }));
                setSelectedRedactionId(null);
              }}
              exportFormat={exportFormat}
              onExportFormatChange={setExportFormat}
              targetBytes={targetBytes}
              onTargetBytesChange={setTargetBytes}
              customTargetKb={customTargetKb}
              onCustomTargetKbChange={setCustomTargetKb}
              baseFilename={baseFilename}
              onBaseFilenameChange={setBaseFilename}
              exporting={exporting}
              exportProgress={exportProgress}
              lastExportSummary={lastExportSummary}
              onExport={() => void handleExport()}
              pageCount={pages.length}
            />
          </div>
        </div>
      )}
    </div>
  );
}
