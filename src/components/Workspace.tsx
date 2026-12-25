import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  CreditCard,
  Download,
  EyeOff,
  FileText,
  FileUp,
  FolderOpen,
  Keyboard,
  Layers,
  Link2,
  Lock,
  Minimize2,
  Redo2,
  Undo2,
  X,
} from 'lucide-react';
import type {
  BlurVariant,
  DocumentPage,
  ExportArtifact,
  ExportFormat,
  ExportMode,
  MaskChar,
  NormalizedRect,
  PatternVariant,
  PerFileExportSummary,
  RedactionBox,
  RedactionMode,
  WatermarkLayer,
  WatermarkStyle,
} from '../lib/types';
import { LARGE_BATCH_BYTES_THRESHOLD, LARGE_BATCH_PAGE_THRESHOLD } from '../lib/constants';
import { trackToolEvent } from '../lib/analytics';
import {
  buildWatermarkShareUrl,
  MAX_PRESET_TEXT_LEN,
  parseWatermarkPresetFromHash,
} from '../lib/urlPresets';
import { SessionRamVault, type SealedPayload } from '../lib/ramVault';
import type { LockedPdfPromptFile } from '../lib/ingest';
import { doesLayerApplyToPage } from '../lib/compositor';
import { isLayerBlank } from '../lib/watermark/textFormat';
import {
  clamp01,
  fitCropRectToAspectRatio,
  getOrientedDimensions,
  isNearFullCrop,
  rectsIntersect,
  resolveCropAspectRatio,
  rotateStep,
  type CropAspectPreset,
} from '../lib/geometry';
import {
  isActivationControlTarget,
  isArrowControlTarget,
  isEditableTarget,
  resolveStudioShortcutAction,
  STUDIO_SHORTCUT_GROUPS,
  type StudioRedactPointerTool,
} from '../lib/shortcuts';
import {
  isColorFillMode,
  resolveColorSelectionPatch,
  resolveSolidColorMode,
} from '../lib/redact/fill';
import { projectPiiSuggestions, type ProjectedPiiSuggestion } from '../lib/pii/projection';
import { scanPagesWithVault } from '../lib/pii/scanWithVault';
import {
  countReadableSecrets,
  FIXABLE_FINDING_KINDS,
  PRE_EXPORT_FINDING,
  WEAK_REDACTION_MODES,
  type PreExportFinding,
  type PreExportReport,
} from '../lib/preExportCheck';
import { PRE_EXPORT_COPY } from '../lib/preExportCopy';
import type { PreExportCheckControls } from './PreExportCheckPanel';
import { changedPageIds, usePageThumbnails, withThumbnail } from './usePageThumbnails';
import { usePiiScans } from './usePiiScans';
import { usePreExportCheck } from './usePreExportCheck';
import {
  buildLayerForStyle,
  startingLayers,
  layersWithoutPage,
  formatDefaultDate,
  getDefaultWatermarkPos,
  WATERMARK_TYPES,
} from '../lib/presets';
import type { ExportReceiptSummary, InspectorTab } from './InspectorPanel';
import { IntakeSpecimenPreview } from './IntakeSpecimenPreview';
import { MobileBottomDock } from './MobileBottomDock';
import { MobilePagesSheet } from './MobilePagesSheet';
import { OfflineStatusPill } from './OfflineStatusPill';
import { PresetThumb, type PresetThumbKind } from './PresetThumb';
import type { StageToolMode } from './StageCanvas';
import { COMMON_COPY } from '../copy/common';
import { WORKSPACE_COPY } from '../copy/workspace';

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

function inferExportFormatFromPages(pages: DocumentPage[]): Exclude<ExportFormat, 'zip'> {
  if (pages.length === 0) return 'pdf';
  if (pages.some((p) => p.sourceType === 'pdf')) return 'pdf';
  const allPng = pages.every(
    (p) => p.sourceBlob.type === 'image/png' || p.sourceName.toLowerCase().endsWith('.png')
  );
  return allPng ? 'png' : 'jpg';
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
  lockExportFormat?: boolean;
  initialPdfPasswordEnabled?: boolean;
  getInitialPassword?: (blob: Blob) => Promise<string | undefined>;
  studioBadge?: string;
  studioHeadline?: string;
  initialFiles?: File[];
  leakNotice?: string | null;
}

const MAX_HISTORY = 40;
const DEFAULT_CROP_RECT: NormalizedRect = { x: 0.08, y: 0.08, width: 0.84, height: 0.84 };
const FULL_CROP_RECT: NormalizedRect = { x: 0, y: 0, width: 1, height: 1 };
const NOTHING_IGNORED: ReadonlySet<string> = new Set();
const INTAKE_REDACT_STYLES: Array<{
  id: Extract<PresetThumbKind, 'solid-black' | 'solid-white' | 'auto-bg' | 'pixelate'>;
  label: string;
  hint: string;
  mode: RedactionMode;
  color: string;
}> = [
  { id: 'solid-black', label: WORKSPACE_COPY.start.solidBlack, hint: WORKSPACE_COPY.start.solidBlackHint, mode: 'solid-black', color: '#000000' },
  { id: 'solid-white', label: WORKSPACE_COPY.start.solidWhite, hint: WORKSPACE_COPY.start.solidWhiteHint, mode: 'solid-white', color: '#ffffff' },
  { id: 'auto-bg', label: WORKSPACE_COPY.start.matchPaper, hint: WORKSPACE_COPY.start.matchPaperHint, mode: 'auto-bg', color: '#ffffff' },
  { id: 'pixelate', label: COMMON_COPY.cover.blockBlur, hint: WORKSPACE_COPY.start.blockBlurHint, mode: 'pixelate', color: '#000000' },
];
const INTAKE_SIZE_PRESETS: Array<{
  thumb: Extract<PresetThumbKind, 'size-500kb' | 'size-1mb' | 'size-2mb' | 'size-5mb'>;
  label: string;
  hint: string;
  bytes: number;
}> = [
  { thumb: 'size-500kb', label: COMMON_COPY.sizes.under500kb, hint: WORKSPACE_COPY.start.under500kbHint, bytes: 500_000 },
  { thumb: 'size-1mb', label: COMMON_COPY.sizes.under1mb, hint: WORKSPACE_COPY.start.under1mbHint, bytes: 1_000_000 },
  { thumb: 'size-2mb', label: COMMON_COPY.sizes.under2mb, hint: WORKSPACE_COPY.start.under2mbHint, bytes: 2_000_000 },
  { thumb: 'size-5mb', label: COMMON_COPY.sizes.under5mb, hint: WORKSPACE_COPY.start.under5mbHint, bytes: 5_000_000 },
];

function presetTileClass(selected: boolean): string {
  return `flex cursor-pointer items-center gap-2.5 rounded-xl border p-2.5 text-left transition-[border-color,background-color,box-shadow,color] sm:p-3 ${
    selected
      ? 'border-slate-900 bg-[#55abff] text-slate-950 shadow-[0_2px_0_#0f172a]'
      : 'border-[#cfe2fb] bg-[#f5f9ff] text-slate-800 hover:border-[#55abff] hover:bg-[#eaf2ff]'
  }`;
}

export function Workspace({
  initialTab = 'watermark',
  initialToolMode = 'preview',
  initialWatermarkStyle = 'palang',
  initialWatermarkEnabled = false,
  initialTargetBytes = null,
  initialExportFormat = 'pdf',
  lockExportFormat = false,
  initialPdfPasswordEnabled = false,
  getInitialPassword,
  studioBadge = 'STUDIO',
  studioHeadline = WORKSPACE_COPY.start.headline,
  initialFiles,
  leakNotice = null,
}: WorkspaceProps = {}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const studioRootRef = useRef<HTMLDivElement | null>(null);
  const errorAlertRef = useRef<HTMLDivElement | null>(null);
  const pagesTriggerRef = useRef<HTMLButtonElement | null>(null);
  const shortcutsDialogRef = useRef<HTMLDialogElement | null>(null);
  const shortcutsCloseRef = useRef<HTMLButtonElement | null>(null);
  const shortcutsPrevFocusRef = useRef<HTMLElement | null>(null);
  const cropOriginRef = useRef<{ tab: InspectorTab; toolMode: StageToolMode }>({
    tab: initialTab,
    toolMode: initialToolMode === 'crop' ? 'preview' : initialToolMode,
  });
  const handleTrySampleRef = useRef<(skipSampleLayers?: boolean) => void>(() => {});
  const handleIncomingFilesRef = useRef<(fileList: FileList | File[]) => void>(() => {});
  const pointerOverCanvasRef = useRef<boolean>(false);
  const latestShortcutDispatchRef = useRef<(e: KeyboardEvent) => void>(() => {});
  const lastCoalesceRef = useRef<{ key: string; at: number } | null>(null);
  const consumedInitialFilesRef = useRef<File[] | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [stageZoom, setStageZoom] = useState<number>(1);
  const [redactPointerTool, setRedactPointerTool] = useState<StudioRedactPointerTool>('draw');
  const [spacePanHeld, setSpacePanHeld] = useState<boolean>(false);
  const [shortcutsHelpOpen, setShortcutsHelpOpen] = useState<boolean>(false);
  const [estimatedCropBytes, setEstimatedCropBytes] = useState<number | null>(null);
  const [cropAspectPreset, setCropAspectPreset] = useState<CropAspectPreset>('free');
  const [mobilePagesOpen, setMobilePagesOpen] = useState<boolean>(false);
  const [mobileIntakePresetsOpen, setMobileIntakePresetsOpen] = useState<boolean>(false);
  const [presetNotice, setPresetNotice] = useState<boolean>(false);
  const [requestLinkOpen, setRequestLinkOpen] = useState<boolean>(false);
  const [reqPurpose, setReqPurpose] = useState<string>('');
  const [reqRecipient, setReqRecipient] = useState<string>('');
  const [reqStyle, setReqStyle] = useState<WatermarkStyle>('palang');
  const [reqCopyState, setReqCopyState] = useState<'idle' | 'copied' | 'fallback'>('idle');
  const [reqFallbackUrl, setReqFallbackUrl] = useState<string>('');
  const hashPresetCheckedRef = useRef<boolean>(false);
  const applyHashPresetRef = useRef<(fromHashChange: boolean) => boolean>(() => false);
  const reqCopyTimerRef = useRef<number | null>(null);
  const [mobileKeyboardOpen, setMobileKeyboardOpen] = useState<boolean>(false);
  const [isDesktopLg, setIsDesktopLg] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => {
      setIsDesktopLg(mq.matches);
      if (mq.matches) {
        setMobilePagesOpen(false);
        setMobileKeyboardOpen(false);
      }
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (isDesktopLg) return;
    const isTextInput = (el: EventTarget | null): boolean => {
      if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return false;
      if (el instanceof HTMLTextAreaElement) return true;
      const t = el.type.toLowerCase();
      return t === 'text' || t === 'search' || t === 'number' || t === 'email' || t === 'url' || t === 'tel';
    };
    let focusedText = false;
    let focusTimer: ReturnType<typeof setTimeout> | null = null;
    const sync = () => {
      const vv = window.visualViewport;
      const shrunk = vv ? vv.height < window.innerHeight * 0.78 : false;
      setMobileKeyboardOpen(focusedText || shrunk);
    };
    const onFocusIn = (e: FocusEvent) => {
      if (isTextInput(e.target)) {
        focusedText = true;
        sync();
      }
    };
    const onFocusOut = () => {
      if (focusTimer) clearTimeout(focusTimer);
      focusTimer = setTimeout(() => {
        focusedText = isTextInput(document.activeElement);
        sync();
      }, 60);
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    window.visualViewport?.addEventListener('resize', sync);
    window.addEventListener('resize', sync);
    sync();
    return () => {
      if (focusTimer) clearTimeout(focusTimer);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      window.visualViewport?.removeEventListener('resize', sync);
      window.removeEventListener('resize', sync);
    };
  }, [isDesktopLg]);

  const closeMobilePages = useCallback(() => {
    setMobilePagesOpen(false);
    requestAnimationFrame(() => pagesTriggerRef.current?.focus());
  }, []);

  const [history, setHistory] = useState<StudioHistory>(() => {
    const initialLayers = startingLayers(initialWatermarkStyle, initialWatermarkEnabled, formatDefaultDate());
    return {
      present: {
        pages: [],
        layers: initialLayers,
        activePageId: null,
        activeLayerId: initialLayers[0]?.id ?? null,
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
  const [toolMode, setToolMode] = useState<StageToolMode>(
    initialTab === 'export' && initialToolMode === 'preview' ? 'inspect' : initialToolMode
  );
  const [activeRedactionMode, setActiveRedactionMode] = useState<RedactionMode>('solid-black');
  const [activeRedactionColor, setActiveRedactionColor] = useState<string>('#000000');
  const [activeBlurBlockSize, setActiveBlurBlockSize] = useState<number>(18);
  const [activeBlurVariant, setActiveBlurVariant] = useState<BlurVariant>('mosaic');
  const [activePatternVariant, setActivePatternVariant] = useState<PatternVariant>('hatch');
  const [activeMaskChar, setActiveMaskChar] = useState<MaskChar>('*');
  const [eyedropperActive, setEyedropperActive] = useState<boolean>(false);
  const [selectedRedactionIds, setSelectedRedactionIds] = useState<string[]>([]);

  const [exportFormat, setExportFormat] = useState<Exclude<ExportFormat, 'zip'>>(initialExportFormat);
  const [exportMode, setExportMode] = useState<ExportMode>('combined');
  const [formatTouched, setFormatTouched] = useState<boolean>(false);
  const [bundleZip, setBundleZip] = useState<boolean>(false);
  const [hasCompletedExport, setHasCompletedExport] = useState<boolean>(false);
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
  const [exportStep, setExportStep] = useState<{ current: number; total: number } | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState<boolean>(false);
  const [lastExportSummary, setLastExportSummary] = useState<ExportReceiptSummary | null>(null);
  const [pendingBlockedExport, setPendingBlockedExport] = useState<{
    artifact?: ExportArtifact;
    sealedBlob?: SealedPayload | Blob;
    bundleFiles?: Array<{ filename: string; blob: Blob }>;
    sealedBundleFiles?: Array<{ filename: string; mime: string; sealed: SealedPayload | Blob }>;
    perFileSummaries?: PerFileExportSummary[];
    isPerDocument?: boolean;
    edits?: number;
    filename: string;
    mime: string;
    totalBytes: number;
    lowResolutionWarning: boolean;
    usedMaxEdge: number;
    verification?: ExportArtifact['verification'];
    reason: string;
    targetBytes: number | null;
    resolvedFormat: ExportFormat;
    isOverBudget?: boolean;
    isVerificationBlocked?: boolean;
    readableSecrets?: number;
  } | null>(null);
  const ramVaultRef = useRef<SessionRamVault>(new SessionRamVault());
  const preExport = usePreExportCheck();
  const dismissPreExportReport = preExport.dismiss;
  /** Raised on every change that can alter what an export would show; `session` only when it is discarded. */
  const contentRevisionRef = useRef({ edits: 0, session: 0 });
  /** An earlier check result no longer applies once the document changed. */
  const noteContentChange = useCallback(() => {
    contentRevisionRef.current.edits += 1;
    dismissPreExportReport();
    setLastExportSummary((receipt) => (receipt && !receipt.outdated ? { ...receipt, outdated: true } : receipt));
  }, [dismissPreExportReport]);
  /** Shows the receipt of a file made from the content as it was at edit number `edits`. */
  function showReceipt(receipt: ExportReceiptSummary, edits: number) {
    setLastExportSummary({ ...receipt, outdated: contentRevisionRef.current.edits !== edits });
    setHasCompletedExport(true);
  }
  /** Set from the click until the export ends, so a second click cannot start another one. */
  const exportInFlightRef = useRef(false);
  /** Set while unsealing a paused export so concurrent clicks cannot race IV zeroing. */
  const unsealInFlightRef = useRef(false);
  const pendingBlockedExportRef = useRef(pendingBlockedExport);
  pendingBlockedExportRef.current = pendingBlockedExport;
  const zeroSealedIv = useCallback((sealed: SealedPayload | Blob | undefined) => {
    if (sealed && !(sealed instanceof Blob)) sealed.iv.fill(0);
  }, []);
  const [pdfPasswordEnabled, setPdfPasswordEnabled] = useState<boolean>(initialPdfPasswordEnabled);
  const [pdfPassword, setPdfPassword] = useState<string>('');
  const [lockedPdfFiles, setLockedPdfFiles] = useState<LockedPdfPromptFile[]>([]);
  const [unlockInputs, setUnlockInputs] = useState<Record<string, string>>({});
  const getPdfPassword = useCallback(
    (blob: Blob) => ramVaultRef.current.getPassword(blob),
    []
  );
  const clearPendingExport = useCallback(() => {
    pendingBlockedExportRef.current = null;
    setPendingBlockedExport((prev) => {
      zeroSealedIv(prev?.sealedBlob);
      if (prev?.sealedBundleFiles) {
        for (const item of prev.sealedBundleFiles) zeroSealedIv(item.sealed);
      }
      return null;
    });
  }, [zeroSealedIv]);

  const piiScans = usePiiScans(ramVaultRef);
  const piiScansByPage = piiScans.scansByPage;
  const [ignoredPiiIds, setIgnoredPiiIds] = useState<string[]>([]);
  const [piiScanning, setPiiScanning] = useState<boolean>(false);

  const uniqueSourceCount = useMemo(
    () => new Set(pages.map((p) => p.sourceFileId || p.sourceBlob)).size,
    [pages]
  );

  const activeIndex = Math.max(
    0,
    activePageId ? pages.findIndex((p) => p.id === activePageId) : 0
  );
  const activePage = pages[activeIndex] ?? null;
  const activeLayer = layers.find((l) => l.id === activeLayerId) ?? layers[0] ?? null;

  const ignoredPiiSet = useMemo(() => new Set(ignoredPiiIds), [ignoredPiiIds]);
  const activeSelectedRedactionIds = useMemo(() => {
    if (!activePage || selectedRedactionIds.length === 0) return [];
    const ids = new Set(activePage.redactions.map((b) => b.id));
    return selectedRedactionIds.filter((id) => ids.has(id));
  }, [activePage, selectedRedactionIds]);
  const activePiiScan = activePage ? piiScansByPage[activePage.id] ?? null : null;
  const activePiiSuggestions = useMemo(
    () => projectPiiSuggestions(activePiiScan?.matches, activePage, ignoredPiiSet),
    [activePiiScan, activePage, ignoredPiiSet]
  );
  const activeIgnoredPiiIds = useMemo(
    () =>
      projectPiiSuggestions(activePiiScan?.matches, activePage, NOTHING_IGNORED)
        .map(({ id }) => id)
        .filter((id) => ignoredPiiSet.has(id)),
    [activePiiScan, activePage, ignoredPiiSet]
  );

  const pagesRef = useRef<DocumentPage[]>(pages);
  pagesRef.current = pages;

  const showStatusToast = useCallback((message: string) => {
    setStatusToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setStatusToast(null), 2600);
  }, []);

  useEffect(
    () => () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    },
    []
  );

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
      clearPendingExport();
      noteContentChange();
    },
    [clearPendingExport, noteContentChange]
  );

  /** Undo and redo steps get the new preview too, or going back to one would bring back an outdated picture. */
  const showThumbnail = useCallback((drawn: DocumentPage, thumbnailUrl: string) => {
    const update = (step: StudioSnapshot) => ({ ...step, pages: withThumbnail(step.pages, drawn, thumbnailUrl) });
    setHistory(({ past, present, future }) => ({
      past: past.map(update),
      present: update(present),
      future: future.map(update),
    }));
  }, []);
  const thumbnails = usePageThumbnails(pagesRef, ramVaultRef, showThumbnail);
  const refreshThumbnails = thumbnails.refresh;

  useEffect(() => {
    const dialog = shortcutsDialogRef.current;
    if (!shortcutsHelpOpen || !dialog) return;
    shortcutsPrevFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!dialog.open) {
      dialog.showModal();
    }
    const focusTimer = requestAnimationFrame(() => {
      shortcutsCloseRef.current?.focus();
    });

    return () => {
      cancelAnimationFrame(focusTimer);
      if (dialog.open) dialog.close();
      document.body.style.overflow = prevOverflow;
      shortcutsPrevFocusRef.current?.focus();
      shortcutsPrevFocusRef.current = null;
    };
  }, [shortcutsHelpOpen]);

  const handleUndo = useCallback(() => {
    const target = history.past.at(-1);
    if (!target) return;
    lastCoalesceRef.current = null;
    refreshThumbnails(changedPageIds(history.present.pages, target.pages));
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
    setCropAspectPreset('free');
    setEyedropperActive(false);
    setSelectedRedactionIds([]);
    setToolMode((cur) => (cur === 'crop' ? cropOriginRef.current.toolMode : cur));
    noteContentChange();
    showStatusToast(WORKSPACE_COPY.toast.undone);
  }, [history.past, history.present, noteContentChange, refreshThumbnails, showStatusToast]);

  const handleRedo = useCallback(() => {
    const target = history.future.at(0);
    if (!target) return;
    lastCoalesceRef.current = null;
    refreshThumbnails(changedPageIds(history.present.pages, target.pages));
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
    setCropAspectPreset('free');
    setEyedropperActive(false);
    setSelectedRedactionIds([]);
    setToolMode((cur) => (cur === 'crop' ? cropOriginRef.current.toolMode : cur));
    noteContentChange();
    showStatusToast(WORKSPACE_COPY.toast.redone);
  }, [history.future, history.present, noteContentChange, refreshThumbnails, showStatusToast]);

  useEffect(() => {
    function onWindowKeyDown(e: KeyboardEvent) {
      latestShortcutDispatchRef.current(e);
    }
    function onWindowKeyUp(e: KeyboardEvent) {
      if (e.key === ' ' || e.code === 'Space') {
        setSpacePanHeld(false);
      }
    }
    function onWindowBlur() {
      setSpacePanHeld(false);
    }
    window.addEventListener('keydown', onWindowKeyDown);
    window.addEventListener('keyup', onWindowKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onWindowKeyDown);
      window.removeEventListener('keyup', onWindowKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, []);

  useEffect(() => {
    if (activeTab !== 'redact' || toolMode !== 'redact') {
      setEyedropperActive(false);
      setSpacePanHeld(false);
    }
  }, [activeTab, toolMode]);

  useEffect(() => {
    setEyedropperActive(false);
  }, [activePageId]);

  useEffect(() => {
    if (errors.length > 0 && errorAlertRef.current) {
      errorAlertRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [errors]);

  useEffect(() => {
    return () => {
      if (reqCopyTimerRef.current !== null) window.clearTimeout(reqCopyTimerRef.current);
    };
  }, []);

  const applyHashPreset = (fromHashChange: boolean): boolean => {
    const win = window as Window & { __rdPendingPresetHash?: string };
    const pendingHash = fromHashChange ? undefined : win.__rdPendingPresetHash;
    if (!fromHashChange && pendingHash !== undefined) {
      delete win.__rdPendingPresetHash;
    }
    if (initialFiles?.length) return false;
    const preset = parseWatermarkPresetFromHash(pendingHash ?? window.location.hash);
    if (!preset) return false;
    const base = buildLayerForStyle(preset.style ?? initialWatermarkStyle, formatDefaultDate());
    const presetLayer: WatermarkLayer = {
      ...base,
      enabled: true,
      text: preset.purpose || base.text,
      recipient: preset.recipient,
      pageScope: 'all',
      pageIds: [],
    };
    if (fromHashChange && pagesRef.current.length > 0) {
      if (cropDirty) {
        setCropDraft(null);
        setCropDirty(false);
      }
      applyStudioEdit((cur) => ({
        ...cur,
        layers: [presetLayer],
        activeLayerId: presetLayer.id,
      }));
      noteContentChange();
      setActiveTab('watermark');
      setToolMode('preview');
      showStatusToast(WORKSPACE_COPY.requestLink.updated);
    } else {
      setHistory((cur) => ({
        ...cur,
        present: {
          ...cur.present,
          layers: [presetLayer],
          activeLayerId: presetLayer.id,
        },
      }));
      setActiveTab('watermark');
      setToolMode('preview');
      setPresetNotice(true);
    }
    try {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    } catch {
      // Ignore restricted history contexts.
    }
    return true;
  };
  applyHashPresetRef.current = applyHashPreset;

  useEffect(() => {
    const win = window as Window & {
      __rdWorkspaceHydrated?: boolean;
      __rdPendingSample?: string | null;
      __rdPendingFiles?: { target: string; files: File[] } | null;
    };
    win.__rdWorkspaceHydrated = true;

    let skipSampleLayers = false;
    if (!hashPresetCheckedRef.current) {
      hashPresetCheckedRef.current = true;
      skipSampleLayers = applyHashPresetRef.current(false);
    }
    const pendingFiles = win.__rdPendingFiles;
    if (pendingFiles?.target === 'workspace' && pendingFiles.files.length > 0) {
      win.__rdPendingFiles = null;
      win.__rdPendingSample = null;
      handleIncomingFilesRef.current(pendingFiles.files);
    } else {
      const pending = win.__rdPendingSample;
      if (pending === 'dropzone' || pending === 'specimen') {
        win.__rdPendingSample = null;
        handleTrySampleRef.current(skipSampleLayers);
      }
    }

    const onHashChange = () => {
      applyHashPresetRef.current(true);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  function handleResetToHome() {
    thumbnails.reset();
    lastCoalesceRef.current = null;
    const freshLayers = startingLayers(initialWatermarkStyle, initialWatermarkEnabled, formatDefaultDate());
    setHistory({
      present: {
        pages: [],
        layers: freshLayers,
        activePageId: null,
        activeLayerId: freshLayers[0]?.id ?? null,
      },
      past: [],
      future: [],
    });
    setCropDraft(null);
    setCropDirty(false);
    setEyedropperActive(false);
    setSpacePanHeld(false);
    setStageZoom(1);
    setRedactPointerTool('draw');
    setShortcutsHelpOpen(false);
    setSelectedRedactionIds([]);
    setLastExportSummary(null);
    clearPendingExport();
    contentRevisionRef.current.session += 1;
    noteContentChange();
    setPdfPasswordEnabled(initialPdfPasswordEnabled);
    setPdfPassword('');
    setLockedPdfFiles([]);
    setUnlockInputs({});
    ramVaultRef.current.clearAll();
    setConfirmResetOpen(false);
    setPresetNotice(false);
    setStatusToast(null);
    setExportStep(null);
    piiScans.reset();
    setIgnoredPiiIds([]);
    setPiiScanning(false);
    setErrors([]);
    setFilenameTouched(false);
    setBaseFilename('document-readydoc');
    setFormatTouched(false);
    setExportFormat(initialExportFormat);
    setExportMode('combined');
    setTargetBytes(initialTargetBytes);
    setActiveTab(initialTab);
    setToolMode(initialTab === 'export' && initialToolMode === 'preview' ? 'inspect' : initialToolMode);
  }

  const handleFilesConfirmed = useCallback(
    async (files: File[]) => {
      setIngesting(true);
      setErrors([]);
      setIngestMessage(WORKSPACE_COPY.opening.files);
      // Warm Studio UI chunks in parallel so Studio mounts immediately without Suspense flicker.
      void import('./StageCanvas');
      void import('./InspectorPanel');
      void import('./PageStrip');
      try {
        if (getInitialPassword) {
          for (const f of files) {
            const existing = await getInitialPassword(f);
            if (existing !== undefined && existing.length > 0) {
              await ramVaultRef.current.setPassword(f, existing);
            }
          }
        }
        const passwordSnapshot = await ramVaultRef.current.exportPasswordSnapshot(files);
        const { ingestFiles } = await import('../lib/ingest');
        const result = await ingestFiles(files, (msg) => setIngestMessage(msg), {
          pdfPasswords: passwordSnapshot,
        });
        passwordSnapshot.clear();
        if (result.errors.length > 0) setErrors(result.errors);
        if (result.lockedFiles && result.lockedFiles.length > 0) {
          setLockedPdfFiles((prev) => {
            const merged = new Map<string, LockedPdfPromptFile>();
            for (const item of prev) merged.set(`${item.file.name}:${item.file.size}`, item);
            for (const item of result.lockedFiles!) {
              merged.set(`${item.file.name}:${item.file.size}`, item);
            }
            return Array.from(merged.values());
          });
        }
        if (result.pages.length > 0) {
          const loadedBlobs = new Set<Blob>(result.pages.map((p) => p.sourceBlob));
          setLockedPdfFiles((prev) => prev.filter((item) => !loadedBlobs.has(item.file)));
          for (const p of result.pages) {
            thumbnails.adopt(p.thumbnailUrl);
          }
          if (pagesRef.current.length === 0) {
            if (!filenameTouched) {
              setBaseFilename(deriveBaseName(files[0].name));
            }
            if (!lockExportFormat && !formatTouched) {
              setExportFormat(inferExportFormatFromPages(result.pages));
            }
          }
          updatePresent((cur) => ({
            ...cur,
            pages: [...cur.pages, ...result.pages],
            activePageId: cur.activePageId ?? result.pages[0].id,
          }));
          noteContentChange();
          trackToolEvent('file_added', { page_count: result.pages.length, tool_tab: activeTab });
          // Read every PDF page in the background so the pre-export check (and Hide all) already know them.
          piiScans.scanInBackground(result.pages);
        }
      } finally {
        setIngesting(false);
        setIngestMessage(null);
        setPendingLargeFiles(null);
      }
    },
    [activeTab, filenameTouched, formatTouched, getInitialPassword, lockExportFormat, noteContentChange, piiScans.scanInBackground, thumbnails.adopt, updatePresent]
  );

  function replaceLayers(enabled: boolean) {
    const next = startingLayers(initialWatermarkStyle, enabled, formatDefaultDate());
    updatePresent((cur) => ({ ...cur, layers: next, activeLayerId: next[0]?.id ?? null }));
  }

  /** The start screen offers tools as alternatives, so only the Watermark tool may bring a watermark along. */
  function chooseStartingTool(tab: InspectorTab, mode: StageToolMode) {
    setActiveTab(tab);
    setToolMode(mode);
    setMobileIntakePresetsOpen(false);
    if (tab !== activeTab) {
      setPresetNotice(false);
      replaceLayers(tab === 'watermark' && initialWatermarkEnabled);
    }
  }

  async function handleTrySample(skipSampleLayers = false) {
    if (ingesting) return;
    setErrors([]);
    if (activeTab === 'redact') {
      trackToolEvent('sample_tried', { tool_tab: 'redact' });
      setIngesting(true);
      setIngestMessage(WORKSPACE_COPY.opening.samplePdf);
      try {
        const { createSampleStatementPdfFile } = await import('../lib/sample');
        const sampleFile = await createSampleStatementPdfFile();
        await handleFilesConfirmed([sampleFile]);
      } catch (err) {
        setErrors([err instanceof Error ? err.message : WORKSPACE_COPY.opening.samplePdfFailed]);
        setIngesting(false);
        setIngestMessage(null);
      }
      return;
    }

    setIngesting(true);
    setIngestMessage(WORKSPACE_COPY.opening.sampleId);
    void import('./StageCanvas');
    void import('./InspectorPanel');
    void import('./PageStrip');
    try {
      const { createSampleMockIdPage } = await import('../lib/sample');
      const samplePage = await createSampleMockIdPage();
      thumbnails.adopt(samplePage.thumbnailUrl);
      if (pagesRef.current.length === 0) {
        if (!filenameTouched) {
          setBaseFilename('sample-mock-id-readydoc');
        }
        if (!lockExportFormat && !formatTouched) {
          setExportFormat(inferExportFormatFromPages([samplePage]));
        }
      }
      // The sample shows the tool off, but its watermark must not reach the user's own files.
      const sampleLayers =
        !skipSampleLayers && activeTab === 'watermark' && layers.length === 0
          ? startingLayers(initialWatermarkStyle, true, formatDefaultDate()).map(
              (layer): WatermarkLayer => ({ ...layer, pageScope: 'selected', pageIds: [samplePage.id] })
            )
          : [];
      updatePresent((cur) => ({
        ...cur,
        pages: [...cur.pages, samplePage],
        activePageId: cur.activePageId ?? samplePage.id,
        layers: [...cur.layers, ...sampleLayers],
        activeLayerId: cur.activeLayerId ?? sampleLayers[0]?.id ?? null,
      }));
      noteContentChange();
      trackToolEvent('sample_tried', { tool_tab: activeTab });
    } catch (err) {
      setErrors([err instanceof Error ? err.message : WORKSPACE_COPY.opening.sampleIdFailed]);
    } finally {
      setIngesting(false);
      setIngestMessage(null);
    }
  }

  handleTrySampleRef.current = (skipSampleLayers = false) => {
    void handleTrySample(skipSampleLayers);
  };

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
  handleIncomingFilesRef.current = handleIncomingFiles;

  useEffect(() => {
    if (!initialFiles || initialFiles.length === 0) return;
    if (consumedInitialFilesRef.current === initialFiles) return;
    consumedInitialFilesRef.current = initialFiles;
    void handleFilesConfirmed(initialFiles);
  }, [initialFiles, handleFilesConfirmed]);

  function handleDeletePage(id: string) {
    piiScans.forget(id);
    applyStudioEdit((cur) => {
      const nextPages = cur.pages.filter((p) => p.id !== id);
      // Without pages the start screen is back, where only the Watermark tool brings a watermark along.
      const startsOver = nextPages.length === 0 && activeTab !== 'watermark';
      const nextLayers = startsOver ? [] : layersWithoutPage(cur.layers, id);
      return {
        ...cur,
        pages: nextPages,
        layers: nextLayers,
        activeLayerId: nextLayers.some((l) => l.id === cur.activeLayerId) ? cur.activeLayerId : nextLayers[0]?.id ?? null,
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
      refreshThumbnails([nextPage.id]);
    }
  }

  function applyActiveCrop(crop: NormalizedRect | null) {
    if (!activePage) return;
    const normalizedCrop = crop !== null && isNearFullCrop(crop) ? null : crop;
    if (!normalizedCrop && !activePage.prep.crop) {
      setCropDraft(null);
      setCropDirty(false);
      return;
    }
    const nextPage: DocumentPage = {
      ...activePage,
      prep: { ...activePage.prep, crop: normalizedCrop },
    };
    applyStudioEdit((cur) => ({
      ...cur,
      pages: cur.pages.map((p) => (p.id === nextPage.id ? nextPage : p)),
    }));
    setCropDraft(null);
    setCropDirty(false);
    refreshThumbnails([nextPage.id]);
    if (normalizedCrop) {
      const dims = getOrientedDimensions(activePage.width, activePage.height, nextPage.prep);
      showStatusToast(WORKSPACE_COPY.toast.cropApplied(dims.width, dims.height));
    } else {
      showStatusToast(WORKSPACE_COPY.toast.cropReset);
    }
  }

  function handleExitCropToOrigin() {
    setCropDraft(null);
    setCropDirty(false);
    setEstimatedCropBytes(null);
    setCropAspectPreset('free');
    setActiveTab(cropOriginRef.current.tab);
    setToolMode(cropOriginRef.current.toolMode);
  }

  function handleCancelCrop() {
    handleExitCropToOrigin();
  }

  function handleResetCrop() {
    setCropDraft(FULL_CROP_RECT);
    setCropDirty(true);
    setCropAspectPreset('free');
  }

  function handleCropAspectPresetChange(nextPreset: CropAspectPreset) {
    setCropAspectPreset(nextPreset);
    if (!activePage || nextPreset === 'free') return;
    const baseDims = getOrientedDimensions(activePage.width, activePage.height, {
      ...activePage.prep,
      crop: null,
    });
    const ratio = resolveCropAspectRatio(nextPreset, baseDims.width, baseDims.height);
    if (!ratio) return;
    const current = cropDraft ?? activePage.prep.crop ?? DEFAULT_CROP_RECT;
    setCropDraft(fitCropRectToAspectRatio(current, baseDims.width, baseDims.height, ratio));
    setCropDirty(true);
  }

  function changeToolMode(nextMode: StageToolMode) {
    if (nextMode !== 'redact') setEyedropperActive(false);
    if (toolMode === 'crop') {
      const hadDirtyDraft = cropDirty;
      setCropDraft(null);
      setCropDirty(false);
      setEstimatedCropBytes(null);
      setCropAspectPreset('free');
      if (hadDirtyDraft) {
        showStatusToast(WORKSPACE_COPY.toast.cropDiscarded);
      }
      if (nextMode === 'crop') {
        setActiveTab(cropOriginRef.current.tab);
        setToolMode(cropOriginRef.current.toolMode);
        return;
      }
      setToolMode(nextMode);
      return;
    }

    if (nextMode === 'crop') {
      cropOriginRef.current = {
        tab: activeTab,
        toolMode,
      };
      setCropDraft(activePage?.prep.crop ?? DEFAULT_CROP_RECT);
      setCropDirty(false);
      setToolMode('crop');
      return;
    }

    setToolMode(nextMode);
  }

  function switchStudioMode(nextMode: StageToolMode) {
    if (nextMode === 'crop') {
      changeToolMode('crop');
      return;
    }
    if (nextMode === 'preview') setActiveTab('watermark');
    else if (nextMode === 'redact') setActiveTab('redact');
    else setActiveTab('export');
    changeToolMode(nextMode);
  }

  function selectPageById(id: string) {
    if (toolMode === 'crop') changeToolMode(cropOriginRef.current.toolMode);
    setCropAspectPreset('free');
    updatePresent((cur) => ({ ...cur, activePageId: id }));
    setSelectedRedactionIds([]);
  }

  function handleDuplicateSelectedRedactions() {
    if (!activePage || activeSelectedRedactionIds.length === 0) return;
    const selSet = new Set(activeSelectedRedactionIds);
    const selected = activePage.redactions.filter((b) => selSet.has(b.id));
    if (selected.length === 0) return;
    const clones: RedactionBox[] = selected.map((b) => ({
      ...b,
      id: `red-${Math.random().toString(36).slice(2, 9)}`,
      x: clamp01(Math.min(1 - b.width, b.x + 0.02)),
      y: clamp01(Math.min(1 - b.height, b.y + 0.02)),
    }));
    updateActivePage(
      (p) => ({ ...p, redactions: [...p.redactions, ...clones] }),
      undefined,
      true
    );
    setSelectedRedactionIds(clones.map((c) => c.id));
    showStatusToast(WORKSPACE_COPY.toast.duplicated(clones.length));
  }

  function nudgeActiveWatermark(dx: number, dy: number) {
    if (!activePage || !activeLayer) return;
    if (!activePage.applyWatermark) {
      showStatusToast(COMMON_COPY.mutedOnPage(activeIndex + 1));
      return;
    }
    if (!activeLayer.enabled) {
      showStatusToast(COMMON_COPY.layerHidden);
      return;
    }
    if (!doesLayerApplyToPage(activeLayer, activePage, activeIndex, pages.length)) {
      showStatusToast(WORKSPACE_COPY.toast.layerNotOnPage(activeIndex + 1));
      return;
    }
    if (isLayerBlank(activeLayer)) {
      showStatusToast(COMMON_COPY.emptyWatermark);
      return;
    }
    if (activeLayer.style === 'tiled') {
      showStatusToast(WORKSPACE_COPY.toast.tiledRepeats);
      return;
    }
    const curPos = getDefaultWatermarkPos(activeLayer);
    const nextX = clamp01(curPos.x + dx);
    const nextY = clamp01(curPos.y + dy);
    applyStudioEdit(
      (cur) => ({
        ...cur,
        layers: cur.layers.map((l) =>
          l.id === activeLayer.id ? { ...l, posX: nextX, posY: nextY } : l
        ),
      }),
      `wm-move-${activeLayer.id}`
    );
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

  /** One box per line of text, so a wrapped secret does not black out what stands beside it. */
  function buildRedactionBoxesFromSuggestion(
    suggestion: ProjectedPiiSuggestion,
    customLabel?: string
  ): RedactionBox[] {
    const mode: RedactionMode =
      activeRedactionMode === 'pixelate' ||
      activeRedactionMode === 'auto-bg' ||
      activeRedactionMode === 'pattern' ||
      activeRedactionMode === 'mask-stars'
        ? activeRedactionMode
        : resolveSolidColorMode(activeRedactionColor);
    const includeColor = isColorFillMode(mode);
    return suggestion.parts.map(({ box }) => ({
      id: `box-${Math.random().toString(36).slice(2, 9)}`,
      ...box,
      mode,
      color: includeColor ? activeRedactionColor : undefined,
      blurBlockSize: mode === 'pixelate' ? activeBlurBlockSize : undefined,
      blurVariant: mode === 'pixelate' ? activeBlurVariant : undefined,
      patternVariant: mode === 'pattern' ? activePatternVariant : undefined,
      maskChar: mode === 'mask-stars' ? activeMaskChar : undefined,
      label: customLabel ?? `${suggestion.label} · ${suggestion.maskedPreview}`,
    }));
  }

  function handleSampleColorFromDocument(hex: string) {
    const normalized = hex.trim().toLowerCase();
    setActiveRedactionColor(normalized);
    if (activeSelectedRedactionIds.length > 0 && activePage) {
      const selSet = new Set(activeSelectedRedactionIds);
      const allPattern = activePage.redactions
        .filter((b) => selSet.has(b.id))
        .every((b) => b.mode === 'pattern');
      setActiveRedactionMode(allPattern ? 'pattern' : resolveSolidColorMode(normalized));
      updateActivePage(
        (p) => ({
          ...p,
          redactions: p.redactions.map((b) =>
            selSet.has(b.id) ? { ...b, ...resolveColorSelectionPatch(normalized, b.mode) } : b
          ),
        }),
        `redaction-sample-${activeSelectedRedactionIds.length}`,
        true
      );
    } else if (activeRedactionMode !== 'pattern') {
      setActiveRedactionMode(resolveSolidColorMode(normalized));
    }
    setEyedropperActive(false);
    showStatusToast(WORKSPACE_COPY.toast.sampled(normalized.toUpperCase()));
  }

  async function handleScanActivePagePii() {
    if (!activePage || activePage.sourceType !== 'pdf') return;
    setPiiScanning(true);
    setErrors([]);
    try {
      await piiScans.scanPages([activePage], { force: true });
    } catch (err) {
      setErrors([err instanceof Error ? err.message : WORKSPACE_COPY.errors.scanFailed]);
    } finally {
      setPiiScanning(false);
    }
  }

  function handleApplyPiiSuggestion(suggestion: ProjectedPiiSuggestion) {
    const newBoxes = buildRedactionBoxesFromSuggestion(suggestion);
    updateActivePage(
      (p) => ({ ...p, redactions: [...p.redactions, ...newBoxes] }),
      undefined,
      true
    );
    setSelectedRedactionIds(newBoxes.map((b) => b.id));
    setToolMode('redact');
  }

  function handleApplyAllPii() {
    if (!activePage || activePiiSuggestions.length === 0) return;
    const newBoxes = activePiiSuggestions.flatMap((s) => buildRedactionBoxesFromSuggestion(s));
    updateActivePage(
      (p) => ({ ...p, redactions: [...p.redactions, ...newBoxes] }),
      undefined,
      true
    );
    setSelectedRedactionIds(newBoxes.map((b) => b.id));
    setToolMode('redact');
  }

  const handleUpdateRedactions = useCallback(
    (ids: string[], patch: Partial<RedactionBox>) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const coalesce = ids.length === 1 ? `redaction-${ids[0]}` : `redaction-batch-${ids.length}`;
      updateActivePage(
        (p) => ({
          ...p,
          redactions: p.redactions.map((b) => (idSet.has(b.id) ? { ...b, ...patch } : b)),
        }),
        coalesce,
        true
      );
    },
    [updateActivePage]
  );

  const handleMoveRedactionsGroup = useCallback(
    (updates: Array<{ id: string; x: number; y: number }>) => {
      if (updates.length === 0) return;
      const byId = new Map(updates.map((u) => [u.id, u]));
      updateActivePage(
        (p) => ({
          ...p,
          redactions: p.redactions.map((b) => {
            const next = byId.get(b.id);
            return next ? { ...b, x: next.x, y: next.y } : b;
          }),
        }),
        `redaction-group-move-${updates.length}`
      );
    },
    [updateActivePage]
  );

  const handleDeleteRedactions = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      updateActivePage(
        (p) => ({
          ...p,
          redactions: p.redactions.filter((b) => !idSet.has(b.id)),
        }),
        undefined,
        true
      );
      setSelectedRedactionIds((cur) => cur.filter((id) => !idSet.has(id)));
      if (ids.length > 1) {
        showStatusToast(WORKSPACE_COPY.toast.removed(ids.length));
      }
    },
    [showStatusToast, updateActivePage]
  );

  async function handleKeywordRedactAll(query: string): Promise<{ boxCount: number; pageCount: number }> {
    const pdfPages = pagesRef.current.filter((p) => p.sourceType === 'pdf');
    if (pdfPages.length === 0 || !query.trim()) return { boxCount: 0, pageCount: 0 };

    try {
      const { searchDocumentPagesForKeyword } = await import('../lib/pii/pdfTextScanner');
      const pwSnap = await ramVaultRef.current.exportPasswordSnapshot(
        Array.from(new Set(pdfPages.map((p) => p.sourceBlob)))
      );
      let matchesByPage: Record<string, import('../lib/pii/types').PiiMatch[]>;
      try {
        const res = await searchDocumentPagesForKeyword(pdfPages, query, undefined, pwSnap);
        matchesByPage = res.matchesByPage;
      } finally {
        pwSnap.clear();
      }

      let boxCount = 0;
      let pageCount = 0;
      const boxesByPageId = new Map<string, RedactionBox[]>();
      const keywordLabel = WORKSPACE_COPY.suggestion.match(query.trim());

      for (const page of pdfPages) {
        const rawMatches = matchesByPage[page.id];
        if (!rawMatches || rawMatches.length === 0) continue;
        const projected = projectPiiSuggestions(rawMatches, page, ignoredPiiSet);
        if (projected.length === 0) continue;
        pageCount += 1;
        boxCount += projected.length;
        boxesByPageId.set(
          page.id,
          projected.flatMap((s) => buildRedactionBoxesFromSuggestion(s, keywordLabel))
        );
      }

      if (boxCount > 0) {
        applyStudioEdit((cur) => ({
          ...cur,
          pages: cur.pages.map((p) => {
            const extra = boxesByPageId.get(p.id);
            return extra ? { ...p, redactions: [...p.redactions, ...extra] } : p;
          }),
        }));
        refreshThumbnails(boxesByPageId.keys());
        const activeExtras = activePage ? boxesByPageId.get(activePage.id) : undefined;
        if (activeExtras?.length) {
          setSelectedRedactionIds(activeExtras.map((b) => b.id));
        }
        setToolMode('redact');
      }

      return { boxCount, pageCount };
    } catch (err) {
      throw new Error(
        err instanceof Error ? err.message : WORKSPACE_COPY.errors.searchFailed
      );
    }
  }

  function deliverExportArtifact(
    artifact: ExportArtifact,
    usedTargetBytes: number | null,
    resolvedFormat: ExportFormat,
    unverifiedOverride = false,
    edits = contentRevisionRef.current.edits,
    readableSecrets?: number
  ) {
    const files =
      artifact.extraFiles && artifact.extraFiles.length > 0
        ? artifact.extraFiles
        : [{ filename: artifact.filename, blob: artifact.blob }];

    if (artifact.extraFiles && artifact.extraFiles.length > 0) {
      artifact.extraFiles.forEach((f, idx) => {
        setTimeout(() => triggerBlobDownload(f.blob, f.filename), idx * 180);
      });
    } else {
      triggerBlobDownload(artifact.blob, artifact.filename);
    }

    clearPendingExport();
    showReceipt(
      {
        filename: artifact.filename,
        fileCount: files.length,
        totalBytes: artifact.totalBytes,
        targetBytes: usedTargetBytes,
        lowRes: artifact.lowResolutionWarning,
        unverifiedOverride,
        readableSecrets,
        verification: artifact.verification,
        files,
        perFileSummaries: artifact.perFileSummaries,
      },
      edits
    );
    trackToolEvent('export_downloaded', {
      format: resolvedFormat,
      page_count: pagesRef.current.length,
      unverified_override: unverifiedOverride,
    });
    showStatusToast(
      unverifiedOverride
        ? WORKSPACE_COPY.toast.downloadedOverride
        : WORKSPACE_COPY.toast.downloaded(files.length, artifact.filename)
    );
  }

  async function handleDownloadBlockedAnyway() {
    const blocked = pendingBlockedExportRef.current;
    if (!blocked || unsealInFlightRef.current) return;
    const startSession = contentRevisionRef.current.session;
    unsealInFlightRef.current = true;
    try {
      if (blocked.isPerDocument) {
        let files = blocked.bundleFiles;
        if (!files && blocked.sealedBundleFiles) {
          try {
            files = await Promise.all(
              blocked.sealedBundleFiles.map(async (item) => ({
                filename: item.filename,
                blob: await ramVaultRef.current.unsealBlob(item.sealed, item.mime),
              }))
            );
          } catch (err) {
            clearPendingExport();
            setErrors([err instanceof Error ? err.message : WORKSPACE_COPY.errors.unsealFailed]);
            return;
          } finally {
            for (const item of blocked.sealedBundleFiles) zeroSealedIv(item.sealed);
          }
        }
        // Abort if user dismissed, changed options, or reset while unsealing.
        if (
          pendingBlockedExportRef.current !== blocked ||
          contentRevisionRef.current.session !== startSession
        ) {
          return;
        }
        if (!files || files.length === 0) return;
        const isOverride = Boolean(blocked.isVerificationBlocked);
        clearPendingExport();
        showReceipt(
          {
            filename: COMMON_COPY.files(files.length),
            fileCount: files.length,
            totalBytes: blocked.totalBytes,
            targetBytes: blocked.targetBytes,
            lowRes: blocked.lowResolutionWarning,
            unverifiedOverride: isOverride,
            readableSecrets: blocked.readableSecrets,
            files,
            perFileSummaries: blocked.perFileSummaries,
          },
          blocked.edits ?? contentRevisionRef.current.edits
        );
        setActiveTab('export');
        trackToolEvent('export_downloaded', {
          format: blocked.resolvedFormat,
          page_count: pagesRef.current.length,
          per_document: true,
          unverified_override: isOverride,
        });
        showStatusToast(
          isOverride
            ? WORKSPACE_COPY.export.filesReadyOverride(files.length)
            : WORKSPACE_COPY.export.filesReady(files.length)
        );
        return;
      }

      let artifact = blocked.artifact;
      if (!artifact && blocked.sealedBlob) {
        try {
          const blob = await ramVaultRef.current.unsealBlob(blocked.sealedBlob, blocked.mime);
          artifact = {
            filename: blocked.filename,
            blob,
            mime: blocked.mime,
            totalBytes: blocked.totalBytes,
            lowResolutionWarning: blocked.lowResolutionWarning,
            usedMaxEdge: blocked.usedMaxEdge,
            verification: blocked.verification,
          };
        } catch (err) {
          clearPendingExport();
          setErrors([err instanceof Error ? err.message : WORKSPACE_COPY.errors.unsealFailed]);
          return;
        } finally {
          zeroSealedIv(blocked.sealedBlob);
        }
      }
      if (
        !artifact ||
        pendingBlockedExportRef.current !== blocked ||
        contentRevisionRef.current.session !== startSession
      ) {
        return;
      }
      deliverExportArtifact(
        artifact,
        blocked.targetBytes,
        blocked.resolvedFormat,
        Boolean(blocked.isVerificationBlocked),
        blocked.edits,
        blocked.readableSecrets
      );
    } finally {
      unsealInFlightRef.current = false;
    }
  }

  async function handleSaveSummaryAsZip() {
    if (!lastExportSummary || lastExportSummary.files.length === 0) return;
    try {
      const [{ zipSync }, { sanitizeFilename }] = await Promise.all([
        import('fflate'),
        import('../lib/geometry'),
      ]);
      const entries: Record<string, Uint8Array> = {};
      for (const file of lastExportSummary.files) {
        entries[file.filename] = new Uint8Array(await file.blob.arrayBuffer());
      }
      // Level 0 (STORE): outputs (PDF/JPG/PNG) are already compressed, avoiding mobile CPU/RAM spikes.
      const zipped = zipSync(entries, { level: 0 });
      const blob = new Blob([new Uint8Array(zipped)], { type: 'application/zip' });
      triggerBlobDownload(blob, `${sanitizeFilename(baseFilename)}.zip`);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : WORKSPACE_COPY.errors.zipFailed]);
    }
  }

  function runPreExportCheck(pagesToCheck: readonly DocumentPage[]): Promise<PreExportReport> {
    return preExport.run({
      pages: pagesToCheck,
      ignoredIds: ignoredPiiSet,
      getScans: () => piiScans.scansRef.current,
      whenIdle: piiScans.whenIdle,
      scan: (missing) => scanPagesWithVault(missing, ramVaultRef.current),
      onScanned: piiScans.mergeResults,
    });
  }

  /** Always solid: a fix for "might still be readable" must not itself be reversible. */
  function buildSolidBoxesFromFinding(finding: PreExportFinding): RedactionBox[] {
    const mode = resolveSolidColorMode(activeRedactionColor);
    return (finding.stageBoxes ?? []).map((box) => ({
      id: `box-${Math.random().toString(36).slice(2, 9)}`,
      ...box,
      mode,
      color: isColorFillMode(mode) ? activeRedactionColor : undefined,
      label: [finding.label, finding.maskedPreview].filter(Boolean).join(' · '),
    }));
  }

  /** Swaps every blur that touches the finding for solid black. */
  function makeSolidOver(redactions: RedactionBox[], finding: PreExportFinding): RedactionBox[] {
    const targets = finding.stageBoxes ?? [];
    return redactions.map((box) =>
      WEAK_REDACTION_MODES.includes(box.mode) && targets.some((target) => rectsIntersect(box, target))
        ? { ...box, mode: 'solid-black', color: undefined, blurBlockSize: undefined, blurVariant: undefined }
        : box
    );
  }

  /** Covers what the check found (adds solid boxes, swaps blur for solid black), then checks again. */
  function applyPreExportFixes(findings: readonly PreExportFinding[]) {
    const patched = new Map<string, DocumentPage>();
    for (const finding of findings) {
      const page = patched.get(finding.pageId) ?? pagesRef.current.find((p) => p.id === finding.pageId);
      if (!page || !finding.stageBoxes?.length) continue;
      patched.set(page.id, {
        ...page,
        redactions:
          finding.kind === PRE_EXPORT_FINDING.WEAK_MODE
            ? makeSolidOver(page.redactions, finding)
            : [...page.redactions, ...buildSolidBoxesFromFinding(finding)],
      });
    }
    if (patched.size === 0) return;

    applyStudioEdit((cur) => ({ ...cur, pages: cur.pages.map((p) => patched.get(p.id) ?? p) }));
    void runPreExportCheck(pagesRef.current.map((p) => patched.get(p.id) ?? p));
    refreshThumbnails(patched.keys());
  }

  const preExportControls: PreExportCheckControls = {
    enabled: preExport.enabled,
    onEnabledChange: (enabled) => {
      preExport.setEnabled(enabled);
      if (!enabled) preExport.dismiss();
    },
    locked: exporting,
    running: preExport.running,
    showProgress: !exporting,
    report: preExport.report,
    scanProgress: piiScans.progress,
    onGoToPage: (pageId) => {
      selectPageById(pageId);
      setActiveTab('redact');
    },
    onFixFinding: (finding) => applyPreExportFixes([finding]),
    onFixAll: () =>
      applyPreExportFixes((preExport.report?.findings ?? []).filter((f) => FIXABLE_FINDING_KINDS.includes(f.kind))),
    onExportAnyway: () => {
      trackToolEvent('pre_export_check', { result: 'overridden' });
      const readableSecrets = preExport.report ? countReadableSecrets(preExport.report) : 0;
      preExport.dismiss();
      void handleExport({ readableSecrets });
    },
    onRecheck: () => void runPreExportCheck(pagesRef.current),
    onDismiss: preExport.dismiss,
  };

  /** `readableSecrets` is set when the user chose to export past the leak check, which is then not run again. */
  async function handleExport({ readableSecrets }: { readableSecrets?: number } = {}) {
    if (pages.length === 0 || exportInFlightRef.current || pendingBlockedExport || confirmResetOpen) return;
    if (exportFormat === 'pdf' && pdfPasswordEnabled && pdfPassword.length === 0) {
      setErrors([WORKSPACE_COPY.errors.passwordRequired]);
      setActiveTab('export');
      return;
    }
    exportInFlightRef.current = true;
    setExporting(true);
    try {
      if (preExport.enabled && readableSecrets === undefined && !(await passesPreExportCheck())) return;
      await exportCheckedPages(readableSecrets);
    } finally {
      exportInFlightRef.current = false;
      setExporting(false);
      setExportProgress(null);
      setExportStep(null);
    }
  }

  /** Runs the check on the pages about to be exported. False means: do not export them. */
  async function passesPreExportCheck(): Promise<boolean> {
    const { edits, session } = contentRevisionRef.current;
    setExportProgress(PRE_EXPORT_COPY.checking);
    const report = await runPreExportCheck(pages);
    if (contentRevisionRef.current.session !== session) return false;
    if (contentRevisionRef.current.edits !== edits) {
      // Exporting now would leave the latest edit out of the file.
      showStatusToast(PRE_EXPORT_COPY.changedDuringCheck);
      return false;
    }
    // Only the outcome: how much was found says something about the document.
    trackToolEvent('pre_export_check', { result: report.passed ? 'passed' : 'blocked' });
    if (!report.passed) {
      setActiveTab('export');
    }
    return report.passed;
  }

  async function exportCheckedPages(readableSecrets?: number) {
    const { edits } = contentRevisionRef.current;
    const activePdfPassword =
      exportFormat === 'pdf' && pdfPasswordEnabled ? pdfPassword : undefined;
    setExportProgress(WORKSPACE_COPY.export.preparing);
    setExportStep({ current: 0, total: pages.length });
    setErrors([]);
    clearPendingExport();
    try {
      const resolvedFormat: ExportFormat =
        (exportFormat === 'jpg' || exportFormat === 'png') && bundleZip && pages.length > 1
          ? 'zip'
          : exportFormat;

      const sourceBlobs = Array.from(new Set(pages.map((p) => p.sourceBlob)));
      const snap = await ramVaultRef.current.exportPasswordSnapshot(sourceBlobs);

      if (exportMode === 'per-document' && uniqueSourceCount > 1) {
        const {
          exportDocumentBundles,
          formatBlockedBundleReason,
          inferMimeFromFilename,
        } = await import('../lib/exporter');
        let bundle;
        try {
          bundle = await exportDocumentBundles(
            pages,
            layers,
            {
              format: exportFormat,
              imageMime: exportFormat === 'png' ? 'image/png' : 'image/jpeg',
              targetBytes,
              baseFilename,
              exportMode: 'per-document',
              ...(activePdfPassword !== undefined ? { password: activePdfPassword } : {}),
              pdfPasswords: snap,
            },
            (current, total, notice) => {
              setExportStep({ current, total });
              setExportProgress(notice ?? WORKSPACE_COPY.export.preparingFile(current, total));
            }
          );
        } finally {
          snap.clear();
        }
        const isBundleVerificationBlocked = bundle.anyVerificationFailed;
        const isBundleOverBudget = Boolean(targetBytes !== null && bundle.anyOverBudget);
        if (isBundleVerificationBlocked || isBundleOverBudget) {
          setLastExportSummary(null);
          const reason = formatBlockedBundleReason(bundle.summaries, targetBytes);
          let sealedBundleFiles:
            | Array<{ filename: string; mime: string; sealed: SealedPayload | Blob }>
            | undefined;
          let bundleFiles: Array<{ filename: string; blob: Blob }> | undefined = bundle.files;
          if (activePdfPassword) {
            const sealedList: Array<{
              filename: string;
              mime: string;
              sealed: SealedPayload | Blob;
            }> = [];
            try {
              for (const f of bundle.files) {
                const sealed = await ramVaultRef.current.sealBlob(f.blob);
                sealedList.push({
                  filename: f.filename,
                  mime: f.blob.type || inferMimeFromFilename(f.filename),
                  sealed,
                });
              }
            } catch (err) {
              for (const item of sealedList) zeroSealedIv(item.sealed);
              throw err;
            }
            sealedBundleFiles = sealedList;
            bundleFiles = undefined;
          }
          setPendingBlockedExport({
            bundleFiles,
            sealedBundleFiles,
            perFileSummaries: bundle.summaries,
            isPerDocument: true,
            edits,
            filename: COMMON_COPY.files(bundle.files.length),
            mime: 'application/octet-stream',
            totalBytes: bundle.totalBytes,
            lowResolutionWarning: bundle.lowResolutionWarning,
            usedMaxEdge: bundle.usedMaxEdge,
            reason: reason || WORKSPACE_COPY.export.safetyFlag,
            targetBytes,
            resolvedFormat: exportFormat,
            isOverBudget: isBundleOverBudget,
            isVerificationBlocked: isBundleVerificationBlocked,
            readableSecrets,
          });
          setActiveTab('export');
          return;
        }
        showReceipt(
          {
            filename: COMMON_COPY.files(bundle.files.length),
            fileCount: bundle.files.length,
            totalBytes: bundle.totalBytes,
            targetBytes,
            lowRes: bundle.lowResolutionWarning,
            unverifiedOverride: false,
            readableSecrets,
            files: bundle.files,
            perFileSummaries: bundle.summaries,
          },
          edits
        );
        setActiveTab('export');
        trackToolEvent('export_downloaded', {
          format: exportFormat,
          page_count: pagesRef.current.length,
          per_document: true,
        });
        showStatusToast(WORKSPACE_COPY.export.filesReady(bundle.files.length));
        return;
      }

      const { exportDocumentPack } = await import('../lib/exporter');
      let artifact: ExportArtifact;
      try {
        artifact = await exportDocumentPack(
          pages,
          layers,
          {
            format: resolvedFormat,
            imageMime: exportFormat === 'png' ? 'image/png' : 'image/jpeg',
            targetBytes,
            baseFilename,
            ...(activePdfPassword !== undefined ? { password: activePdfPassword } : {}),
            pdfPasswords: snap,
          },
          (current, total, notice) => {
            setExportStep({ current, total });
            setExportProgress(notice ?? WORKSPACE_COPY.export.processing(current, total));
          }
        );
      } finally {
        snap.clear();
      }

      const isVerificationBlocked = Boolean(artifact.verification && !artifact.verification.passed);
      const isOverBudget = Boolean(
        targetBytes !== null && (artifact.overBudget || artifact.totalBytes > targetBytes)
      );

      if (isVerificationBlocked || isOverBudget) {
        setLastExportSummary(null);
        const reasons: string[] = [];
        if (isVerificationBlocked) {
          reasons.push(
            artifact.verification?.failureReason ??
              WORKSPACE_COPY.export.safetyFlag
          );
        }
        if (isOverBudget && targetBytes !== null) {
          const actualKb = Math.ceil(artifact.totalBytes / 1000);
          const capKb = Math.floor(targetBytes / 1000);
          reasons.push(WORKSPACE_COPY.export.overLimit(actualKb, capKb));
        }
        let sealedBlob: SealedPayload | Blob | undefined;
        let stagedArtifact: ExportArtifact | undefined = artifact;
        if (activePdfPassword && !artifact.extraFiles) {
          sealedBlob = await ramVaultRef.current.sealBlob(artifact.blob);
          stagedArtifact = undefined;
        }
        setPendingBlockedExport({
          artifact: stagedArtifact,
          sealedBlob,
          filename: artifact.filename,
          mime: artifact.mime,
          totalBytes: artifact.totalBytes,
          lowResolutionWarning: artifact.lowResolutionWarning,
          usedMaxEdge: artifact.usedMaxEdge,
          verification: artifact.verification,
          reason: reasons.join(' '),
          targetBytes,
          resolvedFormat,
          isOverBudget,
          isVerificationBlocked,
          readableSecrets,
          edits,
        });
        setActiveTab('export');
        return;
      }

      deliverExportArtifact(artifact, targetBytes, resolvedFormat, false, edits, readableSecrets);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : WORKSPACE_COPY.export.failed]);
    }
  }

  const topFormatText =
    (exportFormat === 'jpg' || exportFormat === 'png') && bundleZip && pages.length > 1
      ? 'ZIP'
      : exportFormat.toUpperCase();

  const primaryType = layers[0]?.style ?? 'palang';
  const activeCropRect = cropDraft ?? activePage?.prep.crop ?? DEFAULT_CROP_RECT;
  const activeOrientedBaseDims = activePage
    ? getOrientedDimensions(activePage.width, activePage.height, {
        ...activePage.prep,
        crop: null,
      })
    : null;
  const activeCropAspectRatio = activeOrientedBaseDims
    ? resolveCropAspectRatio(
        cropAspectPreset,
        activeOrientedBaseDims.width,
        activeOrientedBaseDims.height
      )
    : null;
  const activeCropDims = activePage
    ? getOrientedDimensions(activePage.width, activePage.height, {
        ...activePage.prep,
        crop: activeCropRect,
      })
    : null;

  latestShortcutDispatchRef.current = (e: KeyboardEvent) => {
    if (
      typeof document !== 'undefined' &&
      document.getElementById('rd-nav-drawer')?.hasAttribute('data-open')
    ) {
      return;
    }
    const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
    const rawTarget = e.target;
    const targetNode =
      rawTarget instanceof HTMLElement
        ? rawTarget
        : activeEl instanceof HTMLElement
          ? activeEl
          : null;
    const studioRoot = studioRootRef.current;
    const bodyEl = typeof document !== 'undefined' ? document.body : null;
    const insideStudioOrBody =
      !targetNode ||
      targetNode === bodyEl ||
      targetNode === document.documentElement ||
      Boolean(studioRoot && studioRoot.contains(targetNode));
    const selText =
      typeof window !== 'undefined' ? (window.getSelection()?.toString() ?? '').trim() : '';

    const action = resolveStudioShortcutAction(
      {
        key: e.key,
        code: e.code,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        repeat: e.repeat,
        isComposing: e.isComposing,
      },
      {
        isEditable: isEditableTarget(targetNode),
        isActivationControl: isActivationControlTarget(targetNode),
        isArrowControl: isArrowControlTarget(targetNode),
        insideStudioOrBody,
        hasTextSelection: selText.length > 0,
        isCanvasFocused: Boolean(activeEl?.closest?.('[data-rd-canvas-surface="true"]')),
        isPointerOverCanvas: pointerOverCanvasRef.current,
      },
      {
        hasPages: pagesRef.current.length > 0,
        toolMode,
        selectedCount: activeSelectedRedactionIds.length,
        pageRedactionCount: activePage?.redactions.length ?? 0,
        eyedropperActive,
        shortcutsHelpOpen,
        hasBlockingModal: Boolean(
          confirmResetOpen || pendingBlockedExport || pendingLargeFiles || mobilePagesOpen
        ),
        exporting,
        ingesting,
        pageCount: pagesRef.current.length,
      }
    );

    if (!action) return;
    e.preventDefault();

    switch (action.type) {
      case 'undo':
        handleUndo();
        return;
      case 'redo':
        handleRedo();
        return;
      case 'export':
        void handleExport();
        return;
      case 'select-all-boxes':
        if (activePage) {
          setSelectedRedactionIds(activePage.redactions.map((b) => b.id));
        }
        return;
      case 'duplicate-boxes':
        handleDuplicateSelectedRedactions();
        return;
      case 'delete-boxes':
        if (activeSelectedRedactionIds.length > 0) {
          handleDeleteRedactions(activeSelectedRedactionIds);
        }
        return;
      case 'nudge':
        if (toolMode === 'redact' && activePage && activeSelectedRedactionIds.length > 0) {
          const selSet = new Set(activeSelectedRedactionIds);
          const selected = activePage.redactions.filter((b) => selSet.has(b.id));
          if (selected.length > 0) {
            handleMoveRedactionsGroup(
              selected.map((box) => ({
                id: box.id,
                x: clamp01(Math.min(1 - box.width, box.x + action.dx)),
                y: clamp01(Math.min(1 - box.height, box.y + action.dy)),
              }))
            );
          }
        } else if (toolMode === 'preview') {
          nudgeActiveWatermark(action.dx, action.dy);
        }
        return;
      case 'switch-mode':
        switchStudioMode(action.mode);
        return;
      case 'set-redact-tool':
        setEyedropperActive(false);
        setRedactPointerTool(action.tool);
        return;
      case 'toggle-eyedropper':
        setEyedropperActive((cur) => !cur);
        return;
      case 'cancel-eyedropper':
        setEyedropperActive(false);
        return;
      case 'apply-crop':
        applyActiveCrop(activeCropRect);
        handleExitCropToOrigin();
        return;
      case 'cancel-crop':
        handleCancelCrop();
        return;
      case 'clear-selection':
        setSelectedRedactionIds([]);
        return;
      case 'rotate':
        updateActivePage(
          (p) => ({
            ...p,
            prep: { ...p.prep, rotation: rotateStep(p.prep.rotation, action.delta) },
          }),
          undefined,
          true
        );
        return;
      case 'zoom':
        if (action.op === 'reset') {
          setStageZoom(1);
        } else if (action.op === 'in') {
          setStageZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))));
        } else {
          setStageZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))));
        }
        return;
      case 'step-page': {
        const nextIdx = activeIndex + action.dir;
        const nextPage = pages[nextIdx];
        if (nextPage) selectPageById(nextPage.id);
        return;
      }
      case 'hold-pan-start':
        setSpacePanHeld(true);
        return;
      case 'open-help':
        setShortcutsHelpOpen(true);
        return;
      case 'close-help':
        setShortcutsHelpOpen(false);
        return;
      case 'dismiss-blocking-modal':
        if (mobilePagesOpen) closeMobilePages();
        else if (confirmResetOpen) setConfirmResetOpen(false);
        else if (pendingBlockedExport) clearPendingExport();
        else if (pendingLargeFiles) setPendingLargeFiles(null);
        return;
    }
  };

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        data-rd-file-input="workspace"
        multiple
        accept=".jpg,.jpeg,.png,.webp,.heic,.heif,.pdf,image/*,application/pdf"
        className="hidden"
        aria-label={WORKSPACE_COPY.start.chooseDocuments}
        onChange={(e) => {
          if (e.target.files) handleIncomingFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {errors.length > 0 && (
        <div
          ref={errorAlertRef}
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900"
        >
          <ul className="list-disc space-y-1 break-words pl-4">
            {errors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setErrors([])}
            aria-label={WORKSPACE_COPY.errors.dismiss}
            className="shrink-0 cursor-pointer rounded-lg p-1 text-red-700 transition-colors hover:bg-red-100 hover:text-red-950"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {pendingBlockedExport && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div className="space-y-0.5 break-words">
              <div className="font-bold">{WORKSPACE_COPY.export.safetyPaused}</div>
              <p className="text-amber-900">{pendingBlockedExport.reason}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDownloadBlockedAnyway()}
              className="pop-pill-btn cursor-pointer rounded-lg bg-[#55abff] px-3 py-1.5 font-bold text-slate-950 hover:bg-[#70b9ff]"
            >
              {COMMON_COPY.actions.downloadAnyway}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('redact');
                setToolMode('redact');
              }}
              className="cursor-pointer rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-semibold text-amber-950 hover:bg-amber-100"
            >
              {WORKSPACE_COPY.export.inspectHide}
            </button>
            <button
              type="button"
              onClick={clearPendingExport}
              className="cursor-pointer rounded-lg px-2 py-1.5 font-semibold text-amber-800 hover:bg-amber-100"
            >
              {COMMON_COPY.actions.dismiss}
            </button>
          </div>
        </div>
      )}

      {lockedPdfFiles.length > 0 && (
        <div
          role="region"
          aria-label={WORKSPACE_COPY.password.dialog}
          className="space-y-2.5 rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] px-4 py-3 text-xs text-slate-900"
        >
          {lockedPdfFiles.map((item) => {
            const key = `${item.file.name}:${item.file.size}`;
            const val = unlockInputs[key] ?? '';
            return (
              <form
                key={key}
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!val) return;
                  await ramVaultRef.current.setPassword(item.file, val);
                  setUnlockInputs((prev) => {
                    const next = { ...prev };
                    delete next[key];
                    return next;
                  });
                  await handleFilesConfirmed([item.file]);
                }}
                className="flex flex-wrap items-center gap-2"
              >
                <Lock className="h-4 w-4 shrink-0 text-[#155ec2]" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <span className="font-bold">{item.file.name}</span>{' '}
                  <span className="text-slate-600">
                    {item.incorrectPassword
                      ? WORKSPACE_COPY.password.rejected
                      : WORKSPACE_COPY.password.required}
                  </span>
                </div>
                <input
                  type="password"
                  aria-label={WORKSPACE_COPY.password.labelFor(item.file.name)}
                  autoComplete="new-password"
                  value={val}
                  onChange={(e) => setUnlockInputs((prev) => ({ ...prev, [key]: e.target.value }))}
                  placeholder={WORKSPACE_COPY.password.placeholder}
                  className="min-w-[140px] rounded-lg border border-[#cfe2fb] bg-white px-2.5 py-1.5 text-xs text-slate-900"
                />
                <button
                  type="submit"
                  disabled={!val || ingesting}
                  className="pop-pill-btn cursor-pointer rounded-lg bg-[#55abff] px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-[#70b9ff] disabled:opacity-60"
                >
                  {WORKSPACE_COPY.password.unlock}
                </button>
                <button
                  type="button"
                  onClick={() => setLockedPdfFiles((prev) => prev.filter((x) => x.file !== item.file))}
                  className="cursor-pointer rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-white"
                >
                  {WORKSPACE_COPY.password.skip}
                </button>
              </form>
            );
          })}
        </div>
      )}

      {pendingLargeFiles && (
        <div
          role="region"
          aria-label={WORKSPACE_COPY.batch.dialog}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <p>{WORKSPACE_COPY.batch.question(pendingLargeFiles.length)}</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleFilesConfirmed(pendingLargeFiles)}
              className="cursor-pointer rounded-lg bg-amber-900 px-3 py-1.5 font-semibold text-white"
            >
              {WORKSPACE_COPY.batch.continue}
            </button>
            <button
              type="button"
              onClick={() => setPendingLargeFiles(null)}
              className="cursor-pointer rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-medium"
            >
              {COMMON_COPY.actions.cancel}
            </button>
          </div>
        </div>
      )}

      {pages.length === 0 ? (
        /* Pop-Collectible Sky Studio Intake */
        <section
          data-rd-dropzone="workspace"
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
          <div className="mb-5 flex flex-col items-start gap-3">
            <div>
              {studioBadge && studioBadge !== 'STUDIO' && (
                <p className="mb-1 text-xs font-semibold text-[#155ec2]">{studioBadge}</p>
              )}
              <h1 className="font-display text-2xl font-bold leading-[1.12] tracking-tight text-slate-950 sm:text-4xl">
                {studioHeadline}
              </h1>
            </div>

            <div role="tablist" aria-label={WORKSPACE_COPY.start.tools} className="grid w-full grid-cols-3 gap-1 rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] p-1 sm:inline-flex sm:w-auto sm:gap-0">
              {(
                [
                  { id: 'watermark', label: COMMON_COPY.nav.watermark, shortLabel: COMMON_COPY.nav.watermark, mode: 'preview', Icon: Layers },
                  { id: 'redact', label: WORKSPACE_COPY.start.redact, shortLabel: WORKSPACE_COPY.start.redact, mode: 'redact', Icon: EyeOff },
                  { id: 'export', label: WORKSPACE_COPY.start.compress, shortLabel: WORKSPACE_COPY.start.compress, mode: 'preview', Icon: Minimize2 },
                ] as const
              ).map(({ id, label, shortLabel, mode, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => chooseStartingTool(id, mode)}
                    className={`inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-[11px] font-bold transition-[background-color,color,border-color,box-shadow] sm:min-h-0 sm:gap-1.5 sm:px-3 sm:text-xs ${
                      active
                        ? 'border border-slate-900 bg-[#55abff] text-slate-950 shadow-[0_2px_0_#0f172a]'
                        : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    <Icon className="hidden min-[360px]:block h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                    <span className="whitespace-nowrap sm:hidden">{shortLabel}</span>
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_390px] lg:items-stretch lg:gap-5">
            <div className="flex flex-col justify-between gap-3 sm:gap-4">
              {(() => {
                const activeRedactPreset = INTAKE_REDACT_STYLES.find(
                  (rs) =>
                    activeRedactionMode === rs.mode &&
                    (rs.mode === 'pixelate' ||
                      rs.mode === 'auto-bg' ||
                      activeRedactionColor.toLowerCase() === rs.color),
                );
                const activeSizePreset = INTAKE_SIZE_PRESETS.find((sp) => targetBytes === sp.bytes);
                const activeWatermarkPreset =
                  layers[0]?.enabled
                    ? WATERMARK_TYPES.find((wt) => layers[0]?.style === wt.style)
                    : undefined;
                const toggleThumb: PresetThumbKind =
                  activeTab === 'redact'
                    ? activeRedactPreset?.id ?? 'solid-black'
                    : activeTab === 'export'
                      ? activeSizePreset?.thumb ?? 'size-1mb'
                      : activeWatermarkPreset?.style ?? 'palang';
                const toggleLabel =
                  activeTab === 'redact'
                    ? activeRedactPreset?.label ?? WORKSPACE_COPY.start.redactFallback
                    : activeTab === 'export'
                      ? activeSizePreset?.label ?? WORKSPACE_COPY.start.sizeFallback
                      : activeWatermarkPreset?.label ?? WORKSPACE_COPY.start.watermarkFallback;
                const toggleHint =
                  activeTab === 'redact'
                    ? activeRedactPreset?.hint ?? WORKSPACE_COPY.start.redactFallbackHint
                    : activeTab === 'export'
                      ? activeSizePreset?.hint ?? WORKSPACE_COPY.start.sizeFallbackHint
                      : activeWatermarkPreset?.hint ?? WORKSPACE_COPY.start.watermarkFallbackHint;
                return (
                  <button
                    type="button"
                    aria-expanded={mobileIntakePresetsOpen}
                    aria-controls="rd-intake-presets"
                    onClick={() => setMobileIntakePresetsOpen((open) => !open)}
                    className="flex min-h-[54px] w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl border border-slate-900 bg-[#f5f9ff] px-3 py-2 text-left shadow-[0_2px_0_#0f172a] transition-colors hover:bg-[#eaf2ff] lg:hidden"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <PresetThumb kind={toggleThumb} active={activeTab !== 'watermark' || Boolean(activeWatermarkPreset)} />
                      <span className="min-w-0">
                        <span className="font-display block truncate text-xs font-bold text-slate-950">
                          {toggleLabel}
                        </span>
                        <span className="block truncate text-[11px] font-medium text-slate-600">
                          {toggleHint}
                        </span>
                      </span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#cfe2fb] bg-white px-2.5 py-1 text-[11px] font-bold text-[#155ec2]">
                      <span>{mobileIntakePresetsOpen ? WORKSPACE_COPY.start.presetsDone : WORKSPACE_COPY.start.presetsChange}</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform duration-150 ${
                          mobileIntakePresetsOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </span>
                  </button>
                );
              })()}

              <div
                id="rd-intake-presets"
                className={
                  mobileIntakePresetsOpen
                    ? 'grid grid-cols-2 gap-2 sm:gap-2.5'
                    : 'hidden lg:grid lg:grid-cols-2 lg:gap-2.5'
                }
              >
                {activeTab === 'redact'
                  ? INTAKE_REDACT_STYLES.map((rs) => {
                      const selected =
                        activeRedactionMode === rs.mode &&
                        (rs.mode === 'pixelate' ||
                          rs.mode === 'auto-bg' ||
                          activeRedactionColor.toLowerCase() === rs.color);
                      return (
                        <button
                          key={rs.id}
                          type="button"
                          onClick={() => {
                            setActiveRedactionMode(rs.mode);
                            setActiveRedactionColor(rs.color);
                            setToolMode('redact');
                            setMobileIntakePresetsOpen(false);
                          }}
                          className={`min-h-[44px] ${presetTileClass(selected)}`}
                        >
                          <PresetThumb kind={rs.id} active={selected} />
                          <div className="min-w-0">
                            <div className="font-display text-xs font-bold sm:text-sm">{rs.label}</div>
                            <div className="mt-0.5 truncate text-[11px] opacity-85">{rs.hint}</div>
                          </div>
                        </button>
                      );
                    })
                  : activeTab === 'export'
                    ? INTAKE_SIZE_PRESETS.map((sp) => {
                        const selected = targetBytes === sp.bytes;
                        return (
                          <button
                            key={sp.bytes}
                            type="button"
                            onClick={() => {
                              setTargetBytes(sp.bytes);
                              setMobileIntakePresetsOpen(false);
                            }}
                            className={`min-h-[44px] ${presetTileClass(selected)}`}
                          >
                            <PresetThumb kind={sp.thumb} active={selected} />
                            <div className="min-w-0">
                              <div className="font-display text-xs font-bold sm:text-sm">{sp.label}</div>
                              <div className="mt-0.5 truncate text-[11px] opacity-85">{sp.hint}</div>
                            </div>
                          </button>
                        );
                      })
                    : WATERMARK_TYPES.map((wt) => {
                        const selected = layers[0]?.style === wt.style && layers[0].enabled;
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
                              setMobileIntakePresetsOpen(false);
                            }}
                            className={`min-h-[44px] ${presetTileClass(selected)}`}
                          >
                            <PresetThumb kind={wt.style} active={selected} />
                            <div className="min-w-0">
                              <div className="font-display text-xs font-bold sm:text-sm">{wt.label}</div>
                              <div className="mt-0.5 truncate text-[11px] opacity-85">{wt.hint}</div>
                            </div>
                          </button>
                        );
                      })}
              </div>

              <div
                className={`flex flex-1 flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-5 text-center transition-colors sm:px-5 sm:py-7 ${
                  dragOver
                    ? 'border-[#155ec2] bg-[#e2efff]'
                    : 'border-[#bdd8fc] bg-[#f5f9ff] hover:border-[#55abff]'
                }`}
              >
                <div className="mb-2.5 rounded-xl border border-[#cfe2fb] bg-white p-2.5 text-[#155ec2]">
                  <FileUp className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="font-display text-base font-bold text-slate-950 sm:text-lg">
                  {WORKSPACE_COPY.start.drop}
                </h2>
                <p className="mt-1 text-xs font-medium text-slate-600">
                  {WORKSPACE_COPY.start.filesStayIn} <strong className="font-bold text-slate-900">{WORKSPACE_COPY.start.browserRam}</strong>.{' '}
                  <span className="font-bold text-emerald-700">{WORKSPACE_COPY.start.neverUploaded}</span>{' '}
                  <a
                    href="https://github.com/Raziqrr/readydoc"
                    target="_blank"
                    rel="noopener"
                    className="font-semibold text-[#155ec2] underline hover:text-slate-950"
                  >
                    {WORKSPACE_COPY.start.source}
                  </a>
                </p>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    disabled={ingesting}
                    onClick={() => fileInputRef.current?.click()}
                    className="pop-pill-btn inline-flex min-h-[44px] min-w-[146px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#55abff] px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-[#70b9ff] disabled:opacity-60"
                  >
                    <FolderOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {WORKSPACE_COPY.start.chooseFiles}
                  </button>
                  <button
                    type="button"
                    data-rd-sample-trigger="dropzone"
                    disabled={ingesting}
                    onClick={() => void handleTrySample()}
                    className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#cfe2fb] bg-white px-4 py-2.5 text-xs font-bold text-[#155ec2] hover:border-[#55abff] hover:bg-[#eef5ff] disabled:opacity-60 sm:text-sm"
                  >
                    {activeTab === 'redact' ? (
                      <FileText className="h-4 w-4 shrink-0 text-[#155ec2]" aria-hidden="true" />
                    ) : (
                      <CreditCard className="h-4 w-4 shrink-0 text-[#155ec2]" aria-hidden="true" />
                    )}
                    {ingesting
                      ? WORKSPACE_COPY.opening.short
                      : activeTab === 'redact'
                        ? WORKSPACE_COPY.start.trySamplePdf
                        : WORKSPACE_COPY.start.trySampleId}
                  </button>
                </div>
                <p
                  aria-live="polite"
                  className="mt-2 min-h-[18px] text-[11px] font-semibold text-[#155ec2]"
                >
                  {ingesting ? ingestMessage ?? WORKSPACE_COPY.opening.short : ''}
                </p>

                {activeTab === 'watermark' && presetNotice && (
                  <div className="mt-2 flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-[#bdd8fc] bg-white px-3 py-2 text-left text-[11px] text-slate-800">
                    <span>
                      <strong className="font-bold text-[#155ec2]">{WORKSPACE_COPY.requestLink.prefilled}</strong>
                      {WORKSPACE_COPY.requestLink.review}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        replaceLayers(initialWatermarkEnabled);
                        setPresetNotice(false);
                      }}
                      className="min-h-[28px] cursor-pointer rounded-lg border border-slate-200 px-2.5 py-0.5 font-bold text-slate-700 hover:bg-slate-50"
                    >
                      {WORKSPACE_COPY.requestLink.clear}
                    </button>
                  </div>
                )}

                {activeTab === 'watermark' && (
                  <div className="mt-1 w-full text-center">
                    <button
                      type="button"
                      aria-expanded={requestLinkOpen}
                      aria-controls="rd-request-link-builder"
                      onClick={() => {
                        setRequestLinkOpen((o) => !o);
                        setReqCopyState('idle');
                        setReqFallbackUrl('');
                      }}
                      className="inline-flex min-h-[28px] cursor-pointer items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold text-[#155ec2] hover:underline"
                    >
                      <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {requestLinkOpen ? WORKSPACE_COPY.requestLink.close : WORKSPACE_COPY.requestLink.open}
                    </button>
                    {requestLinkOpen && (
                      <div
                        id="rd-request-link-builder"
                        className="mt-2 space-y-2 rounded-xl border border-[#cfe2fb] bg-white p-3 text-left"
                      >
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor="rd-req-purpose"
                              className="mb-0.5 block text-[11px] font-semibold text-slate-700"
                            >
                              {WORKSPACE_COPY.requestLink.purpose}
                            </label>
                            <input
                              id="rd-req-purpose"
                              type="text"
                              maxLength={MAX_PRESET_TEXT_LEN}
                              value={reqPurpose}
                              onChange={(e) => {
                                setReqPurpose(e.target.value);
                                setReqCopyState('idle');
                                setReqFallbackUrl('');
                              }}
                              placeholder={WORKSPACE_COPY.requestLink.purposePlaceholder}
                              className="w-full rounded-lg border border-[#cfe2fb] px-2.5 py-1.5 text-xs text-slate-900"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="rd-req-recipient"
                              className="mb-0.5 block text-[11px] font-semibold text-slate-700"
                            >
                              {WORKSPACE_COPY.requestLink.recipient}
                            </label>
                            <input
                              id="rd-req-recipient"
                              type="text"
                              maxLength={MAX_PRESET_TEXT_LEN}
                              value={reqRecipient}
                              onChange={(e) => {
                                setReqRecipient(e.target.value);
                                setReqCopyState('idle');
                                setReqFallbackUrl('');
                              }}
                              placeholder={WORKSPACE_COPY.requestLink.recipientPlaceholder}
                              className="w-full rounded-lg border border-[#cfe2fb] px-2.5 py-1.5 text-xs text-slate-900"
                            />
                          </div>
                        </div>
                        <div className="flex flex-wrap items-end justify-between gap-2">
                          <div className="min-w-[140px]">
                            <label
                              htmlFor="rd-req-style"
                              className="mb-0.5 block text-[11px] font-semibold text-slate-700"
                            >
                              {WORKSPACE_COPY.requestLink.style}
                            </label>
                            <select
                              id="rd-req-style"
                              value={reqStyle}
                              onChange={(e) => {
                                setReqStyle(e.target.value as WatermarkStyle);
                                setReqCopyState('idle');
                                setReqFallbackUrl('');
                              }}
                              className="w-full rounded-lg border border-[#cfe2fb] bg-white px-2 py-1.5 text-xs font-semibold text-slate-900"
                            >
                              {WATERMARK_TYPES.map((wt) => (
                                <option key={wt.style} value={wt.style}>
                                  {wt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <button
                            type="button"
                            disabled={!reqPurpose.trim() && !reqRecipient.trim()}
                            onClick={async () => {
                              const shareUrl = buildWatermarkShareUrl(
                                `${window.location.origin}${window.location.pathname}`,
                                { purpose: reqPurpose, recipient: reqRecipient, style: reqStyle }
                              );
                              try {
                                if (!navigator.clipboard?.writeText) {
                                  throw new Error('Clipboard unavailable');
                                }
                                await navigator.clipboard.writeText(shareUrl);
                                setReqFallbackUrl('');
                                setReqCopyState('copied');
                                if (reqCopyTimerRef.current !== null) {
                                  window.clearTimeout(reqCopyTimerRef.current);
                                }
                                reqCopyTimerRef.current = window.setTimeout(
                                  () => setReqCopyState('idle'),
                                  2200
                                );
                              } catch {
                                setReqFallbackUrl(shareUrl);
                                setReqCopyState('fallback');
                              }
                            }}
                            className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-900 bg-[#55abff] px-3 py-1 text-xs font-bold text-slate-950 hover:bg-[#70b9ff] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                            {reqCopyState === 'copied' ? COMMON_COPY.linkCopied : WORKSPACE_COPY.requestLink.copy}
                          </button>
                        </div>
                        {reqCopyState === 'fallback' && reqFallbackUrl && (
                          <input
                            type="text"
                            readOnly
                            aria-label={WORKSPACE_COPY.requestLink.label}
                            value={reqFallbackUrl}
                            onFocus={(e) => e.currentTarget.select()}
                            className="w-full rounded-lg border border-[#cfe2fb] bg-[#f5f9ff] px-2.5 py-1.5 text-[11px] text-slate-800"
                          />
                        )}
                        <p className="text-[10px] text-slate-500">
                          {WORKSPACE_COPY.requestLink.privacyBefore} <code className="font-mono">#hash</code>{' '}
                          {WORKSPACE_COPY.requestLink.privacyAfter}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <IntakeSpecimenPreview
              activeTab={activeTab}
              watermarkStyle={primaryType}
              redactionMode={activeRedactionMode}
              redactionColor={activeRedactionColor}
              targetBytes={targetBytes}
              ingesting={ingesting}
              ingestMessage={ingestMessage}
              onTrySample={() => void handleTrySample()}
            />
          </div>
        </section>
      ) : (
        /* Active Studio Workbench */
        <div
          ref={studioRootRef}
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
          className={`rd-enter space-y-1.5 lg:space-y-3 ${
            !mobileKeyboardOpen ? 'pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-0' : ''
          }`}
        >
          {/* Minimal Top Dock */}
          <h1 className="sr-only">
            {WORKSPACE_COPY.topBar.heading(activePage?.sourceName)}
          </h1>

          {/* Compact single-row Mobile Studio Top Bar (no Download at top — lives in bottom dock) */}
          <div className="pop-card flex min-h-[44px] items-center justify-between gap-2 rounded-2xl px-2 py-0.5 lg:hidden">
            <button
              type="button"
              onClick={() => setConfirmResetOpen((open) => !open)}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-[#e4efff]"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{WORKSPACE_COPY.topBar.back}</span>
            </button>

            <button
              ref={pagesTriggerRef}
              type="button"
              onClick={() => setMobilePagesOpen(true)}
              aria-expanded={mobilePagesOpen}
              aria-haspopup="dialog"
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] px-3 py-1 text-xs font-bold text-slate-900 hover:bg-[#e4efff]"
            >
              <Layers className="h-3.5 w-3.5 shrink-0 text-[#155ec2]" aria-hidden="true" />
              <span>{WORKSPACE_COPY.pages.title}</span>
              <span className="tabular-nums rounded-md bg-[#e4efff] px-1.5 py-0.5 text-[11px] font-bold text-[#155ec2]">
                {pages.length}
              </span>
            </button>

            <div className="flex items-center rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] p-0.5">
              <button
                type="button"
                disabled={!canUndo}
                onClick={handleUndo}
                aria-label={WORKSPACE_COPY.topBar.undo}
                className="inline-flex min-h-[34px] min-w-[36px] cursor-pointer items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-white hover:text-slate-950 disabled:cursor-default disabled:opacity-35"
              >
                <Undo2 className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={!canRedo}
                onClick={handleRedo}
                aria-label={WORKSPACE_COPY.topBar.redo}
                className="inline-flex min-h-[34px] min-w-[36px] cursor-pointer items-center justify-center rounded-lg text-slate-700 transition-colors hover:bg-white hover:text-slate-950 disabled:cursor-default disabled:opacity-35"
              >
                <Redo2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {(ingesting || exporting || statusToast) && (
            <div className="px-1 lg:hidden" aria-live="polite">
              {ingesting ? (
                <span className="inline-block max-w-full truncate rounded-lg bg-[#eef5ff] px-2.5 py-1 text-[11px] font-semibold text-[#155ec2]">
                  {ingestMessage ?? WORKSPACE_COPY.opening.files}
                </span>
              ) : exporting ? (
                <div className="flex flex-col gap-1 rounded-xl border border-[#cfe2fb] bg-[#eef5ff] px-2.5 py-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#155ec2]">
                    <span className="truncate">{exportProgress ?? WORKSPACE_COPY.topBar.saving}</span>
                    {exportStep && exportStep.total > 0 && (
                      <span className="tabular-nums shrink-0">
                        {Math.min(100, Math.round((exportStep.current / exportStep.total) * 100))}%
                      </span>
                    )}
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#dcebfa]">
                    <div
                      className="h-full rounded-full bg-[#55abff] transition-[width] duration-150"
                      style={{
                        width:
                          exportStep && exportStep.total > 0
                            ? `${Math.min(100, Math.max(8, Math.round((exportStep.current / exportStep.total) * 100)))}%`
                            : '35%',
                      }}
                    />
                  </div>
                </div>
              ) : statusToast ? (
                <span className="rd-receipt-in inline-block max-w-full truncate rounded-lg border border-[#cfe2fb] bg-[#eef5ff] px-2.5 py-1 text-[11px] font-semibold text-[#155ec2]">
                  {statusToast}
                </span>
              ) : null}
            </div>
          )}

          {/* Desktop Top Dock */}
          <div className="pop-card hidden flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2 lg:flex">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen((open) => !open)}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1 rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-[#e4efff] sm:min-h-[34px] sm:px-2.5"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                {WORKSPACE_COPY.topBar.back}
              </button>

              <div className="flex items-center rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] p-0.5">
                <button
                  type="button"
                  disabled={!canUndo}
                  onClick={handleUndo}
                  aria-label={WORKSPACE_COPY.topBar.undo}
                  title={WORKSPACE_COPY.topBar.undoTitle}
                  className="inline-flex min-h-[34px] min-w-[36px] cursor-pointer items-center justify-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-slate-700 transition-colors hover:bg-white hover:text-slate-950 disabled:cursor-default disabled:opacity-35 sm:min-h-[28px] sm:min-w-0"
                >
                  <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{WORKSPACE_COPY.topBar.undo}</span>
                </button>
                <button
                  type="button"
                  disabled={!canRedo}
                  onClick={handleRedo}
                  aria-label={WORKSPACE_COPY.topBar.redo}
                  title={WORKSPACE_COPY.topBar.redoTitle}
                  className="inline-flex min-h-[34px] min-w-[36px] cursor-pointer items-center justify-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-slate-700 transition-colors hover:bg-white hover:text-slate-950 disabled:cursor-default disabled:opacity-35 sm:min-h-[28px] sm:min-w-0"
                >
                  <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{WORKSPACE_COPY.topBar.redo}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShortcutsHelpOpen((open) => !open)}
                aria-label={WORKSPACE_COPY.shortcuts.open}
                aria-expanded={shortcutsHelpOpen}
                title={WORKSPACE_COPY.shortcuts.openTitle}
                className="hidden min-h-[34px] cursor-pointer items-center gap-1 rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] px-2.5 py-1 text-xs font-bold text-slate-700 transition-colors hover:bg-[#e4efff] hover:text-slate-950 lg:inline-flex"
              >
                <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
                <span>?</span>
              </button>
            </div>

            <div className="flex min-w-0 flex-1 items-center justify-center px-2" aria-live="polite">
              {ingesting ? (
                <span className="truncate rounded-lg bg-[#eef5ff] px-2.5 py-1 text-[11px] font-semibold text-[#155ec2]">
                  {ingestMessage ?? WORKSPACE_COPY.opening.files}
                </span>
              ) : exporting ? (
                <div className="flex w-full max-w-[240px] flex-col gap-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#155ec2]">
                    <span className="truncate">{exportProgress ?? WORKSPACE_COPY.topBar.saving}</span>
                    {exportStep && exportStep.total > 0 && (
                      <span className="tabular-nums shrink-0">
                        {Math.min(100, Math.round((exportStep.current / exportStep.total) * 100))}%
                      </span>
                    )}
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#dcebfa]">
                    <div
                      className="h-full rounded-full bg-[#55abff] transition-[width] duration-150"
                      style={{
                        width:
                          exportStep && exportStep.total > 0
                            ? `${Math.min(100, Math.max(8, Math.round((exportStep.current / exportStep.total) * 100)))}%`
                            : '35%',
                      }}
                    />
                  </div>
                </div>
              ) : statusToast ? (
                <span className="rd-receipt-in truncate rounded-lg border border-[#cfe2fb] bg-[#eef5ff] px-2.5 py-1 text-[11px] font-semibold text-[#155ec2]">
                  {statusToast}
                </span>
              ) : (
                <OfflineStatusPill showInstallPrompt={hasCompletedExport} />
              )}
            </div>

            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExport()}
              title={COMMON_COPY.downloadTitle}
              className="pop-pill-btn tabular-nums inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#55abff] px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-[#70b9ff] disabled:opacity-60 sm:min-h-[34px]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {exporting ? WORKSPACE_COPY.topBar.saving : COMMON_COPY.download(topFormatText)}
            </button>
          </div>

          {shortcutsHelpOpen &&
            typeof document !== 'undefined' &&
            createPortal(
              <dialog
                ref={shortcutsDialogRef}
                aria-labelledby="rd-shortcuts-title"
                onCancel={(e) => {
                  e.preventDefault();
                  setShortcutsHelpOpen(false);
                }}
                onClick={(e) => {
                  if (e.target === shortcutsDialogRef.current) setShortcutsHelpOpen(false);
                }}
                className="m-auto w-[calc(100%-2rem)] max-w-2xl border-0 bg-transparent p-0 text-slate-900"
              >
                <div className="pop-card max-h-[calc(100dvh-2rem)] w-full overflow-y-auto rounded-2xl p-5 text-slate-900">
                  <div className="flex items-center justify-between gap-3 border-b border-[#e2edfc] pb-3">
                    <div className="flex items-center gap-2">
                      <Keyboard className="h-4 w-4 text-[#155ec2]" aria-hidden="true" />
                      <h2 id="rd-shortcuts-title" className="font-display text-base font-bold">
                        {WORKSPACE_COPY.shortcuts.title}
                      </h2>
                    </div>
                    <button
                      ref={shortcutsCloseRef}
                      type="button"
                      onClick={() => setShortcutsHelpOpen(false)}
                      aria-label={WORKSPACE_COPY.shortcuts.close}
                      className="cursor-pointer rounded-lg p-1 text-slate-500 hover:bg-[#eef5ff] hover:text-slate-900"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {STUDIO_SHORTCUT_GROUPS.map((group) => (
                      <div key={group.title} className="space-y-2 rounded-xl bg-[#f5f9ff] p-3">
                        <h3 className="text-xs font-bold uppercase tracking-wide text-[#155ec2]">
                          {group.title}
                        </h3>
                        <dl className="space-y-1.5 text-xs">
                          {group.items.map((item) => (
                            <div key={item.keys} className="flex items-center justify-between gap-2">
                              <dt className="text-slate-700">{item.label}</dt>
                              <dd className="shrink-0">
                                <kbd className="rounded-md border border-[#cfe2fb] bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-900">
                                  {item.keys}
                                </kbd>
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    ))}
                  </div>
                </div>
              </dialog>,
              document.body
            )}

          {confirmResetOpen && (
            <div
              role="region"
              aria-label={WORKSPACE_COPY.leave.dialog}
              className="rd-receipt-in flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950"
            >
              <span className="font-semibold">
                {WORKSPACE_COPY.leave.question(pages.length)}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(false)}
                  className="cursor-pointer rounded-lg border border-amber-300 bg-white px-3 py-1 font-semibold text-amber-950 hover:bg-amber-100"
                >
                  {WORKSPACE_COPY.leave.keep}
                </button>
                <button
                  type="button"
                  onClick={handleResetToHome}
                  className="cursor-pointer rounded-lg bg-red-600 px-3 py-1 font-bold text-white hover:bg-red-700"
                >
                  {WORKSPACE_COPY.leave.discard}
                </button>
              </div>
            </div>
          )}

          <Suspense
            fallback={
              <div
                aria-busy="true"
                className="grid min-h-[580px] grid-cols-1 gap-3.5 lg:grid-cols-[156px_minmax(0,1fr)_336px] lg:items-start"
              >
                <div className="pop-card hidden h-[560px] rounded-2xl p-3 lg:block" />
                <div className="pop-card flex h-[560px] items-center justify-center rounded-2xl p-6 text-xs font-semibold text-slate-600">
                  {WORKSPACE_COPY.opening.studio}
                </div>
                <div className="pop-card h-[420px] rounded-2xl p-4 lg:h-[560px]" />
              </div>
            }
          >
            <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-[156px_minmax(0,1fr)_336px] lg:items-start lg:gap-3.5">
            {isDesktopLg && (
              <PageStrip
                pages={pages}
                layers={layers}
                activeId={activePage?.id ?? null}
                onSelect={selectPageById}
                onMove={handleMovePage}
                onDelete={handleDeletePage}
                onToggleWatermark={(id) => {
                  const target = pagesRef.current.find((p) => p.id === id);
                  applyStudioEdit((cur) => ({
                    ...cur,
                    pages: cur.pages.map((p) =>
                      p.id === id ? { ...p, applyWatermark: !p.applyWatermark } : p
                    ),
                  }));
                  if (target) {
                    showStatusToast(
                      target.applyWatermark ? WORKSPACE_COPY.toast.muted : WORKSPACE_COPY.toast.shown
                    );
                  }
                }}
                onToggleFirstPageOnlyWatermark={(firstOnly) => {
                  applyStudioEdit((cur) => ({
                    ...cur,
                    pages: cur.pages.map((p, idx) => ({
                      ...p,
                      applyWatermark: idx === 0 ? true : !firstOnly,
                    })),
                  }));
                  showStatusToast(
                    firstOnly
                      ? WORKSPACE_COPY.toast.pageOneOnly
                      : WORKSPACE_COPY.toast.shownOnAll(pagesRef.current.length)
                  );
                }}
                onAddMore={() => fileInputRef.current?.click()}
                onDropFiles={(files) => handleIncomingFiles(files)}
              />
            )}

            <div
              className={`min-w-0 ${
                !mobileKeyboardOpen
                  ? 'sticky top-0 z-10 bg-[#eef5ff] pb-1 lg:static lg:bg-transparent lg:pb-0'
                  : ''
              }`}
            >

              {activePage && (
                <StageCanvas
                  page={activePage}
                  pageIndex={activeIndex}
                  totalPages={pages.length}
                  layers={layers}
                  activeLayer={activeLayer}
                  toolMode={toolMode}
                  onToolModeChange={switchStudioMode}
                  zoom={stageZoom}
                  onZoomChange={setStageZoom}
                  redactPointerTool={redactPointerTool}
                  onRedactPointerToolChange={setRedactPointerTool}
                  tempPanActive={spacePanHeld}
                  onPointerCanvasHoverChange={(hovered) => {
                    pointerOverCanvasRef.current = hovered;
                  }}
                  activeRedactionMode={activeRedactionMode}
                  activeRedactionColor={activeRedactionColor}
                  activeBlurBlockSize={activeBlurBlockSize}
                  activeBlurVariant={activeBlurVariant}
                  activePatternVariant={activePatternVariant}
                  activeMaskChar={activeMaskChar}
                  eyedropperActive={eyedropperActive}
                  onEyedropperActiveChange={setEyedropperActive}
                  onSampleColor={handleSampleColorFromDocument}
                  selectedRedactionIds={activeSelectedRedactionIds}
                  onSelectRedactions={setSelectedRedactionIds}
                  onAddRedaction={(box) =>
                    updateActivePage(
                      (p) => ({ ...p, redactions: [...p.redactions, box] }),
                      undefined,
                      true
                    )
                  }
                  onUpdateRedactions={handleUpdateRedactions}
                  onMoveRedactionsGroup={handleMoveRedactionsGroup}
                  onDeleteRedactions={handleDeleteRedactions}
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
                  cropDirty={cropDirty}
                  cropAspectRatio={activeCropAspectRatio}
                  exportFormat={exportFormat}
                  onCropDraftChange={(rect) => {
                    setCropDraft(rect);
                    setCropDirty(true);
                  }}
                  onRestoreCropDraft={(rect, dirty) => {
                    setCropDraft(rect);
                    setCropDirty(dirty);
                  }}
                  onApplyCrop={applyActiveCrop}
                  onResetCrop={handleResetCrop}
                  onExitCrop={handleExitCropToOrigin}
                  onCancelCrop={handleCancelCrop}
                  onEstimatedCropBytesChange={setEstimatedCropBytes}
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
                  onRemovePage={activePage ? () => handleDeletePage(activePage.id) : undefined}
                  onUnmutePageWatermark={
                    activePage
                      ? () => {
                          applyStudioEdit((cur) => ({
                            ...cur,
                            pages: cur.pages.map((p) =>
                              p.id === activePage.id ? { ...p, applyWatermark: true } : p
                            ),
                          }));
                          showStatusToast(WORKSPACE_COPY.toast.shown);
                        }
                      : undefined
                  }
                  onShowActiveLayer={
                    activeLayer
                      ? () => {
                          applyStudioEdit((cur) => ({
                            ...cur,
                            layers: cur.layers.map((l) =>
                              l.id === activeLayer.id ? { ...l, enabled: true } : l
                            ),
                          }));
                          showStatusToast(WORKSPACE_COPY.toast.layerShown);
                        }
                      : undefined
                  }
                  piiSuggestions={activePiiSuggestions}
                  onApplyPiiSuggestion={handleApplyPiiSuggestion}
                  getPdfPassword={getPdfPassword}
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
              activeBlurBlockSize={activeBlurBlockSize}
              onBlurBlockSizeChange={setActiveBlurBlockSize}
              activeBlurVariant={activeBlurVariant}
              onBlurVariantChange={setActiveBlurVariant}
              activePatternVariant={activePatternVariant}
              onPatternVariantChange={setActivePatternVariant}
              activeMaskChar={activeMaskChar}
              onMaskCharChange={setActiveMaskChar}
              eyedropperActive={eyedropperActive}
              onEyedropperActiveChange={setEyedropperActive}
              selectedRedactionIds={activeSelectedRedactionIds}
              onSelectRedactions={setSelectedRedactionIds}
              onUpdateRedactions={handleUpdateRedactions}
              onDeleteRedactions={handleDeleteRedactions}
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
                const count = activePage?.redactions.length ?? 0;
                updateActivePage((p) => ({ ...p, redactions: [] }), undefined, true);
                setSelectedRedactionIds([]);
                if (count > 0) {
                  showStatusToast(WORKSPACE_COPY.toast.cleared(count));
                }
              }}
              cropRect={activeCropRect}
              cropDims={activeCropDims}
              estimatedCropBytes={estimatedCropBytes}
              cropAspectPreset={cropAspectPreset}
              onCropAspectPresetChange={handleCropAspectPresetChange}
              onApplyCrop={applyActiveCrop}
              onResetCrop={handleResetCrop}
              onExitCrop={handleExitCropToOrigin}
              onCancelCrop={handleCancelCrop}
              exportFormat={exportFormat}
              onExportFormatChange={(fmt) => {
                setFormatTouched(true);
                clearPendingExport();
                setExportFormat(fmt);
              }}
              exportMode={exportMode}
              onExportModeChange={(mode) => {
                clearPendingExport();
                setExportMode(mode);
              }}
              uniqueSourceCount={uniqueSourceCount}
              bundleZip={bundleZip}
              onBundleZipChange={setBundleZip}
              targetBytes={targetBytes}
              onTargetBytesChange={(bytes) => {
                clearPendingExport();
                setTargetBytes(bytes);
              }}
              baseFilename={baseFilename}
              onBaseFilenameChange={(val) => {
                setFilenameTouched(true);
                setBaseFilename(val);
              }}
              exporting={exporting}
              exportProgress={exportProgress}
              exportStep={exportStep}
              lastExportSummary={lastExportSummary}
              pendingBlockedExport={
                pendingBlockedExport
                  ? {
                      filename: pendingBlockedExport.filename,
                      reason: pendingBlockedExport.reason,
                    }
                  : null
              }
              pdfPasswordEnabled={pdfPasswordEnabled}
              onPdfPasswordEnabledChange={(enabled) => {
                clearPendingExport();
                setPdfPasswordEnabled(enabled);
              }}
              pdfPassword={pdfPassword}
              onPdfPasswordChange={(pw) => {
                clearPendingExport();
                setPdfPassword(pw);
              }}
              onDownloadAnyway={() => void handleDownloadBlockedAnyway()}
              onDismissBlockedExport={clearPendingExport}
              onDownloadExportFile={(f) => triggerBlobDownload(f.blob, f.filename)}
              onSaveExportAsZip={() => void handleSaveSummaryAsZip()}
              onPrepareAnotherCopy={handleResetToHome}
              onExport={() => void handleExport()}
              piiScanResult={activePiiScan}
              piiSuggestions={activePiiSuggestions}
              piiScanning={piiScanning}
              ignoredPiiCount={activeIgnoredPiiIds.length}
              onScanPii={() => void handleScanActivePagePii()}
              onApplyPiiSuggestion={handleApplyPiiSuggestion}
              onApplyAllPii={handleApplyAllPii}
              onKeywordRedactAll={handleKeywordRedactAll}
              onIgnorePii={(id) => {
                setIgnoredPiiIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
                noteContentChange();
              }}
              onShowIgnoredPii={() => {
                setIgnoredPiiIds((prev) => prev.filter((id) => !activeIgnoredPiiIds.includes(id)));
                noteContentChange();
              }}
              leakNotice={leakNotice}
              preExportCheck={preExportControls}
            />
          </div>
          </Suspense>

          <div className="flex flex-wrap items-center justify-end gap-1.5 px-1 pt-1 lg:hidden">
            <OfflineStatusPill showInstallPrompt={hasCompletedExport} />
          </div>

          {!isDesktopLg && (
            <MobilePagesSheet
              open={mobilePagesOpen}
              pageCount={pages.length}
              onClose={closeMobilePages}
            >
              <Suspense fallback={null}>
                <PageStrip
                  pages={pages}
                  layers={layers}
                  activeId={activePage?.id ?? null}
                  onSelect={(id) => {
                    selectPageById(id);
                    closeMobilePages();
                  }}
                  onMove={handleMovePage}
                  onDelete={handleDeletePage}
                  onToggleWatermark={(id) => {
                    const target = pagesRef.current.find((p) => p.id === id);
                    applyStudioEdit((cur) => ({
                      ...cur,
                      pages: cur.pages.map((p) =>
                        p.id === id ? { ...p, applyWatermark: !p.applyWatermark } : p
                      ),
                    }));
                    if (target) {
                      showStatusToast(
                        target.applyWatermark ? WORKSPACE_COPY.toast.muted : WORKSPACE_COPY.toast.shown
                      );
                    }
                  }}
                  onToggleFirstPageOnlyWatermark={(firstOnly) => {
                    applyStudioEdit((cur) => ({
                      ...cur,
                      pages: cur.pages.map((p, idx) => ({
                        ...p,
                        applyWatermark: idx === 0 ? true : !firstOnly,
                      })),
                    }));
                    showStatusToast(
                      firstOnly
                        ? WORKSPACE_COPY.toast.pageOneOnly
                        : WORKSPACE_COPY.toast.shownOnAll(pagesRef.current.length)
                    );
                  }}
                  onAddMore={() => {
                    closeMobilePages();
                    fileInputRef.current?.click();
                  }}
                  onDropFiles={(files) => {
                    closeMobilePages();
                    handleIncomingFiles(files);
                  }}
                />
              </Suspense>
            </MobilePagesSheet>
          )}
        </div>
      )}

      {pages.length > 0 && (
        <MobileBottomDock
          activeMode={toolMode}
          exporting={exporting}
          hidden={mobileKeyboardOpen || mobilePagesOpen}
          onSelectMode={switchStudioMode}
          onDownload={() => void handleExport()}
          formatText={topFormatText}
        />
      )}
    </div>
  );
}
