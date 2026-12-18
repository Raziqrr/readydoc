import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CreditCard,
  Crop,
  Download,
  EyeOff,
  FileText,
  FileUp,
  FolderOpen,
  Layers,
  Minimize2,
  Redo2,
  Undo2,
} from 'lucide-react';
import type {
  CanvasLike,
  DocumentPage,
  ExportFormat,
  ExportVerificationReport,
  NormalizedRect,
  RedactionBox,
  RedactionMode,
  WatermarkLayer,
  WatermarkStyle,
} from '../lib/types';
import { LARGE_BATCH_BYTES_THRESHOLD, LARGE_BATCH_PAGE_THRESHOLD } from '../lib/constants';
import { trackToolEvent } from '../lib/analytics';
import { getOrientedDimensions, rotateStep } from '../lib/geometry';
import { projectPiiSuggestions, type ProjectedPiiSuggestion } from '../lib/pii/projection';
import type { PiiPageScanResult } from '../lib/pii/types';
import {
  buildLayerForStyle,
  formatDefaultDate,
  WATERMARK_TYPES,
} from '../lib/presets';
import type { InspectorTab } from './InspectorPanel';
import { IntakeSpecimenPreview } from './IntakeSpecimenPreview';
import { PresetThumb, type PresetThumbKind } from './PresetThumb';
import type { StageToolMode } from './StageCanvas';

const InspectorPanel = lazy(() =>
  import('./InspectorPanel').then((m) => ({ default: m.InspectorPanel }))
);
const PageStrip = lazy(() => import('./PageStrip').then((m) => ({ default: m.PageStrip })));
const StageCanvas = lazy(() => import('./StageCanvas').then((m) => ({ default: m.StageCanvas })));

let studioPreloadPromise: Promise<unknown> | null = null;
function preloadStudioChunks() {
  if (!studioPreloadPromise) {
    studioPreloadPromise = Promise.all([
      import('./InspectorPanel'),
      import('./PageStrip'),
      import('./StageCanvas'),
      import('../lib/sample'),
    ]).catch(() => {
      studioPreloadPromise = null;
    });
  }
}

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
  initialWatermarkEnabled?: boolean;
  initialTargetBytes?: number | null;
  initialExportFormat?: Exclude<ExportFormat, 'zip'>;
  studioBadge?: string;
  studioHeadline?: string;
  initialFiles?: File[];
  leakNotice?: string | null;
}

const MAX_HISTORY = 40;
const DEFAULT_CROP_RECT: NormalizedRect = { x: 0.08, y: 0.08, width: 0.84, height: 0.84 };
const INTAKE_REDACT_STYLES: Array<{
  id: Extract<PresetThumbKind, 'solid-black' | 'solid-white' | 'slate' | 'pixelate'>;
  label: string;
  hint: string;
  mode: RedactionMode;
  color: string;
}> = [
  { id: 'solid-black', label: 'Solid Black', hint: 'Irreversible black fill', mode: 'solid-black', color: '#000000' },
  { id: 'solid-white', label: 'Solid White', hint: 'Blend into white paper', mode: 'solid-white', color: '#ffffff' },
  { id: 'slate', label: 'Dark Slate', hint: 'High-contrast ink box', mode: 'solid-black', color: '#0f172a' },
  { id: 'pixelate', label: 'Block Blur', hint: 'Pixelate visual details', mode: 'pixelate', color: '#000000' },
];
const INTAKE_SIZE_PRESETS: Array<{
  thumb: Extract<PresetThumbKind, 'size-500kb' | 'size-1mb' | 'size-2mb' | 'size-5mb'>;
  label: string;
  hint: string;
  bytes: number;
}> = [
  { thumb: 'size-500kb', label: 'Under 500 KB', hint: 'Strict scholarship / HR forms', bytes: 500_000 },
  { thumb: 'size-1mb', label: 'Under 1 MB', hint: 'Tax, bank & govt portals', bytes: 1_000_000 },
  { thumb: 'size-2mb', label: 'Under 2 MB', hint: 'Visa & university portals', bytes: 2_000_000 },
  { thumb: 'size-5mb', label: 'Under 5 MB', hint: 'High-detail multi-page pack', bytes: 5_000_000 },
];

function presetTileClass(selected: boolean): string {
  return `flex cursor-pointer items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all sm:p-3 ${
    selected
      ? 'border-slate-900 bg-[#55abff] text-slate-950 shadow-[0_2px_0_#0f172a]'
      : 'border-[#cfe2fb] bg-[#f5f9ff] text-slate-800 hover:border-[#55abff] hover:bg-[#eaf2ff]'
  }`;
}

export function Workspace({
  initialTab = 'watermark',
  initialToolMode = 'preview',
  initialWatermarkStyle = 'palang',
  initialWatermarkEnabled = true,
  initialTargetBytes = 1_000_000,
  initialExportFormat = 'pdf',
  studioBadge = 'READYDOC STUDIO',
  studioHeadline = 'Watermark, redact and compress IDs and PDFs for free.',
  initialFiles,
  leakNotice = null,
}: WorkspaceProps = {}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const createdThumbUrlsRef = useRef<Set<string>>(new Set());
  const lastCoalesceRef = useRef<{ key: string; at: number } | null>(null);
  const consumedInitialFilesRef = useRef<File[] | null>(null);

  const [history, setHistory] = useState<StudioHistory>(() => {
    const initialLayer = {
      ...buildLayerForStyle(initialWatermarkStyle, formatDefaultDate()),
      enabled: initialWatermarkEnabled,
    };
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
    verification?: ExportVerificationReport;
  } | null>(null);

  const [piiScansByPage, setPiiScansByPage] = useState<Record<string, PiiPageScanResult>>({});
  const [ignoredPiiIds, setIgnoredPiiIds] = useState<string[]>([]);
  const [piiScanning, setPiiScanning] = useState<boolean>(false);

  const activeIndex = Math.max(
    0,
    activePageId ? pages.findIndex((p) => p.id === activePageId) : 0
  );
  const activePage = pages[activeIndex] ?? null;
  const activeLayer = layers.find((l) => l.id === activeLayerId) ?? layers[0] ?? null;

  const ignoredPiiSet = useMemo(() => new Set(ignoredPiiIds), [ignoredPiiIds]);
  const activePiiScan = activePage ? piiScansByPage[activePage.id] ?? null : null;
  const activePiiSuggestions = useMemo(
    () => projectPiiSuggestions(activePiiScan?.matches, activePage, ignoredPiiSet),
    [activePiiScan, activePage, ignoredPiiSet]
  );

  const pagesRef = useRef<DocumentPage[]>(pages);
  pagesRef.current = pages;

  useEffect(() => {
    const urls = createdThumbUrlsRef.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  useEffect(() => {
    if (pages.length > 0 || typeof window === 'undefined') return;
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(() => preloadStudioChunks(), { timeout: 1800 });
      return () => window.cancelIdleCallback(id);
    }
    const t = globalThis.setTimeout(() => preloadStudioChunks(), 700);
    return () => globalThis.clearTimeout(t);
  }, [pages.length]);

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
      let src: CanvasLike | null = null;
      let rendered: CanvasLike | null = null;
      let purgeCanvasFn: ((canvas: CanvasLike | null | undefined) => void) | null = null;
      try {
        const [{ decodePageSourceToCanvas }, { renderPageToCanvas }, canvasLifecycle] =
          await Promise.all([
            import('../lib/ingest'),
            import('../lib/compositor'),
            import('../lib/canvasLifecycle'),
          ]);
        purgeCanvasFn = canvasLifecycle.purgeCanvas;
        src = await decodePageSourceToCanvas(
          pageSnapshot,
          360,
          canvasLifecycle.browserCanvasFactory
        );
        rendered = renderPageToCanvas(
          src,
          pageSnapshot,
          [],
          280,
          canvasLifecycle.browserCanvasFactory
        );
        const blob = await canvasLifecycle.canvasToBlob(rendered, 'image/jpeg', 0.72);
        const url = URL.createObjectURL(blob);
        createdThumbUrlsRef.current.add(url);
        updatePresent((cur) => ({
          ...cur,
          pages: cur.pages.map((p) => (p.id === pageSnapshot.id ? { ...p, thumbnailUrl: url } : p)),
        }));
      } catch {
        // Keep existing thumbnail if offscreen re-render fails.
      } finally {
        purgeCanvasFn?.(rendered);
        purgeCanvasFn?.(src);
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
    const freshLayer = {
      ...buildLayerForStyle(initialWatermarkStyle, formatDefaultDate()),
      enabled: initialWatermarkEnabled,
    };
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
    setPiiScansByPage({});
    setIgnoredPiiIds([]);
    setPiiScanning(false);
    setErrors([]);
    setFilenameTouched(false);
    setBaseFilename('document-readydoc');
    setExportFormat(initialExportFormat);
    setTargetBytes(initialTargetBytes);
    setActiveTab(initialTab);
    setToolMode(initialToolMode);
  }

  const handleFilesConfirmed = useCallback(
    async (files: File[]) => {
      setIngesting(true);
      setErrors([]);
      setIngestMessage('Opening files…');
      // Warm Studio UI chunks in parallel so Studio mounts immediately without Suspense flicker.
      void import('./StageCanvas');
      void import('./InspectorPanel');
      void import('./PageStrip');
      try {
        const { ingestFiles } = await import('../lib/ingest');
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
          trackToolEvent('file_added', { page_count: result.pages.length, tool_tab: activeTab });
          if (activeTab === 'redact' || leakNotice) {
            const firstPdf = result.pages.find((p) => p.sourceType === 'pdf');
            if (firstPdf) {
              const { scanDocumentPagesForPii } = await import('../lib/pii/pdfTextScanner');
              const scanned = await scanDocumentPagesForPii([firstPdf]);
              setPiiScansByPage((prev) => ({ ...prev, ...scanned }));
            }
          }
        }
      } finally {
        setIngesting(false);
        setIngestMessage(null);
        setPendingLargeFiles(null);
      }
    },
    [activeTab, filenameTouched, leakNotice, updatePresent]
  );

  async function handleTrySample() {
    if (ingesting) return;
    setErrors([]);
    if (activeTab === 'redact') {
      trackToolEvent('sample_tried', { tool_tab: 'redact' });
      setIngesting(true);
      setIngestMessage('Generating synthetic sample PDF…');
      try {
        const { createLeakySamplePdfFile } = await import('../lib/sample');
        const sampleFile = await createLeakySamplePdfFile();
        await handleFilesConfirmed([sampleFile]);
      } catch (err) {
        setErrors([err instanceof Error ? err.message : 'Unable to generate sample PDF.']);
        setIngesting(false);
        setIngestMessage(null);
      }
      return;
    }

    setIngesting(true);
    setIngestMessage('Generating synthetic sample ID…');
    void import('./StageCanvas');
    void import('./InspectorPanel');
    void import('./PageStrip');
    try {
      const { createSampleMockIdPage } = await import('../lib/sample');
      const samplePage = await createSampleMockIdPage();
      samplePage.applyWatermark = initialWatermarkEnabled || activeTab === 'watermark';
      if (samplePage.thumbnailUrl) createdThumbUrlsRef.current.add(samplePage.thumbnailUrl);
      if (!filenameTouched) {
        setBaseFilename('sample-mock-id-readydoc');
      }
      updatePresent((cur) => ({
        ...cur,
        pages: [...cur.pages, samplePage],
        activePageId: cur.activePageId ?? samplePage.id,
      }));
      trackToolEvent('sample_tried', { tool_tab: activeTab });
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Unable to generate sample ID.']);
    } finally {
      setIngesting(false);
      setIngestMessage(null);
    }
  }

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

  useEffect(() => {
    if (!initialFiles || initialFiles.length === 0) return;
    if (consumedInitialFilesRef.current === initialFiles) return;
    consumedInitialFilesRef.current = initialFiles;
    void handleFilesConfirmed(initialFiles);
  }, [initialFiles, handleFilesConfirmed]);

  function handleDeletePage(id: string) {
    setPiiScansByPage((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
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

  function buildRedactionBoxFromSuggestion(suggestion: ProjectedPiiSuggestion): RedactionBox {
    return {
      id: `box-${Math.random().toString(36).slice(2, 9)}`,
      ...suggestion.stageRect,
      mode:
        activeRedactionMode === 'pixelate'
          ? 'pixelate'
          : activeRedactionColor.toLowerCase() === '#ffffff'
            ? 'solid-white'
            : 'solid-black',
      color: activeRedactionMode === 'pixelate' ? undefined : activeRedactionColor,
    };
  }

  async function handleScanActivePagePii() {
    if (!activePage || activePage.sourceType !== 'pdf') return;
    setPiiScanning(true);
    setErrors([]);
    try {
      const { scanDocumentPagesForPii } = await import('../lib/pii/pdfTextScanner');
      const scanned = await scanDocumentPagesForPii([activePage]);
      setPiiScansByPage((prev) => ({ ...prev, ...scanned }));
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Unable to scan this PDF page locally.']);
    } finally {
      setPiiScanning(false);
    }
  }

  function handleApplyPiiSuggestion(suggestion: ProjectedPiiSuggestion) {
    const newBox = buildRedactionBoxFromSuggestion(suggestion);
    updateActivePage(
      (p) => ({ ...p, redactions: [...p.redactions, newBox] }),
      undefined,
      true
    );
    setSelectedRedactionId(newBox.id);
    setToolMode('redact');
  }

  function handleApplyAllPii() {
    if (!activePage || activePiiSuggestions.length === 0) return;
    const newBoxes = activePiiSuggestions.map(buildRedactionBoxFromSuggestion);
    updateActivePage(
      (p) => ({ ...p, redactions: [...p.redactions, ...newBoxes] }),
      undefined,
      true
    );
    setSelectedRedactionId(newBoxes[newBoxes.length - 1]?.id ?? null);
    setToolMode('redact');
  }

  async function handleKeywordRedactAll(query: string): Promise<{ boxCount: number; pageCount: number }> {
    const pdfPages = pagesRef.current.filter((p) => p.sourceType === 'pdf');
    if (pdfPages.length === 0 || !query.trim()) return { boxCount: 0, pageCount: 0 };

    const { searchDocumentPagesForKeyword } = await import('../lib/pii/pdfTextScanner');
    const matchesByPage = await searchDocumentPagesForKeyword(pdfPages, query);

    let boxCount = 0;
    let pageCount = 0;
    const boxesByPageId = new Map<string, RedactionBox[]>();

    for (const page of pdfPages) {
      const rawMatches = matchesByPage[page.id];
      if (!rawMatches || rawMatches.length === 0) continue;
      const projected = projectPiiSuggestions(rawMatches, page, ignoredPiiSet);
      if (projected.length === 0) continue;
      pageCount += 1;
      boxCount += projected.length;
      boxesByPageId.set(page.id, projected.map(buildRedactionBoxFromSuggestion));
    }

    if (boxCount > 0) {
      applyStudioEdit((cur) => ({
        ...cur,
        pages: cur.pages.map((p) => {
          const extra = boxesByPageId.get(p.id);
          return extra ? { ...p, redactions: [...p.redactions, ...extra] } : p;
        }),
      }));
      setToolMode('redact');
    }

    return { boxCount, pageCount };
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

      const { exportDocumentPack } = await import('../lib/exporter');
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

      if (artifact.verification && !artifact.verification.passed) {
        setLastExportSummary(null);
        setErrors([
          artifact.verification.failureReason ??
            'Safety check blocked download because readable text or location tags remained in the exported file.',
        ]);
        return;
      }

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
        verification: artifact.verification,
      });
      trackToolEvent('export_downloaded', { format: resolvedFormat, page_count: pages.length });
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
  const activeCropRect = cropDraft ?? activePage?.prep.crop ?? DEFAULT_CROP_RECT;
  const activeCropDims = activePage
    ? getOrientedDimensions(activePage.width, activePage.height, {
        ...activePage.prep,
        crop: activeCropRect,
      })
    : null;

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
          onMouseEnter={preloadStudioChunks}
          onFocus={preloadStudioChunks}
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
          className="pop-card rounded-2xl p-5 sm:p-8"
        >
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <span className="inline-block rounded-lg border border-slate-900 bg-[#55abff] px-2.5 py-0.5 text-[11px] font-bold text-slate-950">
                {studioBadge}
              </span>
              <h1 className="font-display mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-4xl">
                {studioHeadline}
              </h1>
            </div>

            <div role="tablist" aria-label="Choose starting tool" className="inline-flex rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] p-1">
              {(
                [
                  { id: 'watermark', label: 'Watermark', mode: 'preview', Icon: Layers },
                  { id: 'redact', label: 'Black-out Redact', mode: 'redact', Icon: EyeOff },
                  { id: 'export', label: 'Compress', mode: 'preview', Icon: Minimize2 },
                ] as const
              ).map(({ id, label, mode, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setActiveTab(id);
                      setToolMode(mode);
                    }}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                      active
                        ? 'border border-slate-900 bg-[#55abff] text-slate-950 shadow-[0_2px_0_#0f172a]'
                        : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_390px] lg:items-stretch">
            <div className="flex flex-col justify-between gap-4">
              {activeTab === 'redact' ? (
                <div className="grid grid-cols-2 gap-2.5">
                  {INTAKE_REDACT_STYLES.map((rs) => {
                    const selected =
                      activeRedactionMode === rs.mode &&
                      (rs.mode === 'pixelate' || activeRedactionColor.toLowerCase() === rs.color);
                    return (
                      <button
                        key={rs.id}
                        type="button"
                        onClick={() => {
                          setActiveRedactionMode(rs.mode);
                          setActiveRedactionColor(rs.color);
                          setToolMode('redact');
                        }}
                        className={presetTileClass(selected)}
                      >
                        <PresetThumb kind={rs.id} active={selected} />
                        <div className="min-w-0">
                          <div className="font-display text-xs font-bold sm:text-sm">{rs.label}</div>
                          <div className="mt-0.5 truncate text-[10px] opacity-80 sm:text-[11px]">{rs.hint}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : activeTab === 'export' ? (
                <div className="grid grid-cols-2 gap-2.5">
                  {INTAKE_SIZE_PRESETS.map((sp) => {
                    const selected = targetBytes === sp.bytes;
                    return (
                      <button
                        key={sp.bytes}
                        type="button"
                        onClick={() => setTargetBytes(sp.bytes)}
                        className={presetTileClass(selected)}
                      >
                        <PresetThumb kind={sp.thumb} active={selected} />
                        <div className="min-w-0">
                          <div className="font-display text-xs font-bold sm:text-sm">{sp.label}</div>
                          <div className="mt-0.5 truncate text-[10px] opacity-80 sm:text-[11px]">{sp.hint}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  {WATERMARK_TYPES.map((wt) => {
                    const selected = primaryType === wt.style && layers[0]?.enabled !== false;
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
                        className={presetTileClass(selected)}
                      >
                        <PresetThumb kind={wt.style} active={selected} />
                        <div className="min-w-0">
                          <div className="font-display text-xs font-bold sm:text-sm">{wt.label}</div>
                          <div className="mt-0.5 truncate text-[10px] opacity-80 sm:text-[11px]">{wt.hint}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <div
                onClick={() => {
                  if (!ingesting) fileInputRef.current?.click();
                }}
                className={`flex flex-1 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-7 text-center transition-colors ${
                  dragOver
                    ? 'border-[#155ec2] bg-[#e2efff]'
                    : 'border-[#bdd8fc] bg-[#f5f9ff] hover:border-[#55abff]'
                }`}
              >
                <div className="mb-2.5 rounded-xl border border-[#cfe2fb] bg-white p-2.5 text-[#155ec2]">
                  <FileUp className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="font-display text-base font-bold text-slate-950 sm:text-lg">
                  Drop JPG, PNG, HEIC, or PDF
                </h2>
                <p className="mt-1 text-xs font-medium text-slate-600">
                  Files stay in <strong className="font-bold text-slate-900">browser RAM</strong>.{' '}
                  <span className="font-bold text-emerald-700">Never uploaded.</span>{' '}
                  <a
                    href="https://github.com/Raziqrr/readydoc"
                    target="_blank"
                    rel="noopener"
                    onClick={(e) => e.stopPropagation()}
                    className="font-semibold text-[#155ec2] underline hover:text-slate-950"
                  >
                    MIT source ↗
                  </a>
                </p>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    disabled={ingesting}
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                    className="pop-pill-btn inline-flex min-w-[146px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#55abff] px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-[#70b9ff] disabled:opacity-60"
                  >
                    <FolderOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Choose files
                  </button>
                  <button
                    type="button"
                    disabled={ingesting}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleTrySample();
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#cfe2fb] bg-white px-4 py-2.5 text-xs font-bold text-[#155ec2] hover:border-[#55abff] hover:bg-[#eef5ff] disabled:opacity-60 sm:text-sm"
                  >
                    {activeTab === 'redact' ? (
                      <FileText className="h-4 w-4 shrink-0 text-[#155ec2]" aria-hidden="true" />
                    ) : (
                      <CreditCard className="h-4 w-4 shrink-0 text-[#155ec2]" aria-hidden="true" />
                    )}
                    {activeTab === 'redact' ? 'Try sample PDF' : 'Try sample ID'}
                  </button>
                </div>
                <p
                  aria-live="polite"
                  className="mt-2 min-h-[18px] text-[11px] font-semibold text-[#155ec2]"
                >
                  {ingesting ? ingestMessage ?? 'Opening…' : ''}
                </p>
              </div>
            </div>

            <IntakeSpecimenPreview
              activeTab={activeTab}
              watermarkStyle={primaryType}
              redactionMode={activeRedactionMode}
              redactionColor={activeRedactionColor}
              targetBytes={targetBytes}
              ingesting={ingesting}
              onTrySample={() => void handleTrySample()}
            />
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
          <div className="pop-card flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleResetToHome}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-[#e4efff]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back
              </button>

              <div className="flex items-center rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] p-0.5">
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
                <span className="rounded-lg bg-[#eef5ff] px-2.5 py-0.5 text-[11px] font-semibold text-[#155ec2]">
                  {ingesting
                    ? ingestMessage ?? 'Opening…'
                    : exportProgress ?? 'Saving…'}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#eef5ff] p-1">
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
                  activeTab === 'redact' && toolMode === 'redact'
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
                  activeTab === 'redact' && toolMode === 'crop'
                    ? 'border border-slate-900 bg-[#55abff] text-slate-950 shadow-[0_2px_0_#0f172a]'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                Crop
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('export');
                  changeToolMode('preview');
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${
                  activeTab === 'export'
                    ? 'border border-slate-900 bg-[#55abff] text-slate-950 shadow-[0_2px_0_#0f172a]'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export
              </button>
            </div>

            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExport()}
              className="pop-pill-btn tabular-nums inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#55abff] px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-[#70b9ff] disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {exporting ? 'Saving…' : `Download ${topFormatText} (${activeSizeLabel})`}
            </button>
          </div>

          <Suspense
            fallback={
              <div
                aria-busy="true"
                className="grid min-h-[580px] grid-cols-1 gap-3.5 lg:grid-cols-[156px_minmax(0,1fr)_336px] lg:items-start"
              >
                <div className="pop-card hidden h-[560px] rounded-2xl p-3 lg:block" />
                <div className="pop-card flex h-[560px] items-center justify-center rounded-2xl p-6 text-xs font-semibold text-slate-600">
                  Loading studio workspace…
                </div>
                <div className="pop-card h-[420px] rounded-2xl p-4 lg:h-[560px]" />
              </div>
            }
          >
            <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[156px_minmax(0,1fr)_336px] lg:items-start">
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
              onToggleFirstPageOnlyWatermark={(firstOnly) =>
                applyStudioEdit((cur) => ({
                  ...cur,
                  pages: cur.pages.map((p, idx) => ({
                    ...p,
                    applyWatermark: idx === 0 ? true : !firstOnly,
                  })),
                }))
              }
              onAddMore={() => fileInputRef.current?.click()}
              onDropFiles={(files) => handleIncomingFiles(files)}
            />

            <div className="min-w-0">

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
                  piiSuggestions={activePiiSuggestions}
                  onApplyPiiSuggestion={handleApplyPiiSuggestion}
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
              cropRect={activeCropRect}
              cropDims={activeCropDims}
              onApplyCrop={applyActiveCrop}
              onCancelCrop={() => {
                setCropDraft(null);
                setCropDirty(false);
                setToolMode('redact');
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
              piiScanResult={activePiiScan}
              piiSuggestions={activePiiSuggestions}
              piiScanning={piiScanning}
              hasIgnoredPii={ignoredPiiIds.length > 0}
              onScanPii={() => void handleScanActivePagePii()}
              onApplyPiiSuggestion={handleApplyPiiSuggestion}
              onApplyAllPii={handleApplyAllPii}
              onKeywordRedactAll={handleKeywordRedactAll}
              onIgnorePii={(id) => setIgnoredPiiIds((prev) => (prev.includes(id) ? prev : [...prev, id]))}
              onResetIgnoredPii={() => setIgnoredPiiIds([])}
              leakNotice={leakNotice}
            />
          </div>
          </Suspense>
        </div>
      )}
    </div>
  );
}
