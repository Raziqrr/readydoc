import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Crop,
  Download,
  EyeOff,
  FileUp,
  Layers,
  Sparkles,
} from 'lucide-react';
import type {
  DocumentPage,
  ExportFormat,
  NormalizedRect,
  RedactionMode,
  WatermarkLayer,
  WatermarkStyle,
} from '../lib/types';
import { exportDocumentPack } from '../lib/exporter';
import { rotateStep } from '../lib/geometry';
import {
  ingestFiles,
  LARGE_BATCH_BYTES_THRESHOLD,
  LARGE_BATCH_PAGE_THRESHOLD,
} from '../lib/ingest';
import {
  buildLayerForStyle,
  formatDefaultDate,
  WATERMARK_TYPES,
} from '../lib/presets';
import { createSampleMockIdPage } from '../lib/sample';
import { InspectorPanel, type InspectorTab } from './InspectorPanel';
import { PageStrip } from './PageStrip';
import { StageCanvas, type StageToolMode } from './StageCanvas';

function deriveBaseName(sourceName: string): string {
  const clean = sourceName.trim().replace(/\.[^.]+$/, '');
  return clean ? `${clean}-readydoc` : 'document-readydoc';
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function Workspace() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pages, setPages] = useState<DocumentPage[]>([]);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [layers, setLayers] = useState<WatermarkLayer[]>(() => [
    buildLayerForStyle('palang', formatDefaultDate()),
  ]);
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<InspectorTab>('watermark');
  const [toolMode, setToolMode] = useState<StageToolMode>('preview');
  const [activeRedactionMode, setActiveRedactionMode] = useState<RedactionMode>('solid-black');
  const [activeRedactionColor, setActiveRedactionColor] = useState<string>('#000000');
  const [selectedRedactionId, setSelectedRedactionId] = useState<string | null>(null);

  const [exportFormat, setExportFormat] = useState<ExportFormat>('pdf');
  const [targetBytes, setTargetBytes] = useState<number | null>(1_000_000);
  const [baseFilename, setBaseFilename] = useState<string>('document-readydoc');
  const [filenameTouched, setFilenameTouched] = useState<boolean>(false);

  const [ingesting, setIngesting] = useState<boolean>(false);
  const [ingestMessage, setIngestMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [dragOver, setDragOver] = useState<boolean>(false);
  const [pendingLargeFiles, setPendingLargeFiles] = useState<File[] | null>(null);

  const [exporting, setExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [lastExportSummary, setLastExportSummary] = useState<{
    filename: string;
    fileCount: number;
    totalBytes: number;
    lowRes: boolean;
  } | null>(null);

  const activeIndex = Math.max(
    0,
    activePageId ? pages.findIndex((p) => p.id === activePageId) : 0
  );
  const activePage = pages[activeIndex] ?? null;

  const pagesRef = useRef<DocumentPage[]>(pages);
  pagesRef.current = pages;
  useEffect(() => {
    return () => {
      for (const p of pagesRef.current) {
        if (p.thumbnailUrl) URL.revokeObjectURL(p.thumbnailUrl);
      }
    };
  }, []);

  function handleResetToHome() {
    for (const p of pages) {
      if (p.thumbnailUrl) URL.revokeObjectURL(p.thumbnailUrl);
    }
    setPages([]);
    setActivePageId(null);
    setSelectedRedactionId(null);
    setLastExportSummary(null);
    setErrors([]);
    setFilenameTouched(false);
    setBaseFilename('document-readydoc');
    setActiveTab('watermark');
    setToolMode('preview');
  }

  const handleFilesConfirmed = useCallback(
    async (files: File[]) => {
      setIngesting(true);
      setErrors([]);
      setIngestMessage('Opening files…');
      try {
        const result = await ingestFiles(files, (msg) => setIngestMessage(msg));
        if (result.errors.length > 0) setErrors(result.errors);
        if (result.pages.length > 0) {
          if (pagesRef.current.length === 0 && !filenameTouched) {
            setBaseFilename(deriveBaseName(files[0].name));
          }
          setPages((prev) => [...prev, ...result.pages]);
          setActivePageId((current) => current ?? result.pages[0].id);
        }
      } finally {
        setIngesting(false);
        setIngestMessage(null);
        setPendingLargeFiles(null);
      }
    },
    [filenameTouched]
  );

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
    setIngesting(true);
    setIngestMessage('Loading sample…');
    try {
      const sample = await createSampleMockIdPage();
      if (pages.length === 0 && !filenameTouched) {
        setBaseFilename(deriveBaseName(sample.sourceName));
      }
      setPages((prev) => [...prev, sample]);
      setActivePageId(sample.id);
    } finally {
      setIngesting(false);
      setIngestMessage(null);
    }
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

  function handleAddLayerOfType(style: WatermarkStyle) {
    const layer = buildLayerForStyle(style, formatDefaultDate());
    setLayers((prev) => [...prev, layer]);
    setActiveLayerId(layer.id);
  }

  function handleDuplicateLayer(id: string) {
    const src = layers.find((l) => l.id === id);
    if (!src) return;
    const copy: WatermarkLayer = {
      ...src,
      id: `${src.id}-copy-${Math.random().toString(36).slice(2, 6)}`,
      name: `${src.name} Copy`,
    };
    setLayers((prev) => [...prev, copy]);
    setActiveLayerId(copy.id);
  }

  async function handleExport() {
    if (pages.length === 0) return;
    setExporting(true);
    setExportProgress('Preparing files in browser…');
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
          setExportProgress(notice ?? `Processing ${current}/${total} in browser…`);
        }
      );

      if (artifact.extraFiles && artifact.extraFiles.length > 0) {
        artifact.extraFiles.forEach((f, idx) => {
          setTimeout(() => triggerBlobDownload(f.blob, f.filename), idx * 180);
        });
      } else {
        triggerBlobDownload(artifact.blob, artifact.filename);
      }

      setLastExportSummary({
        filename: artifact.filename,
        fileCount: artifact.extraFiles?.length ?? 1,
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

  const activeSizeLabel =
    targetBytes === null
      ? 'Original'
      : targetBytes >= 1_000_000
        ? `< ${(targetBytes / 1_000_000).toFixed(targetBytes % 1_000_000 === 0 ? 0 : 1)} MB`
        : `< ${Math.round(targetBytes / 1024)} KB`;

  const primaryType = layers[0]?.style ?? 'palang';

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".jpg,.jpeg,.png,.webp,.heic,.heif,.pdf,image/*,application/pdf"
        className="hidden"
        aria-label="Choose documents"
        onChange={(e) => {
          if (e.target.files) handleIncomingFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {errors.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900"
        >
          <ul className="list-disc space-y-1 break-words pl-4">
            {errors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {pendingLargeFiles && (
        <div
          role="region"
          aria-label="Large batch confirmation"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <p>Large batch ({pendingLargeFiles.length} files). Load one page at a time?</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleFilesConfirmed(pendingLargeFiles)}
              className="cursor-pointer rounded-lg bg-amber-900 px-3 py-1.5 font-semibold text-white"
            >
              Continue
            </button>
            <button
              type="button"
              onClick={() => setPendingLargeFiles(null)}
              className="cursor-pointer rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-medium"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {pages.length === 0 ? (
        /* Pop-Collectible Sky Studio Intake */
        <section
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
          className="rd-enter pop-card rounded-3xl p-5 sm:p-8"
        >
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="inline-block rounded-full border border-slate-900 bg-[#55abff] px-3 py-0.5 text-[11px] font-bold text-slate-950">
                STUDIO
              </span>
              <h1 className="font-display mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-4xl">
                Prepare documents before sharing.
              </h1>
            </div>

            {ingesting && ingestMessage && (
              <div className="rounded-xl border border-[#3898ff] bg-[#eef6ff] px-3 py-1.5 text-xs font-semibold text-[#1d76e8]">
                {ingestMessage}
              </div>
            )}
          </div>

          <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {WATERMARK_TYPES.map((wt, i) => {
              const selected = primaryType === wt.style;
              return (
                <button
                  key={wt.style}
                  type="button"
                  onClick={() => {
                    const next = buildLayerForStyle(wt.style, formatDefaultDate());
                    setLayers([next]);
                    setActiveLayerId(next.id);
                  }}
                  className={`cursor-pointer rounded-2xl border p-3 text-left transition-all ${
                    selected
                      ? 'border-slate-900 bg-[#55abff] text-slate-950 shadow-[0_3px_0_#0f172a]'
                      : 'border-[#cfe2fb] bg-[#f7faff] text-slate-800 hover:border-[#55abff]'
                  }`}
                >
                  <div className="tabular-nums text-[10px] font-bold opacity-70">
                    {String(i + 1).padStart(2, '0')}
                  </div>
                  <div className="font-display mt-0.5 text-sm font-bold">{wt.label}</div>
                  <div className="text-[11px] opacity-80">{wt.hint}</div>
                </button>
              );
            })}
          </div>

          <div
            className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
              dragOver
                ? 'border-[#1d76e8] bg-[#e2efff]'
                : 'border-[#bdd8fc] bg-[#f6faff] hover:border-[#55abff]'
            }`}
          >
            <div className="mb-3 rounded-2xl border border-[#cfe2fb] bg-white p-3.5 text-[#1d76e8] shadow-2xs">
              <FileUp className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="font-display text-lg font-bold text-slate-950">
              Drop JPG, PNG, HEIC, or PDF
            </h2>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={ingesting}
                onClick={() => fileInputRef.current?.click()}
                className="pop-pill-btn inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#55abff] px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-[#70b9ff] disabled:opacity-60"
              >
                {ingesting ? ingestMessage ?? 'Loading…' : 'Choose files'}
              </button>

              <button
                type="button"
                disabled={ingesting}
                onClick={() => void handleLoadSample()}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#cfe2fb] bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-[#eef5ff]"
              >
                <Sparkles className="h-4 w-4 text-[#1d76e8]" aria-hidden="true" />
                Load sample
              </button>
            </div>
          </div>
        </section>
      ) : (
        /* Active Studio Workbench */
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
          className="rd-enter space-y-3"
        >
          {/* Floating Studio Tool Dock */}
          <div className="pop-card flex flex-wrap items-center justify-between gap-2.5 rounded-2xl px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleResetToHome}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#cfe2fb] bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-[#eef5ff]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back
              </button>
              {(ingesting || exporting) && (
                <span className="rounded-full bg-[#eef5ff] px-2.5 py-0.5 text-[11px] font-semibold text-[#1d76e8]">
                  {ingesting
                    ? ingestMessage ?? 'Opening…'
                    : exportProgress ?? 'Saving…'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 rounded-xl bg-[#eef5ff] p-1">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('watermark');
                  setToolMode('preview');
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${
                  activeTab === 'watermark' && toolMode === 'preview'
                    ? 'border border-slate-900 bg-[#55abff] text-slate-950 shadow-[0_2px_0_#0f172a]'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                Watermark
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('redact');
                  setToolMode('redact');
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${
                  toolMode === 'redact'
                    ? 'border border-slate-900 bg-[#55abff] text-slate-950 shadow-[0_2px_0_#0f172a]'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                Hide boxes
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('redact');
                  setToolMode('crop');
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${
                  toolMode === 'crop'
                    ? 'border border-slate-900 bg-[#55abff] text-slate-950 shadow-[0_2px_0_#0f172a]'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                Crop
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('export');
                  setToolMode('preview');
                }}
                className={`tabular-nums cursor-pointer rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                  activeTab === 'export'
                    ? 'border-[#1d76e8] bg-[#eef6ff] text-[#1d76e8]'
                    : 'border-[#cfe2fb] bg-white text-slate-700 hover:bg-[#eef5ff]'
                }`}
              >
                {exportFormat.toUpperCase()} · {activeSizeLabel}
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleExport()}
                className="pop-pill-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#55abff] px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-[#70b9ff] disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {exporting
                  ? 'Saving…'
                  : (exportFormat === 'jpg' || exportFormat === 'png') && pages.length > 1
                    ? `Download ${pages.length}`
                    : `Download ${exportFormat.toUpperCase()}`}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[minmax(0,1fr)_344px]">
            <div className="flex min-w-0 flex-col gap-3">
              <PageStrip
                pages={pages}
                layers={layers}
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
                onDropFiles={(files) => handleIncomingFiles(files)}
              />

              {activePage && (
                <StageCanvas
                  page={activePage}
                  pageIndex={activeIndex}
                  totalPages={pages.length}
                  layers={layers}
                  toolMode={toolMode}
                  activeRedactionMode={activeRedactionMode}
                  activeRedactionColor={activeRedactionColor}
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
                  onRotatePage={(delta) =>
                    updateActivePage((p) => ({
                      ...p,
                      prep: { ...p.prep, rotation: rotateStep(p.prep.rotation, delta) },
                    }))
                  }
                />
              )}
            </div>

            <InspectorPanel
              activeTab={activeTab}
              onTabChange={setActiveTab}
              pages={pages}
              activePage={activePage}
              layers={layers}
              activeLayerId={activeLayerId}
              onSelectLayer={setActiveLayerId}
              onAddLayerOfType={handleAddLayerOfType}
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
              toolMode={toolMode}
              onToolModeChange={setToolMode}
              activeRedactionMode={activeRedactionMode}
              onRedactionModeChange={setActiveRedactionMode}
              activeRedactionColor={activeRedactionColor}
              onRedactionColorChange={setActiveRedactionColor}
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
              baseFilename={(baseFilename)}
              onBaseFilenameChange={(val) => {
                setFilenameTouched(true);
                setBaseFilename(val);
              }}
              exporting={exporting}
              exportProgress={exportProgress}
              lastExportSummary={lastExportSummary}
              onExport={() => void handleExport()}
            />
          </div>
        </div>
      )}
    </div>
  );
}
