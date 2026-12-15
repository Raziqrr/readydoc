import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crop,
  Download,
  EyeOff,
  FileUp,
  Layers,
  Plus,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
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
import { createLayerId, formatDefaultDate, SIZE_TARGETS, WATERMARK_PRESETS } from '../lib/presets';
import { createSampleMockIdPage } from '../lib/sample';
import { InspectorPanel, type InspectorTab } from './InspectorPanel';
import { PageStrip } from './PageStrip';
import { StageCanvas, type StageToolMode } from './StageCanvas';

export function Workspace() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pages, setPages] = useState<DocumentPage[]>([]);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(WATERMARK_PRESETS[0].id);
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
    setIngestMessage('Opening files on device…');
    try {
      const result = await ingestFiles(files, (msg) => setIngestMessage(msg));
      if (result.errors.length > 0) {
        setErrors(result.errors);
      }
      if (result.pages.length > 0) {
        setPages((prev) => [...prev, ...result.pages]);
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
    setSelectedPresetId(preset.id);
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
    setExportProgress('Creating flattened file…');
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
          setExportProgress(notice ?? `Processing page ${current} of ${total} locally…`);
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

  const activeSizeLabel =
    customTargetKb.trim() !== '' && Number(customTargetKb) >= 50
      ? `< ${customTargetKb} KB`
      : SIZE_TARGETS.find((t) => t.maxBytes === targetBytes)?.label ?? 'Original';

  return (
    <div className="space-y-3.5">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".jpg,.jpeg,.png,.webp,.heic,.heif,.pdf,image/*,application/pdf"
        className="hidden"
        aria-label="Choose documents from your device"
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
          <p>
            This batch has {pendingLargeFiles.length} files. ReadyDoc loads one page at a time to protect browser memory. Continue?
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleFilesConfirmed(pendingLargeFiles)}
              className="cursor-pointer rounded-lg bg-amber-900 px-3 py-1.5 font-semibold text-white hover:bg-amber-950"
            >
              Load files
            </button>
            <button
              type="button"
              onClick={() => setPendingLargeFiles(null)}
              className="cursor-pointer rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-medium text-amber-950 hover:bg-amber-100"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {pages.length === 0 ? (
        /* Clean Direct Drop Desk */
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
          className="rd-enter rounded-2xl border border-[#e5e0d5] bg-white p-4 shadow-xs sm:p-6"
        >
          {/* Quick Preset Picker before upload */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#edeae2] pb-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-medium text-stone-500">Default stamp:</span>
              {WATERMARK_PRESETS.map((preset) => {
                const selected = selectedPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyPreset(preset.id)}
                    className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      selected
                        ? 'bg-zinc-900 text-white'
                        : 'bg-[#f6f4ef] text-stone-700 hover:bg-[#edeae2]'
                    }`}
                  >
                    {preset.name}
                  </button>
                );
              })}
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              0 bytes uploaded
            </span>
          </div>

          <div
            className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
              dragOver
                ? 'border-blue-700 bg-blue-50/55'
                : 'border-[#d6d0c4] bg-[#faf9f6] hover:border-stone-400'
            }`}
          >
            <div className="mb-3 rounded-full border border-[#e5e0d5] bg-white p-3 text-zinc-800 shadow-2xs">
              <FileUp className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="text-base font-bold text-zinc-900 sm:text-lg">
              Drop an ID photo, scan, or multi-page PDF
            </h2>
            <p className="mt-1 max-w-md text-xs text-stone-600 sm:text-sm">
              Works with JPG, PNG, WebP, iPhone HEIC, and PDF. Nothing is sent to a server.
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={ingesting}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-60"
              >
                {ingesting ? ingestMessage ?? 'Opening…' : 'Choose files'}
              </button>

              <button
                type="button"
                disabled={ingesting}
                onClick={() => void handleLoadSample()}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#d6d0c4] bg-white px-4 py-2.5 text-sm font-medium text-zinc-800 transition-colors hover:bg-[#f6f4ef]"
              >
                <Sparkles className="h-4 w-4 text-blue-700" aria-hidden="true" />
                Load sample ID
              </button>
            </div>
          </div>
        </section>
      ) : (
        /* Canvas-First Studio Bar + Workspace Split */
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
          {/* Top Unified Command Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#e5e0d5] bg-white px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#d6d0c4] bg-[#f6f4ef] px-2.5 py-1.5 text-xs font-semibold text-zinc-800 transition-colors hover:bg-[#edeae2]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add files
              </button>
              <span className="font-mono-num hidden items-center gap-1.5 text-[11px] text-emerald-800 sm:inline-flex">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                0 B uploaded
                {lastRenderMs !== null ? ` · ${lastRenderMs} ms` : ''}
              </span>
            </div>

            {/* Direct Tool Mode Pills */}
            <div className="flex items-center gap-1 rounded-lg bg-[#f6f4ef] p-1">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('watermark');
                  setToolMode('preview');
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  activeTab === 'watermark' && toolMode === 'preview'
                    ? 'bg-white text-zinc-950 shadow-2xs'
                    : 'text-stone-600 hover:text-zinc-950'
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
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  toolMode === 'redact'
                    ? 'bg-white text-zinc-950 shadow-2xs'
                    : 'text-stone-600 hover:text-zinc-950'
                }`}
              >
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                Hide numbers
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('redact');
                  setToolMode('crop');
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  toolMode === 'crop'
                    ? 'bg-white text-zinc-950 shadow-2xs'
                    : 'text-stone-600 hover:text-zinc-950'
                }`}
              >
                <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                Crop
              </button>
            </div>

            {/* Always-Visible Save Split Action */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('export');
                  setToolMode('preview');
                }}
                className={`font-mono-num cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === 'export'
                    ? 'border-blue-700 bg-blue-50 text-blue-900'
                    : 'border-[#d6d0c4] bg-white text-stone-700 hover:bg-[#f6f4ef]'
                }`}
              >
                {exportFormat.toUpperCase()} · {activeSizeLabel}
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleExport()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {exporting ? 'Saving…' : `Download ${exportFormat.toUpperCase()}`}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[minmax(0,1fr)_336px]">
            <div className="flex min-w-0 flex-col gap-3">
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
                  onRotatePage={(delta) =>
                    updateActivePage((p) => ({
                      ...p,
                      prep: { ...p.prep, rotation: rotateStep(p.prep.rotation, delta) },
                    }))
                  }
                  onRenderTiming={setLastRenderMs}
                />
              )}
            </div>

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
