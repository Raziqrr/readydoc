import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Crop,
  Download,
  EyeOff,
  FileUp,
  Layers,
  Redo2,
  Undo2,
} from 'lucide-react';
import type {
  DocumentPage,
  ExportFormat,
  NormalizedRect,
  RedactionMode,
  WatermarkLayer,
  WatermarkStyle,
} from '../lib/types';
import { browserCanvasFactory, canvasToBlob, purgeCanvas } from '../lib/canvasLifecycle';
import { renderPageToCanvas } from '../lib/compositor';
import { exportDocumentPack } from '../lib/exporter';
import { rotateStep } from '../lib/geometry';
import {
  decodePageSourceToCanvas,
  ingestFiles,
  LARGE_BATCH_BYTES_THRESHOLD,
  LARGE_BATCH_PAGE_THRESHOLD,
} from '../lib/ingest';
import {
  buildLayerForStyle,
  formatDefaultDate,
  WATERMARK_TYPES,
} from '../lib/presets';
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

interface StudioSnapshot {
  pages: DocumentPage[];
  layers: WatermarkLayer[];
  activePageId: string | null;
  activeLayerId: string | null;
}

interface StudioHistory {
  present: StudioSnapshot;
  past: StudioSnapshot[];
  future: StudioSnapshot[];
}

export interface WorkspaceProps {
  initialTab?: InspectorTab;
  initialToolMode?: StageToolMode;
  initialWatermarkStyle?: WatermarkStyle;
  initialTargetBytes?: number | null;
  initialExportFormat?: Exclude<ExportFormat, 'zip'>;
  studioBadge?: string;
  studioHeadline?: string;
}

const MAX_HISTORY = 40;
const DEFAULT_CROP_RECT: NormalizedRect = { x: 0.08, y: 0.08, width: 0.84, height: 0.84 };

export function Workspace({
  initialTab = 'watermark',
  initialToolMode = 'preview',
  initialWatermarkStyle = 'palang',
  initialTargetBytes = 1_000_000,
  initialExportFormat = 'pdf',
  studioBadge = 'STUDIO',
  studioHeadline = 'Prepare documents before sharing.',
}: WorkspaceProps = {}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const createdThumbUrlsRef = useRef<Set<string>>(new Set());
  const lastCoalesceRef = useRef<{ key: string; at: number } | null>(null);

  const [history, setHistory] = useState<StudioHistory>(() => {
    const initialLayer = buildLayerForStyle(initialWatermarkStyle, formatDefaultDate());
    return {
      present: {
        pages: [],
        layers: [initialLayer],
        activePageId: null,
        activeLayerId: initialLayer.id,
      },
      past: [],
      future: [],
    };
  });

  const { pages, layers, activePageId, activeLayerId } = history.present;
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const [cropDraft, setCropDraft] = useState<NormalizedRect | null>(null);
  const [cropDirty, setCropDirty] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<InspectorTab>(initialTab);
  const [toolMode, setToolMode] = useState<StageToolMode>(initialToolMode);
  const [activeRedactionMode, setActiveRedactionMode] = useState<RedactionMode>('solid-black');
  const [activeRedactionColor, setActiveRedactionColor] = useState<string>('#000000');
  const [selectedRedactionId, setSelectedRedactionId] = useState<string | null>(null);

  const [exportFormat, setExportFormat] = useState<Exclude<ExportFormat, 'zip'>>(initialExportFormat);
  const [bundleZip, setBundleZip] = useState<boolean>(false);
  const [targetBytes, setTargetBytes] = useState<number | null>(initialTargetBytes);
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
  const activeLayer = layers.find((l) => l.id === activeLayerId) ?? layers[0] ?? null;

  const pagesRef = useRef<DocumentPage[]>(pages);
  pagesRef.current = pages;

  useEffect(() => {
    const urls = createdThumbUrlsRef.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  const updatePresent = useCallback(
    (updater: (cur: StudioSnapshot) => StudioSnapshot) => {
      setHistory((prev) => ({
        ...prev,
        present: updater(prev.present),
      }));
    },
    []
  );

  const applyStudioEdit = useCallback(
    (updater: (cur: StudioSnapshot) => StudioSnapshot, coalesceKey?: string) => {
      const now = Date.now();
      const prevCoalesce = lastCoalesceRef.current;
      const shouldCoalesce =
        Boolean(coalesceKey) &&
        prevCoalesce !== null &&
        prevCoalesce.key === coalesceKey &&
        now - prevCoalesce.at < 450;

      if (coalesceKey) {
        lastCoalesceRef.current = { key: coalesceKey, at: now };
      } else {
        lastCoalesceRef.current = null;
      }

      setHistory((prev) => {
        const nextPresent = updater(prev.present);
        if (shouldCoalesce) {
          return {
            present: nextPresent,
            past: prev.past,
            future: [],
          };
        }
        return {
          present: nextPresent,
          past: [...prev.past.slice(-(MAX_HISTORY - 1)), prev.present],
          future: [],
        };
      });
    },
    []
  );

  const refreshPageThumbnail = useCallback(
    async (pageSnapshot: DocumentPage) => {
      let src = null;
      let rendered = null;
      try {
        src = await decodePageSourceToCanvas(pageSnapshot, 360, browserCanvasFactory);
        rendered = renderPageToCanvas(src, pageSnapshot, [], 280, browserCanvasFactory);
        const blob = await canvasToBlob(rendered, 'image/jpeg', 0.72);
        const url = URL.createObjectURL(blob);
        createdThumbUrlsRef.current.add(url);
        updatePresent((cur) => ({
          ...cur,
          pages: cur.pages.map((p) => (p.id === pageSnapshot.id ? { ...p, thumbnailUrl: url } : p)),
        }));
      } catch {
        // Keep existing thumbnail if offscreen re-render fails.
      } finally {
        purgeCanvas(rendered);
        purgeCanvas(src);
      }
    },
    [updatePresent]
  );

  const handleUndo = useCallback(() => {
    lastCoalesceRef.current = null;
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const target = prev.past[prev.past.length - 1];
      return {
        present: target,
        past: prev.past.slice(0, -1),
        future: [prev.present, ...prev.future.slice(0, MAX_HISTORY - 1)],
      };
    });
    setCropDraft(null);
    setCropDirty(false);
    setSelectedRedactionId(null);
    setToolMode((cur) => (cur === 'crop' ? 'preview' : cur));
  }, []);

  const handleRedo = useCallback(() => {
    lastCoalesceRef.current = null;
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const [target, ...rest] = prev.future;
      return {
        present: target,
        past: [...prev.past.slice(-(MAX_HISTORY - 1)), prev.present],
        future: rest,
      };
    });
    setCropDraft(null);
    setCropDirty(false);
    setSelectedRedactionId(null);
    setToolMode((cur) => (cur === 'crop' ? 'preview' : cur));
  }, []);

  useEffect(() => {
    function onWindowKeyDown(e: KeyboardEvent) {
      if (pagesRef.current.length === 0) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || (target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'range'))) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
        } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
          e.preventDefault();
          handleRedo();
        }
      }
    }
    window.addEventListener('keydown', onWindowKeyDown);
    return () => window.removeEventListener('keydown', onWindowKeyDown);
  }, [handleUndo, handleRedo]);

  function handleResetToHome() {
    for (const url of createdThumbUrlsRef.current) URL.revokeObjectURL(url);
    createdThumbUrlsRef.current.clear();
    lastCoalesceRef.current = null;
    const freshLayer = buildLayerForStyle('palang', formatDefaultDate());
    setHistory({
      present: {
        pages: [],
        layers: [freshLayer],
        activePageId: null,
        activeLayerId: freshLayer.id,
      },
      past: [],
      future: [],
    });
    setCropDraft(null);
    setCropDirty(false);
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
          for (const p of result.pages) {
            if (p.thumbnailUrl) createdThumbUrlsRef.current.add(p.thumbnailUrl);
          }
          if (pagesRef.current.length === 0 && !filenameTouched) {
            setBaseFilename(deriveBaseName(files[0].name));
          }
          updatePresent((cur) => ({
            ...cur,
            pages: [...cur.pages, ...result.pages],
            activePageId: cur.activePageId ?? result.pages[0].id,
          }));
        }
      } finally {
        setIngesting(false);
        setIngestMessage(null);
        setPendingLargeFiles(null);
      }
    },
    [filenameTouched, updatePresent]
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

  function handleDeletePage(id: string) {
    applyStudioEdit((cur) => {
      const nextPages = cur.pages.filter((p) => p.id !== id);
      return {
        ...cur,
        pages: nextPages,
        activePageId: cur.activePageId === id ? nextPages[0]?.id ?? null : cur.activePageId,
      };
    });
  }

  function handleMovePage(id: string, dir: -1 | 1) {
    applyStudioEdit((cur) => {
      const idx = cur.pages.findIndex((p) => p.id === id);
      if (idx === -1) return cur;
      const swap = idx + dir;
      if (swap < 0 || swap >= cur.pages.length) return cur;
      const copy = [...cur.pages];
      const [item] = copy.splice(idx, 1);
      copy.splice(swap, 0, item);
      return { ...cur, pages: copy };
    });
  }

  function updateActivePage(
    updater: (page: DocumentPage) => DocumentPage,
    coalesceKey?: string,
    refreshThumb = false
  ) {
    if (!activePage) return;
    const nextPage = updater(activePage);
    applyStudioEdit(
      (cur) => ({
        ...cur,
        pages: cur.pages.map((p) => (p.id === nextPage.id ? nextPage : p)),
      }),
      coalesceKey
    );
    if (refreshThumb) {
      void refreshPageThumbnail(nextPage);
    }
  }

  function applyActiveCrop(crop: NormalizedRect | null) {
    if (!activePage) return;
    const nextPage: DocumentPage = {
      ...activePage,
      prep: { ...activePage.prep, crop },
    };
    applyStudioEdit((cur) => ({
      ...cur,
      pages: cur.pages.map((p) => (p.id === nextPage.id ? nextPage : p)),
    }));
    setCropDraft(null);
    setCropDirty(false);
    void refreshPageThumbnail(nextPage);
  }

  function changeToolMode(nextMode: StageToolMode) {
    if (toolMode === 'crop') {
      if (cropDirty && cropDraft) {
        applyActiveCrop(cropDraft);
      } else {
        setCropDraft(null);
        setCropDirty(false);
      }
      if (nextMode === 'crop') {
        setToolMode(activeTab === 'redact' ? 'redact' : 'preview');
        return;
      }
      setToolMode(nextMode);
      return;
    }

    if (nextMode === 'crop') {
      setCropDraft(activePage?.prep.crop ?? DEFAULT_CROP_RECT);
      setCropDirty(false);
      setToolMode('crop');
      return;
    }

    setToolMode(nextMode);
  }

  function handleAddLayerOfType(style: WatermarkStyle) {
    const layer = buildLayerForStyle(style, formatDefaultDate());
    applyStudioEdit((cur) => ({
      ...cur,
      layers: [...cur.layers, layer],
      activeLayerId: layer.id,
    }));
  }

  function handleDuplicateLayer(id: string) {
    const src = layers.find((l) => l.id === id);
    if (!src) return;
    const copy: WatermarkLayer = {
      ...src,
      id: `${src.id}-copy-${Math.random().toString(36).slice(2, 6)}`,
      name: `${src.name} Copy`,
    };
    applyStudioEdit((cur) => ({
      ...cur,
      layers: [...cur.layers, copy],
      activeLayerId: copy.id,
    }));
  }

  async function handleExport() {
    if (pages.length === 0) return;
    setExporting(true);
    setExportProgress('Preparing files in browser…');
    setErrors([]);
    try {
      const resolvedFormat: ExportFormat =
        (exportFormat === 'jpg' || exportFormat === 'png') && bundleZip && pages.length > 1
          ? 'zip'
          : exportFormat;

      const artifact = await exportDocumentPack(
        pages,
        layers,
        {
          format: resolvedFormat,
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
        : `< ${Math.round(targetBytes / 1000)} KB`;

  const topFormatText =
    (exportFormat === 'jpg' || exportFormat === 'png') && bundleZip && pages.length > 1
      ? 'ZIP'
      : exportFormat.toUpperCase();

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
                {studioBadge}
              </span>
              <h1 className="font-display mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-4xl">
                {studioHeadline}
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
                    updatePresent((cur) => ({
                      ...cur,
                      layers: [next],
                      activeLayerId: next.id,
                    }));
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
          {/* Top Dock */}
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

              <div className="flex items-center rounded-xl border border-[#cfe2fb] bg-[#f7faff] p-0.5">
                <button
                  type="button"
                  disabled={!canUndo}
                  onClick={handleUndo}
                  aria-label="Undo"
                  title="Undo (Ctrl+Z)"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-slate-700 transition-colors hover:bg-white hover:text-slate-950 disabled:cursor-default disabled:opacity-35"
                >
                  <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Undo</span>
                </button>
                <button
                  type="button"
                  disabled={!canRedo}
                  onClick={handleRedo}
                  aria-label="Redo"
                  title="Redo (Ctrl+Y)"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-slate-700 transition-colors hover:bg-white hover:text-slate-950 disabled:cursor-default disabled:opacity-35"
                >
                  <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Redo</span>
                </button>
              </div>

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
                  changeToolMode('preview');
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
                  changeToolMode('redact');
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
                  changeToolMode('crop');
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
                  changeToolMode('preview');
                }}
                className={`tabular-nums cursor-pointer rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                  activeTab === 'export'
                    ? 'border-[#1d76e8] bg-[#eef6ff] text-[#1d76e8]'
                    : 'border-[#cfe2fb] bg-white text-slate-700 hover:bg-[#eef5ff]'
                }`}
              >
                {topFormatText} · {activeSizeLabel}
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleExport()}
                className="pop-pill-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#55abff] px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-[#70b9ff] disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {exporting ? 'Saving…' : `Download ${topFormatText}`}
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
                  if (toolMode === 'crop') changeToolMode('preview');
                  updatePresent((cur) => ({ ...cur, activePageId: id }));
                  setSelectedRedactionId(null);
                }}
                onMove={handleMovePage}
                onDelete={handleDeletePage}
                onToggleWatermark={(id) =>
                  applyStudioEdit((cur) => ({
                    ...cur,
                    pages: cur.pages.map((p) =>
                      p.id === id ? { ...p, applyWatermark: !p.applyWatermark } : p
                    ),
                  }))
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
                  activeLayer={activeLayer}
                  toolMode={toolMode}
                  onToolModeChange={(m) => {
                    if (m === 'redact' || m === 'crop') setActiveTab('redact');
                    changeToolMode(m);
                  }}
                  activeRedactionMode={activeRedactionMode}
                  activeRedactionColor={activeRedactionColor}
                  selectedRedactionId={selectedRedactionId}
                  onSelectRedaction={setSelectedRedactionId}
                  onAddRedaction={(box) =>
                    updateActivePage(
                      (p) => ({ ...p, redactions: [...p.redactions, box] }),
                      undefined,
                      true
                    )
                  }
                  onUpdateRedaction={(id, patch) =>
                    updateActivePage(
                      (p) => ({
                        ...p,
                        redactions: p.redactions.map((b) => (b.id === id ? { ...b, ...patch } : b)),
                      }),
                      `redaction-${id}`
                    )
                  }
                  onDeleteRedaction={(id) => {
                    updateActivePage(
                      (p) => ({
                        ...p,
                        redactions: p.redactions.filter((b) => b.id !== id),
                      }),
                      undefined,
                      true
                    );
                    if (selectedRedactionId === id) setSelectedRedactionId(null);
                  }}
                  onMoveWatermarkLayer={(layerId, posX, posY) =>
                    applyStudioEdit(
                      (cur) => ({
                        ...cur,
                        layers: cur.layers.map((l) =>
                          l.id === layerId ? { ...l, posX, posY } : l
                        ),
                      }),
                      `wm-move-${layerId}`
                    )
                  }
                  cropDraft={cropDraft}
                  onCropDraftChange={(rect) => {
                    setCropDraft(rect);
                    setCropDirty(true);
                  }}
                  onApplyCrop={applyActiveCrop}
                  onExitCrop={() => setToolMode(activeTab === 'redact' ? 'redact' : 'preview')}
                  onCancelCrop={() => {
                    setCropDraft(null);
                    setCropDirty(false);
                    setToolMode(activeTab === 'redact' ? 'redact' : 'preview');
                  }}
                  onRotatePage={(delta) =>
                    updateActivePage(
                      (p) => ({
                        ...p,
                        prep: { ...p.prep, rotation: rotateStep(p.prep.rotation, delta) },
                      }),
                      undefined,
                      true
                    )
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
              onSelectLayer={(id) => updatePresent((cur) => ({ ...cur, activeLayerId: id }))}
              onAddLayerOfType={handleAddLayerOfType}
              onDuplicateLayer={handleDuplicateLayer}
              onDeleteLayer={(id) =>
                applyStudioEdit((cur) => {
                  const next = cur.layers.filter((l) => l.id !== id);
                  return {
                    ...cur,
                    layers: next,
                    activeLayerId: cur.activeLayerId === id ? next[0]?.id ?? null : cur.activeLayerId,
                  };
                })
              }
              onUpdateLayer={(id, patch) => {
                const keys = Object.keys(patch).sort().join(',');
                const shouldCoalesce =
                  keys === 'text' ||
                  keys === 'recipient' ||
                  keys === 'dateText' ||
                  keys === 'opacity' ||
                  keys === 'fontSize' ||
                  keys === 'rotation' ||
                  keys === 'lineWidth' ||
                  keys === 'bandGap' ||
                  keys === 'posX' ||
                  keys === 'posY' ||
                  keys === 'color';
                applyStudioEdit(
                  (cur) => ({
                    ...cur,
                    layers: cur.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
                  }),
                  shouldCoalesce ? `layer-${id}-${keys}` : undefined
                );
              }}
              toolMode={toolMode}
              onToolModeChange={changeToolMode}
              activeRedactionMode={activeRedactionMode}
              onRedactionModeChange={setActiveRedactionMode}
              activeRedactionColor={activeRedactionColor}
              onRedactionColorChange={setActiveRedactionColor}
              onRotatePage={(delta) =>
                updateActivePage(
                  (p) => ({
                    ...p,
                    prep: { ...p.prep, rotation: rotateStep(p.prep.rotation, delta) },
                  }),
                  undefined,
                  true
                )
              }
              onClearPageRedactions={() => {
                updateActivePage((p) => ({ ...p, redactions: [] }), undefined, true);
                setSelectedRedactionId(null);
              }}
              exportFormat={exportFormat}
              onExportFormatChange={setExportFormat}
              bundleZip={bundleZip}
              onBundleZipChange={setBundleZip}
              targetBytes={targetBytes}
              onTargetBytesChange={setTargetBytes}
              baseFilename={baseFilename}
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
