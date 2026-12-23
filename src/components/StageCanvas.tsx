import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Crop,
  Eye,
  Hand,
  MousePointer,
  Move,
  RotateCcw,
  RotateCw,
  SquarePen,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  BlurVariant,
  CanvasLike,
  DocumentPage,
  ExportFormat,
  MaskChar,
  NormalizedRect,
  PatternVariant,
  RedactionBox,
  RedactionMode,
  WatermarkLayer,
} from '../lib/types';
import {
  computePiiChipPlacements,
  type ProjectedPiiSuggestion,
} from '../lib/pii/projection';
import { browserCanvasFactory, canvasToBlob, purgeCanvas } from '../lib/canvasLifecycle';
import { doesLayerApplyToPage, doesLayerPrintOnPage, renderPageToCanvas } from '../lib/compositor';
import { isLayerBlank } from '../lib/watermark/textFormat';
import { STAGE_COPY } from '../copy/stage';
import {
  applyAspectLockToRect,
  clamp01,
  drawRectWithAspect,
  estimateCroppedBytes,
  getOrientedDimensions,
  isNearFullCrop,
  normalizeRect,
  rectsIntersect,
} from '../lib/geometry';
import { decodePageSourceToCanvas } from '../lib/ingest';
import { getDefaultWatermarkPos } from '../lib/presets';
import type { StudioRedactPointerTool, StudioStageMode } from '../lib/shortcuts';
import {
  isColorFillMode,
} from '../lib/redact/fill';
import { SelectionQuickBar } from './SelectionQuickBar';
import { COMMON_COPY } from '../copy/common';

export type StageToolMode = StudioStageMode;

type RedactPointerTool = StudioRedactPointerTool;

function getIdleCursor(
  toolMode: StageToolMode,
  canDragWatermarkHere: boolean,
  redactPointerTool: RedactPointerTool,
  eyedropperActive = false
): string {
  if (eyedropperActive) return 'crosshair';
  if (toolMode === 'inspect') return 'default';
  if (toolMode === 'preview') return canDragWatermarkHere ? 'grab' : 'default';
  if (toolMode === 'redact') {
    if (redactPointerTool === 'draw') return 'crosshair';
    if (redactPointerTool === 'pan') return 'grab';
    return 'default';
  }
  return 'crosshair';
}

function computeFallbackBaseStageSize(
  containerW: number,
  containerH: number,
  docW: number,
  docH: number,
  padX = 40,
  padY = 40
): { w: number; h: number } {
  const safeW = Math.max(220, containerW - padX);
  const safeH = Math.max(200, containerH - padY);
  const safeDocW = Math.max(1, docW);
  const safeDocH = Math.max(1, docH);
  const scale = Math.min(safeW / safeDocW, safeH / safeDocH);
  return {
    w: Math.max(120, Math.round(safeDocW * scale)),
    h: Math.max(120, Math.round(safeDocH * scale)),
  };
}

type DragHandle = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface StageCanvasProps {
  page: DocumentPage;
  pageIndex: number;
  totalPages: number;
  layers: WatermarkLayer[];
  activeLayer: WatermarkLayer | null;
  toolMode: StageToolMode;
  onToolModeChange: (mode: StageToolMode) => void;
  activeRedactionMode: RedactionMode;
  activeRedactionColor: string;
  activeBlurBlockSize: number;
  activeBlurVariant: BlurVariant;
  activePatternVariant: PatternVariant;
  activeMaskChar: MaskChar;
  eyedropperActive: boolean;
  onEyedropperActiveChange: (active: boolean) => void;
  onSampleColor: (hex: string) => void;
  selectedRedactionIds: string[];
  onSelectRedactions: (ids: string[]) => void;
  onAddRedaction: (box: RedactionBox) => void;
  onUpdateRedactions: (ids: string[], patch: Partial<RedactionBox>) => void;
  onMoveRedactionsGroup: (updates: Array<{ id: string; x: number; y: number }>) => void;
  onDeleteRedactions: (ids: string[]) => void;
  onMoveWatermarkLayer: (layerId: string, posX: number, posY: number) => void;
  cropDraft: NormalizedRect | null;
  cropDirty?: boolean;
  cropAspectRatio?: number | null;
  exportFormat?: Exclude<ExportFormat, 'zip'>;
  onCropDraftChange: (rect: NormalizedRect) => void;
  onRestoreCropDraft?: (rect: NormalizedRect | null, dirty: boolean) => void;
  onApplyCrop: (crop: NormalizedRect | null) => void;
  onResetCrop?: () => void;
  onExitCrop: () => void;
  onCancelCrop: () => void;
  onEstimatedCropBytesChange?: (bytes: number | null) => void;
  onRotatePage: (delta: 90 | -90) => void;
  onRemovePage?: () => void;
  onUnmutePageWatermark?: () => void;
  onShowActiveLayer?: () => void;
  piiSuggestions?: ProjectedPiiSuggestion[];
  onApplyPiiSuggestion?: (suggestion: ProjectedPiiSuggestion) => void;
  zoom?: number;
  onZoomChange?: (next: number) => void;
  redactPointerTool?: RedactPointerTool;
  onRedactPointerToolChange?: (tool: RedactPointerTool) => void;
  tempPanActive?: boolean;
  onPointerCanvasHoverChange?: (hovered: boolean) => void;
  getPdfPassword?: (blob: Blob) => Promise<string | undefined>;
}

const PREVIEW_MAX_EDGE = 1100;
const MIN_BOX_SIZE = 0.008;

const HANDLE_POINTS: Array<{
  handle: Exclude<DragHandle, 'move'>;
  xFrac: number;
  yFrac: number;
  cursor: string;
}> = [
  { handle: 'nw', xFrac: 0, yFrac: 0, cursor: 'nwse-resize' },
  { handle: 'n', xFrac: 0.5, yFrac: 0, cursor: 'ns-resize' },
  { handle: 'ne', xFrac: 1, yFrac: 0, cursor: 'nesw-resize' },
  { handle: 'e', xFrac: 1, yFrac: 0.5, cursor: 'ew-resize' },
  { handle: 'se', xFrac: 1, yFrac: 1, cursor: 'nwse-resize' },
  { handle: 's', xFrac: 0.5, yFrac: 1, cursor: 'ns-resize' },
  { handle: 'sw', xFrac: 0, yFrac: 1, cursor: 'nesw-resize' },
  { handle: 'w', xFrac: 0, yFrac: 0.5, cursor: 'ew-resize' },
];

function hitTestBoxHandle(
  rect: NormalizedRect,
  nx: number,
  ny: number,
  surfaceW: number,
  surfaceH: number
): DragHandle | null {
  const tolX = Math.max(0.018, 12 / Math.max(1, surfaceW));
  const tolY = Math.max(0.018, 12 / Math.max(1, surfaceH));

  for (const hp of HANDLE_POINTS) {
    const hx = rect.x + rect.width * hp.xFrac;
    const hy = rect.y + rect.height * hp.yFrac;
    if (Math.abs(nx - hx) <= tolX && Math.abs(ny - hy) <= tolY) {
      return hp.handle;
    }
  }

  if (
    nx >= rect.x &&
    nx <= rect.x + rect.width &&
    ny >= rect.y &&
    ny <= rect.y + rect.height
  ) {
    return 'move';
  }
  return null;
}

function resizeRectWithHandle(
  initial: NormalizedRect,
  handle: DragHandle,
  dx: number,
  dy: number
): NormalizedRect {
  if (handle === 'move') {
    return {
      x: clamp01(Math.min(1 - initial.width, initial.x + dx)),
      y: clamp01(Math.min(1 - initial.height, initial.y + dy)),
      width: initial.width,
      height: initial.height,
    };
  }

  let left = initial.x;
  let right = initial.x + initial.width;
  let top = initial.y;
  let bottom = initial.y + initial.height;

  if (handle.includes('w')) {
    left = Math.max(0, Math.min(right - MIN_BOX_SIZE, initial.x + dx));
  }
  if (handle.includes('e')) {
    right = Math.min(1, Math.max(left + MIN_BOX_SIZE, initial.x + initial.width + dx));
  }
  if (handle.includes('n')) {
    top = Math.max(0, Math.min(bottom - MIN_BOX_SIZE, initial.y + dy));
  }
  if (handle.includes('s')) {
    bottom = Math.min(1, Math.max(top + MIN_BOX_SIZE, initial.y + initial.height + dy));
  }

  return {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  };
}

function getCursorForHandle(handle: DragHandle | null, toolMode: StageToolMode, isDragging: boolean): string {
  if (toolMode === 'preview') return isDragging ? 'grabbing' : 'grab';
  if (!handle) return 'crosshair';
  if (handle === 'move') return isDragging ? 'grabbing' : 'grab';
  const match = HANDLE_POINTS.find((h) => h.handle === handle);
  return match?.cursor ?? 'crosshair';
}

export function StageCanvas({
  page,
  pageIndex,
  totalPages,
  layers,
  activeLayer,
  toolMode,
  onToolModeChange,
  activeRedactionMode,
  activeRedactionColor,
  activeBlurBlockSize,
  activeBlurVariant,
  activePatternVariant,
  activeMaskChar,
  eyedropperActive,
  onEyedropperActiveChange,
  onSampleColor,
  selectedRedactionIds,
  onSelectRedactions,
  onAddRedaction,
  onUpdateRedactions,
  onMoveRedactionsGroup,
  onDeleteRedactions,
  onMoveWatermarkLayer,
  cropDraft,
  cropDirty = false,
  cropAspectRatio = null,
  exportFormat = 'pdf',
  onCropDraftChange,
  onRestoreCropDraft,
  onApplyCrop,
  onResetCrop,
  onExitCrop,
  onCancelCrop,
  onEstimatedCropBytesChange,
  onRotatePage,
  onRemovePage,
  onUnmutePageWatermark,
  onShowActiveLayer,
  piiSuggestions = [],
  onApplyPiiSuggestion,
  zoom: controlledZoom,
  onZoomChange,
  redactPointerTool: controlledRedactTool,
  onRedactPointerToolChange,
  tempPanActive = false,
  onPointerCanvasHoverChange,
  getPdfPassword,
}: StageCanvasProps) {
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceCacheRef = useRef<{ pageId: string; canvas: CanvasLike } | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const stageScrollRef = useRef<HTMLDivElement | null>(null);

  const [uncontrolledZoom, setUncontrolledZoom] = useState<number>(1);
  const zoom = controlledZoom ?? uncontrolledZoom;
  const setZoom = (updater: number | ((prev: number) => number)) => {
    const next = typeof updater === 'function' ? updater(zoom) : updater;
    if (onZoomChange) onZoomChange(next);
    else setUncontrolledZoom(next);
  };
  const [baseStageSize, setBaseStageSize] = useState<{ w: number; h: number } | null>(null);
  const [isMobileSm, setIsMobileSm] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)').matches : false
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsMobileSm(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  const [decoding, setDecoding] = useState<boolean>(false);
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [decodeAttempt, setDecodeAttempt] = useState<number>(0);
  const [hoverCursor, setHoverCursor] = useState<string>('grab');
  const [canvasHint, setCanvasHint] = useState<string | null>(null);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function showCanvasHint(message: string) {
    setCanvasHint(message);
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    hintTimerRef.current = setTimeout(() => setCanvasHint(null), 2600);
  }

  const activeLayerVisibleHere = Boolean(
    activeLayer && doesLayerApplyToPage(activeLayer, page, pageIndex, totalPages)
  );
  const canDragWatermarkHere =
    toolMode === 'preview' &&
    activeLayerVisibleHere &&
    Boolean(activeLayer && activeLayer.style !== 'tiled' && !isLayerBlank(activeLayer));

  const watermarkSuppressionReason: { text: string; action?: 'unmute' | 'showLayer' } | null =
    toolMode === 'preview' && activeLayer
      ? !page.applyWatermark
        ? { text: COMMON_COPY.mutedOnPage(pageIndex + 1), action: 'unmute' }
        : !activeLayer.enabled
          ? { text: COMMON_COPY.layerHidden, action: 'showLayer' }
          : !activeLayerVisibleHere
            ? {
                text: STAGE_COPY.hint.layerElsewhere(activeLayer.pageRange, pageIndex + 1),
              }
            : isLayerBlank(activeLayer)
              ? { text: COMMON_COPY.emptyWatermark }
              : activeLayer.style === 'tiled'
                ? { text: STAGE_COPY.hint.tiled }
                : null
      : null;

  const [uncontrolledRedactTool, setUncontrolledRedactTool] = useState<RedactPointerTool>('draw');
  const redactPointerTool = controlledRedactTool ?? uncontrolledRedactTool;
  const setRedactPointerTool = (next: RedactPointerTool) => {
    if (onRedactPointerToolChange) onRedactPointerToolChange(next);
    else setUncontrolledRedactTool(next);
  };
  const effectiveRedactTool: RedactPointerTool =
    tempPanActive && toolMode === 'redact' ? 'pan' : redactPointerTool;
  const [watermarkTouchDrag, setWatermarkTouchDrag] = useState<boolean>(false);
  const [draftBox, setDraftBox] = useState<NormalizedRect | null>(null);
  const [marqueeRect, setMarqueeRect] = useState<NormalizedRect | null>(null);
  const dragStateRef = useRef<{
    kind:
      | 'draw'
      | 'marquee'
      | 'handle'
      | 'group-move'
      | 'crop-handle'
      | 'crop-draw'
      | 'wm-move'
      | 'stage-pan';
    handle?: DragHandle;
    startX: number;
    startY: number;
    startClientX?: number;
    startClientY?: number;
    startScrollLeft?: number;
    startScrollTop?: number;
    boxId?: string;
    initialRect: NormalizedRect;
    groupInitialBoxes?: Array<{ id: string; x: number; y: number; width: number; height: number }>;
    marqueeAdditive?: boolean;
    initialSelectedIds?: string[];
    layerId?: string;
    initialPos?: { x: number; y: number };
    pointerId?: number;
    restoreCropRect?: NormalizedRect | null;
    restoreCropDirty?: boolean;
  } | null>(null);
  const baseCropBytesRef = useRef<{
    pageId: string;
    format: string;
    rotation: number;
    bytes: number;
  } | null>(null);
  const lastCropEstRef = useRef<number | null>(null);
  const [estimatedCropBytes, setEstimatedCropBytes] = useState<number | null>(null);

  const cropRect: NormalizedRect =
    cropDraft ?? page.prep.crop ?? { x: 0.08, y: 0.08, width: 0.84, height: 0.84 };

  const emitCropEstimate = (bytes: number | null) => {
    if (lastCropEstRef.current === bytes) return;
    lastCropEstRef.current = bytes;
    setEstimatedCropBytes(bytes);
    onEstimatedCropBytesChange?.(bytes);
  };

  useEffect(() => {
    if (toolMode !== 'crop') {
      emitCropEstimate(null);
      return;
    }

    const fmt = exportFormat === 'png' ? 'png' : 'jpg';
    const mime: 'image/jpeg' | 'image/png' = fmt === 'png' ? 'image/png' : 'image/jpeg';
    const isFullCrop = isNearFullCrop(cropRect);
    const cachedBase =
      baseCropBytesRef.current?.pageId === page.id &&
      baseCropBytesRef.current.format === fmt &&
      baseCropBytesRef.current.rotation === page.prep.rotation
        ? baseCropBytesRef.current.bytes
        : null;

    if (cachedBase !== null && isFullCrop) {
      emitCropEstimate(Math.max(1024, Math.round(cachedBase)));
      return;
    }

    if (cachedBase !== null) {
      emitCropEstimate(estimateCroppedBytes(cachedBase, cropRect));
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled || dragStateRef.current) return;
      const srcEntry = sourceCacheRef.current;
      if (!srcEntry || srcEntry.pageId !== page.id) return;

      try {
        if (cachedBase === null) {
          const fullRendered = renderPageToCanvas(
            srcEntry.canvas,
            { ...page, prep: { ...page.prep, crop: null } },
            [],
            Math.min(PREVIEW_MAX_EDGE, 900),
            browserCanvasFactory,
            0,
            1
          );
          let fullBytes: number | null = null;
          try {
            const fullBlob = await canvasToBlob(fullRendered, mime, 0.82);
            if (!cancelled) {
              fullBytes = fullBlob.size;
              baseCropBytesRef.current = {
                pageId: page.id,
                format: fmt,
                rotation: page.prep.rotation,
                bytes: fullBlob.size,
              };
            }
          } finally {
            purgeCanvas(fullRendered);
          }
          if (cancelled) return;
          if (isFullCrop && fullBytes !== null) {
            emitCropEstimate(Math.max(1024, Math.round(fullBytes)));
            return;
          }
        }

        if (cancelled || dragStateRef.current) return;
        const croppedCanvas = renderPageToCanvas(
          srcEntry.canvas,
          { ...page, prep: { ...page.prep, crop: cropRect } },
          [],
          Math.min(PREVIEW_MAX_EDGE, 900),
          browserCanvasFactory,
          0,
          1
        );
        try {
          const blob = await canvasToBlob(croppedCanvas, mime, 0.82);
          if (!cancelled) {
            emitCropEstimate(Math.max(1024, Math.round(blob.size)));
          }
        } finally {
          purgeCanvas(croppedCanvas);
        }
      } catch {
        // Keep heuristic estimate if preview encoding fails.
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [toolMode, page.id, page.sourceType, page.prep.rotation, cropRect.x, cropRect.y, cropRect.width, cropRect.height, exportFormat, decoding]);

  useEffect(() => {
    function onCaptureKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      const drag = dragStateRef.current;
      if (!drag || (drag.kind !== 'crop-draw' && drag.kind !== 'crop-handle')) return;
      e.preventDefault();
      e.stopPropagation();
      dragStateRef.current = null;
      if (drag.pointerId !== undefined && overlayRef.current?.hasPointerCapture(drag.pointerId)) {
        try {
          overlayRef.current.releasePointerCapture(drag.pointerId);
        } catch {
          // Ignore already-released capture.
        }
      }
      if (onRestoreCropDraft) {
        onRestoreCropDraft(drag.restoreCropRect ?? null, Boolean(drag.restoreCropDirty));
      }
      setHoverCursor(getIdleCursor('crop', false, effectiveRedactTool, false));
    }

    window.addEventListener('keydown', onCaptureKeyDown, true);
    return () => window.removeEventListener('keydown', onCaptureKeyDown, true);
  }, [onRestoreCropDraft, effectiveRedactTool]);

  useEffect(() => {
    if (toolMode !== 'preview') setWatermarkTouchDrag(false);
  }, [toolMode]);

  useEffect(() => {
    setHoverCursor(
      getIdleCursor(toolMode, canDragWatermarkHere, effectiveRedactTool, eyedropperActive)
    );
  }, [toolMode, canDragWatermarkHere, effectiveRedactTool, eyedropperActive]);

  useEffect(() => {
    return () => {
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadSource() {
      if (decodeAttempt === 0 && sourceCacheRef.current?.pageId === page.id) return;
      if (sourceCacheRef.current) {
        purgeCanvas(sourceCacheRef.current.canvas);
        sourceCacheRef.current = null;
      }
      setDecoding(true);
      setDecodeError(null);
      try {
        const pw = page.sourceType === 'pdf' && getPdfPassword ? await getPdfPassword(page.sourceBlob) : undefined;
        const src = await decodePageSourceToCanvas(
          page,
          PREVIEW_MAX_EDGE,
          browserCanvasFactory,
          undefined,
          pw
        );
        if (cancelled) {
          purgeCanvas(src);
          return;
        }
        sourceCacheRef.current = { pageId: page.id, canvas: src };
      } catch (err) {
        if (!cancelled) {
          setDecodeError(err instanceof Error ? err.message : STAGE_COPY.page.decodeFailed);
        }
      } finally {
        if (!cancelled) setDecoding(false);
      }
    }

    void loadSource();
    return () => {
      cancelled = true;
    };
  }, [page.id, page.sourceBlob, decodeAttempt]);

  useEffect(() => {
    return () => {
      if (sourceCacheRef.current) {
        purgeCanvas(sourceCacheRef.current.canvas);
        sourceCacheRef.current = null;
      }
      if (displayCanvasRef.current) {
        purgeCanvas(displayCanvasRef.current as unknown as CanvasLike);
      }
    };
  }, []);

  useEffect(() => {
    let rafId = 0;
    rafId = requestAnimationFrame(() => {
      const srcEntry = sourceCacheRef.current;
      const target = displayCanvasRef.current;
      if (!srcEntry || srcEntry.pageId !== page.id || !target) return;

      const effectivePage: DocumentPage =
        toolMode === 'crop' ? { ...page, prep: { ...page.prep, crop: null } } : page;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rendered = renderPageToCanvas(
        srcEntry.canvas,
        effectivePage,
        layers,
        Math.min(PREVIEW_MAX_EDGE, Math.round(720 * dpr)),
        browserCanvasFactory,
        pageIndex,
        totalPages
      );
      try {
        if (target.width !== rendered.width) target.width = rendered.width;
        if (target.height !== rendered.height) target.height = rendered.height;
        const ctx = target.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, target.width, target.height);
          ctx.drawImage(rendered as unknown as CanvasImageSource, 0, 0);
        }
        if (zoom <= 1) {
          requestAnimationFrame(() => {
            const c = displayCanvasRef.current;
            if (!c || c.offsetWidth <= 0 || c.offsetHeight <= 0) return;
            setBaseStageSize((prev) =>
              prev && prev.w === c.offsetWidth && prev.h === c.offsetHeight
                ? prev
                : { w: c.offsetWidth, h: c.offsetHeight }
            );
          });
        } else {
          const containerW = stageScrollRef.current?.clientWidth ?? 640;
          const containerH =
            stageScrollRef.current?.clientHeight ?? Math.round(window.innerHeight * 0.6);
          const next = computeFallbackBaseStageSize(
            containerW,
            containerH,
            rendered.width,
            rendered.height,
            48,
            48
          );
          setBaseStageSize((prev) =>
            prev && prev.w === next.w && prev.h === next.h ? prev : next
          );
        }
      } finally {
        purgeCanvas(rendered);
      }
    });

    return () => cancelAnimationFrame(rafId);
  }, [page, pageIndex, totalPages, layers, toolMode, decoding, zoom]);

  useEffect(() => {
    if (zoom > 1) return;
    const target = displayCanvasRef.current;
    if (!target || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (target.offsetWidth > 0 && target.offsetHeight > 0) {
        setBaseStageSize((prev) =>
          prev && prev.w === target.offsetWidth && prev.h === target.offsetHeight
            ? prev
            : { w: target.offsetWidth, h: target.offsetHeight }
        );
      }
    });
    ro.observe(target);
    return () => ro.disconnect();
  }, [zoom, page.id]);

  function getPointerMetrics(clientX: number, clientY: number) {
    const el = overlayRef.current;
    if (!el) return { nx: 0, ny: 0, w: 1, h: 1 };
    const rect = el.getBoundingClientRect();
    return {
      nx: clamp01((clientX - rect.left) / Math.max(1, rect.width)),
      ny: clamp01((clientY - rect.top) / Math.max(1, rect.height)),
      w: rect.width,
      h: rect.height,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    const { nx, ny, w, h } = getPointerMetrics(e.clientX, e.clientY);

    if (toolMode === 'inspect') {
      showCanvasHint(STAGE_COPY.hint.lockedClick);
      return;
    }

    if (eyedropperActive && toolMode === 'redact') {
      if (decoding) {
        showCanvasHint(STAGE_COPY.hint.pageLoading);
        return;
      }
      const target = displayCanvasRef.current;
      const srcEntry = sourceCacheRef.current;
      const effectivePage: DocumentPage = { ...page };
      const hasWatermarks = layers.some((l) =>
        doesLayerPrintOnPage(l, effectivePage, pageIndex, totalPages)
      );
      if (
        hasWatermarks &&
        srcEntry &&
        srcEntry.pageId === page.id &&
        target &&
        target.width > 0 &&
        target.height > 0
      ) {
        const cleanCanvas = renderPageToCanvas(
          srcEntry.canvas,
          effectivePage,
          [],
          Math.max(target.width, target.height),
          browserCanvasFactory,
          pageIndex,
          totalPages
        );
        try {
          const cleanCtx = cleanCanvas.getContext('2d');
          if (
            cleanCtx &&
            typeof cleanCtx.getImageData === 'function' &&
            cleanCanvas.width > 0 &&
            cleanCanvas.height > 0
          ) {
            const px = Math.min(cleanCanvas.width - 1, Math.max(0, Math.floor(nx * cleanCanvas.width)));
            const py = Math.min(cleanCanvas.height - 1, Math.max(0, Math.floor(ny * cleanCanvas.height)));
            const data = cleanCtx.getImageData(px, py, 1, 1).data;
            const toHex = (n: number) => n.toString(16).padStart(2, '0');
            onSampleColor(`#${toHex(data[0])}${toHex(data[1])}${toHex(data[2])}`);
            return;
          }
        } finally {
          purgeCanvas(cleanCanvas);
        }
      }
      const ctx = target?.getContext('2d');
      if (target && ctx && target.width > 0 && target.height > 0) {
        const px = Math.min(target.width - 1, Math.max(0, Math.floor(nx * target.width)));
        const py = Math.min(target.height - 1, Math.max(0, Math.floor(ny * target.height)));
        const data = ctx.getImageData(px, py, 1, 1).data;
        const toHex = (n: number) => n.toString(16).padStart(2, '0');
        onSampleColor(`#${toHex(data[0])}${toHex(data[1])}${toHex(data[2])}`);
      } else {
        onEyedropperActiveChange(false);
      }
      return;
    }

    if (toolMode === 'preview') {
      if (!canDragWatermarkHere || !activeLayer) {
        if (watermarkSuppressionReason) showCanvasHint(watermarkSuppressionReason.text);
        return;
      }
      if (e.pointerType !== 'mouse' && !watermarkTouchDrag) {
        showCanvasHint(STAGE_COPY.hint.moveMark);
        return;
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      const startPos = getDefaultWatermarkPos(activeLayer);
      dragStateRef.current = {
        kind: 'wm-move',
        startX: nx,
        startY: ny,
        initialRect: { x: 0, y: 0, width: 0, height: 0 },
        layerId: activeLayer.id,
        initialPos: startPos,
      };
      setHoverCursor('grabbing');
      return;
    }

    if (toolMode === 'redact' && effectiveRedactTool === 'pan') {
      if (e.pointerType === 'mouse' && stageScrollRef.current && zoom > 1) {
        e.currentTarget.setPointerCapture(e.pointerId);
        dragStateRef.current = {
          kind: 'stage-pan',
          startX: nx,
          startY: ny,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startScrollLeft: stageScrollRef.current.scrollLeft,
          startScrollTop: stageScrollRef.current.scrollTop,
          initialRect: { x: 0, y: 0, width: 0, height: 0 },
        };
        setHoverCursor('grabbing');
      }
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);

    if (toolMode === 'crop') {
      const hit = hitTestBoxHandle(cropRect, nx, ny, w, h);
      if (hit) {
        dragStateRef.current = {
          kind: 'crop-handle',
          handle: hit,
          startX: nx,
          startY: ny,
          initialRect: { ...cropRect },
          pointerId: e.pointerId,
          restoreCropRect: cropDraft,
          restoreCropDirty: cropDirty,
        };
        setHoverCursor(getCursorForHandle(hit, 'crop', true));
      } else {
        const orient = getOrientedDimensions(page.width, page.height, { ...page.prep, crop: null });
        const init = cropAspectRatio
          ? drawRectWithAspect(nx, ny, nx, ny, orient.width, orient.height, cropAspectRatio)
          : { x: nx, y: ny, width: 0.02, height: 0.02 };
        dragStateRef.current = {
          kind: 'crop-draw',
          startX: nx,
          startY: ny,
          initialRect: init,
          pointerId: e.pointerId,
          restoreCropRect: cropDraft,
          restoreCropDirty: cropDirty,
        };
        onCropDraftChange(init);
        setHoverCursor('crosshair');
      }
      return;
    }

    const selectedSet = new Set(selectedRedactionIds);
    const singleSelected =
      selectedRedactionIds.length === 1
        ? page.redactions.find((b) => b.id === selectedRedactionIds[0]) ?? null
        : null;
    if (singleSelected) {
      const selHit = hitTestBoxHandle(singleSelected, nx, ny, w, h);
      if (selHit) {
        dragStateRef.current = {
          kind: 'handle',
          handle: selHit,
          startX: nx,
          startY: ny,
          boxId: singleSelected.id,
          initialRect: {
            x: singleSelected.x,
            y: singleSelected.y,
            width: singleSelected.width,
            height: singleSelected.height,
          },
        };
        setHoverCursor(getCursorForHandle(selHit, 'redact', true));
        return;
      }
    }

    const hitBox = [...page.redactions].reverse().find(
      (b) => hitTestBoxHandle(b, nx, ny, w, h) !== null
    );
    if (hitBox) {
      if (e.shiftKey || e.metaKey || e.ctrlKey) {
        const nextIds = selectedSet.has(hitBox.id)
          ? selectedRedactionIds.filter((id) => id !== hitBox.id)
          : [...selectedRedactionIds, hitBox.id];
        onSelectRedactions(nextIds);
        return;
      }

      if (selectedSet.has(hitBox.id) && selectedRedactionIds.length >= 2) {
        const groupBoxes = page.redactions
          .filter((b) => selectedSet.has(b.id))
          .map((b) => ({ id: b.id, x: b.x, y: b.y, width: b.width, height: b.height }));
        dragStateRef.current = {
          kind: 'group-move',
          startX: nx,
          startY: ny,
          initialRect: { x: 0, y: 0, width: 0, height: 0 },
          groupInitialBoxes: groupBoxes,
        };
        setHoverCursor('grabbing');
        return;
      }

      const handle = hitTestBoxHandle(hitBox, nx, ny, w, h) ?? 'move';
      onSelectRedactions([hitBox.id]);
      dragStateRef.current = {
        kind: 'handle',
        handle,
        startX: nx,
        startY: ny,
        boxId: hitBox.id,
        initialRect: {
          x: hitBox.x,
          y: hitBox.y,
          width: hitBox.width,
          height: hitBox.height,
        },
      };
      setHoverCursor(getCursorForHandle(handle, 'redact', true));
      return;
    }

    if (redactPointerTool === 'select' || e.shiftKey) {
      const startSel = e.shiftKey ? selectedRedactionIds : [];
      if (!e.shiftKey) onSelectRedactions([]);
      const mRect = { x: nx, y: ny, width: 0.005, height: 0.005 };
      dragStateRef.current = {
        kind: 'marquee',
        startX: nx,
        startY: ny,
        initialRect: mRect,
        marqueeAdditive: e.shiftKey,
        initialSelectedIds: startSel,
      };
      setMarqueeRect(mRect);
      setHoverCursor('crosshair');
      return;
    }

    onSelectRedactions([]);
    const draft = { x: nx, y: ny, width: 0.01, height: 0.01 };
    dragStateRef.current = {
      kind: 'draw',
      startX: nx,
      startY: ny,
      initialRect: draft,
    };
    setDraftBox(draft);
    setHoverCursor('crosshair');
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const { nx, ny, w, h } = getPointerMetrics(e.clientX, e.clientY);
    const drag = dragStateRef.current;

    if (!drag) {
      if (eyedropperActive) {
        setHoverCursor('crosshair');
        return;
      }
      if (toolMode === 'preview') {
        setHoverCursor(activeLayer && activeLayer.style !== 'tiled' ? 'grab' : 'default');
        return;
      }
      if (toolMode === 'crop') {
        const hit = hitTestBoxHandle(cropRect, nx, ny, w, h);
        setHoverCursor(getCursorForHandle(hit, 'crop', false));
      } else if (toolMode === 'redact') {
        if (effectiveRedactTool === 'pan') {
          setHoverCursor('grab');
          return;
        }
        const singleSelected =
          selectedRedactionIds.length === 1
            ? page.redactions.find((b) => b.id === selectedRedactionIds[0]) ?? null
            : null;
        if (singleSelected) {
          const hit = hitTestBoxHandle(singleSelected, nx, ny, w, h);
          if (hit) {
            setHoverCursor(getCursorForHandle(hit, 'redact', false));
            return;
          }
        }
        const anyHit = [...page.redactions].reverse().find(
          (b) => hitTestBoxHandle(b, nx, ny, w, h) !== null
        );
        if (anyHit) {
          const hKind = hitTestBoxHandle(anyHit, nx, ny, w, h);
          setHoverCursor(getCursorForHandle(hKind, 'redact', false));
        } else {
          setHoverCursor(getIdleCursor(toolMode, canDragWatermarkHere, effectiveRedactTool));
        }
      }
      return;
    }

    if (drag.kind === 'stage-pan') {
      const scroller = stageScrollRef.current;
      if (
        scroller &&
        drag.startClientX !== undefined &&
        drag.startClientY !== undefined &&
        drag.startScrollLeft !== undefined &&
        drag.startScrollTop !== undefined
      ) {
        scroller.scrollLeft = drag.startScrollLeft - (e.clientX - drag.startClientX);
        scroller.scrollTop = drag.startScrollTop - (e.clientY - drag.startClientY);
      }
      return;
    }

    const dx = nx - drag.startX;
    const dy = ny - drag.startY;

    if (drag.kind === 'wm-move' && drag.layerId && drag.initialPos) {
      onMoveWatermarkLayer(
        drag.layerId,
        clamp01(drag.initialPos.x + dx),
        clamp01(drag.initialPos.y + dy)
      );
    } else if (drag.kind === 'draw') {
      setDraftBox(
        normalizeRect({
          x: drag.startX,
          y: drag.startY,
          width: dx,
          height: dy,
        })
      );
    } else if (drag.kind === 'marquee') {
      const m = normalizeRect({
        x: drag.startX,
        y: drag.startY,
        width: dx,
        height: dy,
      });
      setMarqueeRect(m);
      const hits = page.redactions.filter((b) => rectsIntersect(m, b)).map((b) => b.id);
      const merged = drag.marqueeAdditive
        ? Array.from(new Set([...(drag.initialSelectedIds ?? []), ...hits]))
        : hits;
      onSelectRedactions(merged);
    } else if (drag.kind === 'group-move' && drag.groupInitialBoxes) {
      onMoveRedactionsGroup(
        drag.groupInitialBoxes.map((b) => ({
          id: b.id,
          x: clamp01(Math.min(1 - b.width, b.x + dx)),
          y: clamp01(Math.min(1 - b.height, b.y + dy)),
        }))
      );
    } else if (drag.kind === 'crop-draw') {
      const orient = getOrientedDimensions(page.width, page.height, { ...page.prep, crop: null });
      onCropDraftChange(
        cropAspectRatio
          ? drawRectWithAspect(
              drag.startX,
              drag.startY,
              nx,
              ny,
              orient.width,
              orient.height,
              cropAspectRatio
            )
          : normalizeRect({
              x: drag.startX,
              y: drag.startY,
              width: dx,
              height: dy,
            })
      );
    } else if (drag.kind === 'crop-handle' && drag.handle) {
      const orient = getOrientedDimensions(page.width, page.height, { ...page.prep, crop: null });
      onCropDraftChange(
        cropAspectRatio
          ? applyAspectLockToRect(
              drag.initialRect,
              drag.handle,
              dx,
              dy,
              orient.width,
              orient.height,
              cropAspectRatio
            )
          : resizeRectWithHandle(drag.initialRect, drag.handle, dx, dy)
      );
    } else if (drag.kind === 'handle' && drag.handle && drag.boxId) {
      onUpdateRedactions(
        [drag.boxId],
        resizeRectWithHandle(drag.initialRect, drag.handle, dx, dy)
      );
    }
  }

  function handlePointerCancel(e: React.PointerEvent<HTMLDivElement>) {
    dragStateRef.current = null;
    setDraftBox(null);
    setMarqueeRect(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setHoverCursor(
      getIdleCursor(toolMode, canDragWatermarkHere, effectiveRedactTool, eyedropperActive)
    );
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragStateRef.current;
    if (!drag) return;
    dragStateRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setHoverCursor(
      getIdleCursor(toolMode, canDragWatermarkHere, effectiveRedactTool, eyedropperActive)
    );

    if (drag.kind === 'draw' && draftBox) {
      if (draftBox.width >= MIN_BOX_SIZE && draftBox.height >= MIN_BOX_SIZE) {
        const id = `red-${Math.random().toString(36).slice(2, 9)}`;
        onAddRedaction({
          id,
          ...draftBox,
          mode: activeRedactionMode,
          color: isColorFillMode(activeRedactionMode) ? activeRedactionColor : undefined,
          blurBlockSize: activeRedactionMode === 'pixelate' ? activeBlurBlockSize : undefined,
          blurVariant: activeRedactionMode === 'pixelate' ? activeBlurVariant : undefined,
          patternVariant: activeRedactionMode === 'pattern' ? activePatternVariant : undefined,
          maskChar: activeRedactionMode === 'mask-stars' ? activeMaskChar : undefined,
        });
        onSelectRedactions([id]);
      } else if (draftBox.width > 0.002 || draftBox.height > 0.002) {
        showCanvasHint(STAGE_COPY.hint.widerBox);
      }
      setDraftBox(null);
    } else if (drag.kind === 'marquee') {
      setMarqueeRect(null);
    }
  }

  const safeTitle = page.sourceName.trim() || STAGE_COPY.page.untitled;
  const orientedDims = getOrientedDimensions(page.width, page.height, page.prep);
  const previewCropDims =
    toolMode === 'crop'
      ? getOrientedDimensions(page.width, page.height, { ...page.prep, crop: cropRect })
      : orientedDims;
  const selectedIdSet = new Set(selectedRedactionIds);
  const selectedBoxes =
    toolMode === 'redact' && selectedRedactionIds.length > 0
      ? page.redactions.filter((b) => selectedIdSet.has(b.id))
      : [];
  const selectedBounds: NormalizedRect | null =
    selectedBoxes.length === 0
      ? null
      : selectedBoxes.length === 1
        ? selectedBoxes[0]
        : (() => {
            const minX = Math.min(...selectedBoxes.map((b) => b.x));
            const minY = Math.min(...selectedBoxes.map((b) => b.y));
            const maxX = Math.max(...selectedBoxes.map((b) => b.x + b.width));
            const maxY = Math.max(...selectedBoxes.map((b) => b.y + b.height));
            return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
          })();
  const dockQuickBar = isMobileSm || zoom > 1;

  const piiPlacements = computePiiChipPlacements(piiSuggestions);
  const effectiveBaseSize =
    baseStageSize ??
    computeFallbackBaseStageSize(
      stageScrollRef.current?.clientWidth ?? 640,
      stageScrollRef.current?.clientHeight ??
        (typeof window !== 'undefined' ? Math.round(window.innerHeight * 0.6) : 480),
      orientedDims.width,
      orientedDims.height
    );
  const isZoomedLayout = zoom > 1;
  const miniBarBoundsStyle = (() => {
    if (!selectedBounds) return null;
    const centerX = selectedBounds.x + selectedBounds.width / 2;
    const alignRight = centerX > 0.55;
    const mbLeft = alignRight
      ? 'auto'
      : `${Math.min(64, Math.max(2, selectedBounds.x * 100))}%`;
    const mbRight = alignRight
      ? `${Math.min(64, Math.max(2, (1 - (selectedBounds.x + selectedBounds.width)) * 100))}%`
      : 'auto';
    const isAbove = selectedBounds.y > 0.14;
    const isBelow = !isAbove && selectedBounds.y + selectedBounds.height <= 0.85;
    return {
      vars: {
        '--mb-left': mbLeft,
        '--mb-right': mbRight,
        ...(isAbove
          ? { top: `${selectedBounds.y * 100}%` }
          : isBelow
            ? { top: `${(selectedBounds.y + selectedBounds.height) * 100}%` }
            : { bottom: '6px' }),
      } as React.CSSProperties & Record<'--mb-left' | '--mb-right', string>,
      verticalClass: isAbove ? '-translate-y-[calc(100%+6px)]' : isBelow ? 'translate-y-1.5' : '',
    };
  })();

  return (
    <div className="pop-card flex min-w-0 flex-col gap-1 overflow-x-clip rounded-2xl p-1.5 sm:gap-2.5 sm:p-3">
      {/* Canvas Integrated Toolbar */}
      <div className="flex flex-col gap-1 border-b border-[#e2edfc] pb-1 sm:gap-1.5 sm:pb-2">
        <div className="hidden min-h-[22px] items-center gap-2 text-xs xl:flex">
          <span
            dir="auto"
            title={safeTitle}
            className="min-w-0 flex-1 truncate font-semibold text-slate-900"
          >
            {safeTitle}
          </span>
          <span className="tabular-nums shrink-0 rounded-lg bg-[#eef5ff] px-2 py-0.5 text-[11px] font-semibold text-[#155ec2]">
            {previewCropDims.width}×{previewCropDims.height}
          </span>
          {page.prep.crop && toolMode !== 'crop' && (
            <button
              type="button"
              onClick={() => onApplyCrop(null)}
              title={STAGE_COPY.crop.resetTitle}
              className="shrink-0 cursor-pointer rounded-lg border border-[#cfe2fb] bg-white px-2 py-0.5 text-[10px] font-bold text-[#155ec2] hover:bg-[#eef5ff]"
            >
              {STAGE_COPY.crop.croppedReset}
            </button>
          )}
        </div>

        <div className="flex min-h-[30px] min-w-0 flex-wrap items-center justify-between gap-1 sm:min-h-[34px] sm:gap-1.5">
          {/* Direct Canvas Interaction Mode Buttons — desktop only (mobile uses single MobileBottomDock) */}
          <div className="hidden items-center gap-0.5 rounded-xl border border-[#cfe2fb] bg-[#f7faff] p-0.5 lg:flex">
            <button
              type="button"
              onClick={() => onToolModeChange('preview')}
              title={STAGE_COPY.tools.watermarkTitle}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold transition-colors ${
                toolMode === 'preview'
                  ? 'bg-[#55abff] text-slate-950'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900'
              }`}
            >
              <Move className="h-3.5 w-3.5" aria-hidden="true" />
              {COMMON_COPY.nav.watermark}
            </button>
            <button
              type="button"
              onClick={() => onToolModeChange('redact')}
              title={STAGE_COPY.tools.hideTitle}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold transition-colors ${
                toolMode === 'redact'
                  ? 'bg-[#55abff] text-slate-950'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900'
              }`}
            >
              <SquarePen className="h-3.5 w-3.5" aria-hidden="true" />
              {COMMON_COPY.nav.hide}
            </button>
            <button
              type="button"
              onClick={() => onToolModeChange('crop')}
              title={STAGE_COPY.tools.cropTitle}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold transition-colors ${
                toolMode === 'crop'
                  ? 'bg-[#55abff] text-slate-950'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900'
              }`}
            >
              <Crop className="h-3.5 w-3.5" aria-hidden="true" />
              {COMMON_COPY.nav.crop}
            </button>
          </div>

          {toolMode === 'preview' && canDragWatermarkHere && (
            <button
              type="button"
              aria-pressed={watermarkTouchDrag}
              onClick={() => setWatermarkTouchDrag((cur) => !cur)}
              title={STAGE_COPY.tools.moveMarkTitle}
              className={`inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-xl border px-2 py-1 text-xs font-bold transition-colors lg:min-h-0 ${
                watermarkTouchDrag
                  ? 'border-slate-900 bg-[#ffde59] text-slate-950'
                  : 'border-[#cfe2fb] bg-[#f7faff] text-slate-700 hover:bg-white hover:text-slate-950'
              }`}
            >
              <Move className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{STAGE_COPY.tools.moveMark}</span>
            </button>
          )}

          {toolMode === 'redact' && (
            <div
              role="group"
              aria-label={STAGE_COPY.tools.pointer}
              className="flex items-center gap-0.5 rounded-xl border border-[#cfe2fb] bg-[#f7faff] p-0.5"
            >
              <button
                type="button"
                aria-label={STAGE_COPY.tools.scrollLabel}
                aria-pressed={effectiveRedactTool === 'pan'}
                onClick={() => {
                  onEyedropperActiveChange(false);
                  setRedactPointerTool('pan');
                }}
                title={STAGE_COPY.tools.scrollTitle}
                className={`inline-flex min-h-[28px] min-w-[28px] cursor-pointer items-center justify-center gap-1 rounded-lg px-1.5 py-0.5 text-xs font-bold transition-colors sm:min-h-[30px] sm:min-w-[30px] sm:px-2 sm:py-1 lg:min-h-0 lg:min-w-0 ${
                  effectiveRedactTool === 'pan'
                    ? 'border border-slate-900 bg-[#ffde59] text-slate-950'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                <Hand className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{STAGE_COPY.tools.scroll}</span>
              </button>
              <button
                type="button"
                aria-label={STAGE_COPY.tools.drawLabel}
                aria-pressed={effectiveRedactTool === 'draw'}
                onClick={() => {
                  onEyedropperActiveChange(false);
                  setRedactPointerTool('draw');
                }}
                title={STAGE_COPY.tools.drawTitle}
                className={`inline-flex min-h-[28px] min-w-[28px] cursor-pointer items-center justify-center gap-1 rounded-lg px-1.5 py-0.5 text-xs font-bold transition-colors sm:min-h-[30px] sm:min-w-[30px] sm:px-2 sm:py-1 lg:min-h-0 lg:min-w-0 ${
                  effectiveRedactTool === 'draw'
                    ? 'border border-slate-900 bg-[#ffde59] text-slate-950'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                <SquarePen className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{STAGE_COPY.tools.draw}</span>
              </button>
              <button
                type="button"
                aria-label={STAGE_COPY.tools.selectLabel}
                aria-pressed={effectiveRedactTool === 'select'}
                onClick={() => {
                  onEyedropperActiveChange(false);
                  setRedactPointerTool('select');
                }}
                title={STAGE_COPY.tools.selectTitle}
                className={`inline-flex min-h-[28px] min-w-[28px] cursor-pointer items-center justify-center gap-1 rounded-lg px-1.5 py-0.5 text-xs font-bold transition-colors sm:min-h-[30px] sm:min-w-[30px] sm:px-2 sm:py-1 lg:min-h-0 lg:min-w-0 ${
                  effectiveRedactTool === 'select'
                    ? 'border border-slate-900 bg-[#ffde59] text-slate-950'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                <MousePointer className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{STAGE_COPY.tools.select}</span>
              </button>
            </div>
          )}

          {toolMode === 'crop' && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  onApplyCrop(cropRect);
                  onExitCrop();
                }}
                className="pop-pill-btn inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg bg-[#55abff] px-2.5 py-1 text-xs font-bold text-slate-950 lg:min-h-0"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {COMMON_COPY.actions.applyCrop}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onResetCrop) onResetCrop();
                  else onApplyCrop(null);
                }}
                className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border border-[#cfe2fb] bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-[#eef5ff] lg:min-h-0"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                {STAGE_COPY.crop.reset}
              </button>
              <button
                type="button"
                onClick={() => onCancelCrop()}
                className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border border-[#cfe2fb] bg-white px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-[#eef5ff] hover:text-slate-800 lg:min-h-0"
              >
                <X className="h-3 w-3" aria-hidden="true" />
                {COMMON_COPY.actions.cancel}
              </button>
            </div>
          )}

          <div className="flex items-center gap-1">
            <div className="flex items-center rounded-lg border border-[#cfe2fb] bg-[#f7faff] p-0.5">
              <button
                type="button"
                onClick={() => onRotatePage(-90)}
                aria-label={STAGE_COPY.view.rotateLeft}
                title={STAGE_COPY.view.rotateLeftTitle}
                className="inline-flex min-h-[28px] min-w-[28px] cursor-pointer items-center justify-center rounded p-0.5 text-slate-700 transition-colors hover:bg-white sm:min-h-[30px] sm:min-w-[30px] sm:p-1 lg:min-h-[24px] lg:min-w-[24px]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onRotatePage(90)}
                aria-label={STAGE_COPY.view.rotateRight}
                title={STAGE_COPY.view.rotateRightTitle}
                className="inline-flex min-h-[28px] min-w-[28px] cursor-pointer items-center justify-center rounded p-0.5 text-slate-700 transition-colors hover:bg-white sm:min-h-[30px] sm:min-w-[30px] sm:p-1 lg:min-h-[24px] lg:min-w-[24px]"
              >
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center rounded-lg border border-[#cfe2fb] bg-[#f7faff] p-0.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                aria-label={STAGE_COPY.view.zoomOut}
                title={STAGE_COPY.view.zoomOutTitle}
                className="inline-flex min-h-[28px] min-w-[28px] cursor-pointer items-center justify-center rounded p-0.5 text-slate-700 transition-colors hover:bg-white sm:min-h-[30px] sm:p-1 lg:min-h-[24px] lg:min-w-[24px]"
              >
                <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                title={STAGE_COPY.view.zoomResetTitle}
                className="tabular-nums inline-flex min-h-[28px] min-w-[38px] cursor-pointer items-center justify-center px-1 text-[11px] font-semibold text-slate-800 hover:text-[#155ec2] sm:min-h-[30px] sm:px-1.5 sm:text-xs lg:min-h-[24px]"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))))}
                aria-label={STAGE_COPY.view.zoomIn}
                title={STAGE_COPY.view.zoomInTitle}
                className="inline-flex min-h-[28px] min-w-[28px] cursor-pointer items-center justify-center rounded p-0.5 text-slate-700 transition-colors hover:bg-white sm:min-h-[30px] sm:p-1 lg:min-h-[24px] lg:min-w-[24px]"
              >
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {decodeError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 break-words rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <span>{decodeError}</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDecodeAttempt((n) => n + 1)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-900 hover:bg-red-100"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              {STAGE_COPY.page.retry}
            </button>
            {onRemovePage && (
              <button
                type="button"
                onClick={onRemovePage}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-900 hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                {STAGE_COPY.page.remove}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div
          ref={stageScrollRef}
          className={
            isZoomedLayout
              ? 'sky-scrollbar relative flex max-h-[38vh] min-h-[200px] overflow-auto rounded-xl border border-[#dcebfa] bg-[#e4efff] bg-[radial-gradient(#bdd8fc_1px,transparent_1px)] [background-size:16px_16px] p-1.5 sm:max-h-[48vh] sm:min-h-[260px] sm:p-5 lg:h-[clamp(440px,calc(100vh-270px),760px)] lg:max-h-none lg:min-h-0 lg:p-6'
              : 'relative flex min-h-[200px] items-center justify-center overflow-x-clip overflow-y-visible rounded-xl border border-[#dcebfa] bg-[#e4efff] bg-[radial-gradient(#bdd8fc_1px,transparent_1px)] [background-size:16px_16px] p-1.5 sm:min-h-[260px] sm:p-5 lg:h-[clamp(440px,calc(100vh-270px),760px)] lg:max-h-none lg:min-h-0 lg:overflow-hidden lg:p-5'
          }
        >
          <div
            ref={overlayRef}
            data-rd-canvas-surface="true"
            role={toolMode === 'redact' || toolMode === 'crop' ? 'application' : undefined}
            tabIndex={toolMode === 'redact' || toolMode === 'crop' ? 0 : undefined}
            aria-label={
              toolMode === 'redact'
                ? STAGE_COPY.surface.coverBoxes
                : toolMode === 'crop'
                  ? STAGE_COPY.surface.crop
                  : toolMode === 'inspect'
                    ? STAGE_COPY.surface.exportPreview
                    : STAGE_COPY.surface.watermark
            }
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            onPointerEnter={() => onPointerCanvasHoverChange?.(true)}
            onPointerLeave={() => {
              onPointerCanvasHoverChange?.(false);
              if (!dragStateRef.current) setHoverCursor('default');
            }}
            style={{
              ...(isZoomedLayout
                ? {
                    width: `${Math.round(effectiveBaseSize.w * zoom)}px`,
                    height: `${Math.round(effectiveBaseSize.h * zoom)}px`,
                  }
                : {
                    transform: zoom < 1 ? `scale(${zoom})` : undefined,
                    transformOrigin: 'center center',
                  }),
              touchAction:
                eyedropperActive ||
                toolMode === 'crop' ||
                (toolMode === 'redact' && effectiveRedactTool !== 'pan') ||
                (toolMode === 'preview' && canDragWatermarkHere && watermarkTouchDrag)
                  ? 'none'
                  : 'pan-y',
              cursor: hoverCursor,
            }}
            className={`relative inline-block select-none ${
              page.sourceType === 'image' &&
              (page.sourceBlob.type === 'image/png' || /\.png$/i.test(page.sourceName))
                ? 'drop-shadow-[0_16px_32px_rgba(15,23,42,0.14)]'
                : 'shadow-[0_18px_44px_rgba(15,23,42,0.16)]'
            } ${isZoomedLayout ? 'm-auto shrink-0' : ''}`}
          >
            <canvas
              ref={displayCanvasRef}
              className={
                isZoomedLayout
                  ? 'block h-full w-full rounded-[2px]'
                  : 'block max-h-[36vh] max-w-full rounded-[2px] sm:max-h-[44vh] lg:max-h-[clamp(396px,calc(100vh-314px),716px)]'
              }
            />

            {decoding && (
              <div className="absolute inset-0 flex items-center justify-center rounded-[2px] bg-white/85 text-xs font-semibold text-[#155ec2] backdrop-blur-[1px]">
                {STAGE_COPY.page.loading}
              </div>
            )}

            {/* Clickable PII Suggestion Ghost Outlines */}
            {toolMode === 'redact' &&
              onApplyPiiSuggestion &&
              piiSuggestions.flatMap((s) => {
                const placement = piiPlacements[s.id];
                const vPosClass = placement?.verticalSide === 'bottom' ? '-bottom-4.5 sm:-bottom-5' : '-top-4.5 sm:-top-5';
                const hPosClass = placement?.horizontalAlign === 'right' ? 'right-0' : 'left-0';
                const visClass = placement?.compactHoverOnly
                  ? 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity'
                  : '';
                // A secret wrapped over two lines gets an outline on each; only the first is announced.
                return s.parts.map(({ box }, partIndex) => (
                  <button
                    key={`${s.id}-${partIndex}`}
                    type="button"
                    tabIndex={partIndex === 0 ? undefined : -1}
                    aria-hidden={partIndex === 0 ? undefined : true}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => onApplyPiiSuggestion(s)}
                    aria-label={COMMON_COPY.hideSuggestion(s.label.toLowerCase(), s.maskedPreview)}
                    title={STAGE_COPY.page.clickToHide(s.label.toLowerCase(), s.maskedPreview)}
                    style={{
                      left: `${box.x * 100}%`,
                      top: `${box.y * 100}%`,
                      width: `${box.width * 100}%`,
                      height: `${box.height * 100}%`,
                    }}
                    className="group absolute z-10 pointer-events-none cursor-pointer rounded-[3px] border-2 border-dashed border-[#155ec2] bg-[#55abff]/15 transition-colors hover:bg-[#55abff]/35 focus-visible:outline-2 focus-visible:outline-[#155ec2] sm:pointer-events-auto"
                  >
                    {partIndex === 0 && (
                      <span
                        className={`rd-pii-chip pointer-events-none absolute hidden whitespace-nowrap rounded bg-slate-900 px-1.5 py-0.5 text-[10px] leading-none font-bold text-white shadow sm:inline-block ${vPosClass} ${hPosClass} ${visClass}`}
                      >
                        {s.label}
                      </span>
                    )}
                  </button>
                ));
              })}

            {/* 8-Handle Resizable Cover Boxes */}
            {toolMode === 'redact' &&
              page.redactions.map((box) => {
                const isSelected = selectedIdSet.has(box.id);
                return (
                  <div
                    key={box.id}
                    style={{
                      left: `${box.x * 100}%`,
                      top: `${box.y * 100}%`,
                      width: `${box.width * 100}%`,
                      height: `${box.height * 100}%`,
                    }}
                    className={`pointer-events-none absolute ${
                      isSelected
                        ? 'border-2 border-[#3898ff] ring-2 ring-[#3898ff]/35'
                        : 'border border-amber-400/90'
                    }`}
                  >
                    {isSelected &&
                      selectedBoxes.length === 1 &&
                      HANDLE_POINTS.map((hp) => (
                        <span
                          key={hp.handle}
                          style={{
                            left: `${hp.xFrac * 100}%`,
                            top: `${hp.yFrac * 100}%`,
                          }}
                          className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-[2px] border-2 border-[#155ec2] bg-white shadow-xs"
                        />
                      ))}
                  </div>
                );
              })}

            {toolMode === 'redact' && selectedBoxes.length > 1 && selectedBounds && (
              <div
                style={{
                  left: `${selectedBounds.x * 100}%`,
                  top: `${selectedBounds.y * 100}%`,
                  width: `${selectedBounds.width * 100}%`,
                  height: `${selectedBounds.height * 100}%`,
                }}
                className="pointer-events-none absolute border-2 border-dashed border-[#155ec2] bg-[#55abff]/10"
              />
            )}

            {/* Selected Box(es) Floating Quick Bar (unzoomed sm+ only; docked outside zoom surface on < sm or zoom > 1) */}
            {!dockQuickBar && miniBarBoundsStyle && (
              <SelectionQuickBar
                variant="floating"
                selectedBoxes={selectedBoxes}
                selectedIds={selectedRedactionIds}
                activeBlurBlockSize={activeBlurBlockSize}
                activeBlurVariant={activeBlurVariant}
                activeMaskChar={activeMaskChar}
                onUpdateRedactions={onUpdateRedactions}
                onDeleteRedactions={onDeleteRedactions}
                onHint={showCanvasHint}
                floatingStyle={miniBarBoundsStyle.vars}
                floatingClassName={`max-sm:inset-x-1 max-sm:mx-auto max-sm:w-fit sm:rounded-full sm:[left:var(--mb-left)] sm:[right:var(--mb-right)] ${miniBarBoundsStyle.verticalClass}`}
              />
            )}

            {draftBox && (
              <div
                style={{
                  left: `${draftBox.x * 100}%`,
                  top: `${draftBox.y * 100}%`,
                  width: `${draftBox.width * 100}%`,
                  height: `${draftBox.height * 100}%`,
                }}
                className="pointer-events-none absolute border-2 border-dashed border-[#3898ff] bg-[#3898ff]/20"
              />
            )}

            {marqueeRect && (
              <div
                style={{
                  left: `${marqueeRect.x * 100}%`,
                  top: `${marqueeRect.y * 100}%`,
                  width: `${marqueeRect.width * 100}%`,
                  height: `${marqueeRect.height * 100}%`,
                }}
                className="pointer-events-none absolute border-2 border-[#155ec2] bg-[#55abff]/20"
              />
            )}

            {/* Snipping-Tool 8-Handle Crop Box */}
            {toolMode === 'crop' && (
              <>
                <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[2px]">
                  <div
                    style={{
                      left: `${cropRect.x * 100}%`,
                      top: `${cropRect.y * 100}%`,
                      width: `${cropRect.width * 100}%`,
                      height: `${cropRect.height * 100}%`,
                    }}
                    className="absolute shadow-[0_0_0_9999px_rgba(15,23,42,0.48)]"
                  />
                </div>
                <div
                  style={{
                    left: `${cropRect.x * 100}%`,
                    top: `${cropRect.y * 100}%`,
                    width: `${cropRect.width * 100}%`,
                    height: `${cropRect.height * 100}%`,
                  }}
                  className="pointer-events-none absolute border-2 border-white bg-[#3898ff]/10"
                >
                  {HANDLE_POINTS.map((hp) => (
                    <span
                      key={hp.handle}
                      style={{
                        left: `${hp.xFrac * 100}%`,
                        top: `${hp.yFrac * 100}%`,
                      }}
                      className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-[2px] border-2 border-[#155ec2] bg-white shadow-sm"
                    />
                  ))}
                  <span
                    title={COMMON_COPY.cropSizeHint}
                    className="tabular-nums absolute right-2 bottom-2 rounded-lg bg-slate-900/90 px-2 py-0.5 text-[10px] font-bold text-white"
                  >
                    {STAGE_COPY.crop.size(
                      previewCropDims.width,
                      previewCropDims.height,
                      estimatedCropBytes === null ? null : Math.max(1, Math.round(estimatedCropBytes / 1024))
                    )}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {dockQuickBar && toolMode === 'redact' && selectedBoxes.length > 0 && !decodeError && (
        <SelectionQuickBar
          variant="docked"
          selectedBoxes={selectedBoxes}
          selectedIds={selectedRedactionIds}
          activeBlurBlockSize={activeBlurBlockSize}
          activeBlurVariant={activeBlurVariant}
          activeMaskChar={activeMaskChar}
          onUpdateRedactions={onUpdateRedactions}
          onDeleteRedactions={onDeleteRedactions}
          onHint={showCanvasHint}
        />
      )}

      {(eyedropperActive || canvasHint || watermarkSuppressionReason || toolMode === 'inspect') && !decodeError && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dcebfa] bg-[#f5f9ff] px-3 py-1.5 text-[11px] font-semibold text-slate-700"
        >
          <span>
            {eyedropperActive
              ? STAGE_COPY.hint.eyedropper
              : canvasHint ??
                watermarkSuppressionReason?.text ??
                STAGE_COPY.hint.lockedSwitch}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {eyedropperActive && (
              <button
                type="button"
                onClick={() => onEyedropperActiveChange(false)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#cfe2fb] bg-white px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:bg-[#e4efff]"
              >
                {COMMON_COPY.actions.cancel}
              </button>
            )}
            {!canvasHint && watermarkSuppressionReason?.action === 'unmute' && onUnmutePageWatermark && (
              <button
                type="button"
                onClick={onUnmutePageWatermark}
                className="inline-flex min-h-[28px] cursor-pointer items-center gap-1 rounded-lg border border-[#55abff] bg-white px-2.5 py-1 text-[11px] font-bold text-[#155ec2] hover:bg-[#e4efff] lg:min-h-0 lg:px-2 lg:py-0.5"
              >
                <Eye className="h-3 w-3" aria-hidden="true" />
                {STAGE_COPY.hint.showOnPage}
              </button>
            )}
            {!canvasHint && watermarkSuppressionReason?.action === 'showLayer' && onShowActiveLayer && (
              <button
                type="button"
                onClick={onShowActiveLayer}
                className="inline-flex min-h-[28px] cursor-pointer items-center gap-1 rounded-lg border border-[#55abff] bg-white px-2.5 py-1 text-[11px] font-bold text-[#155ec2] hover:bg-[#e4efff] lg:min-h-0 lg:px-2 lg:py-0.5"
              >
                <Eye className="h-3 w-3" aria-hidden="true" />
                {COMMON_COPY.actions.showLayer}
              </button>
            )}
            {toolMode === 'inspect' && !canvasHint && (
              <button
                type="button"
                onClick={() => onToolModeChange('preview')}
                className="hidden cursor-pointer items-center gap-1 rounded-lg border border-[#cfe2fb] bg-white px-2 py-0.5 text-[11px] font-bold text-[#155ec2] hover:bg-[#e4efff] lg:inline-flex"
              >
                <Move className="h-3 w-3" aria-hidden="true" />
                {COMMON_COPY.nav.watermark}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
