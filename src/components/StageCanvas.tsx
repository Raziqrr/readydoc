import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Crop,
  Eye,
  Move,
  RotateCcw,
  RotateCw,
  SquarePen,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CanvasLike,
  DocumentPage,
  NormalizedRect,
  RedactionBox,
  RedactionMode,
  WatermarkLayer,
} from '../lib/types';
import type { ProjectedPiiSuggestion } from '../lib/pii/projection';
import { browserCanvasFactory, purgeCanvas } from '../lib/canvasLifecycle';
import { doesLayerApplyToPage, renderPageToCanvas } from '../lib/compositor';
import { clamp01, getOrientedDimensions, normalizeRect } from '../lib/geometry';
import { decodePageSourceToCanvas } from '../lib/ingest';

export type StageToolMode = 'preview' | 'redact' | 'crop' | 'inspect';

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
  selectedRedactionId: string | null;
  onSelectRedaction: (id: string | null) => void;
  onAddRedaction: (box: RedactionBox) => void;
  onUpdateRedaction: (id: string, patch: Partial<RedactionBox>) => void;
  onDeleteRedaction: (id: string) => void;
  onMoveWatermarkLayer: (layerId: string, posX: number, posY: number) => void;
  cropDraft: NormalizedRect | null;
  onCropDraftChange: (rect: NormalizedRect) => void;
  onApplyCrop: (crop: NormalizedRect | null) => void;
  onExitCrop: () => void;
  onCancelCrop: () => void;
  onRotatePage: (delta: 90 | -90) => void;
  onRemovePage?: () => void;
  onUnmutePageWatermark?: () => void;
  onShowActiveLayer?: () => void;
  piiSuggestions?: ProjectedPiiSuggestion[];
  onApplyPiiSuggestion?: (suggestion: ProjectedPiiSuggestion) => void;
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

const QUICK_COVER_COLORS = [
  { label: 'Black', color: '#000000' },
  { label: 'White', color: '#ffffff' },
  { label: 'Slate', color: '#475569' },
  { label: 'Navy', color: '#1e3a8a' },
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

function getDefaultWatermarkPos(layer: WatermarkLayer): { x: number; y: number } {
  if (layer.posX !== undefined && layer.posY !== undefined) {
    return { x: layer.posX, y: layer.posY };
  }
  if (layer.style === 'diagonal' || layer.style === 'tiled' || layer.palangSpan === 'full') {
    return { x: 0.5, y: 0.5 };
  }
  const anchor = layer.cornerAnchor ?? (layer.style === 'stamp' ? 'br' : 'tl');
  if (anchor === 'tr') return { x: 0.68, y: 0.3 };
  if (anchor === 'bl') return { x: 0.32, y: 0.7 };
  if (anchor === 'br') return { x: 0.68, y: 0.7 };
  if (anchor === 'center') return { x: 0.5, y: 0.5 };
  return { x: 0.32, y: 0.3 };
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
  selectedRedactionId,
  onSelectRedaction,
  onAddRedaction,
  onUpdateRedaction,
  onDeleteRedaction,
  onMoveWatermarkLayer,
  cropDraft,
  onCropDraftChange,
  onApplyCrop,
  onExitCrop,
  onCancelCrop,
  onRotatePage,
  onRemovePage,
  onUnmutePageWatermark,
  onShowActiveLayer,
  piiSuggestions = [],
  onApplyPiiSuggestion,
}: StageCanvasProps) {
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceCacheRef = useRef<{ pageId: string; canvas: CanvasLike } | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  const [zoom, setZoom] = useState<number>(1);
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
    toolMode === 'preview' && Boolean(activeLayer) && activeLayer?.style !== 'tiled' && activeLayerVisibleHere;

  const watermarkSuppressionReason: { text: string; action?: 'unmute' | 'showLayer' } | null =
    toolMode === 'preview' && activeLayer
      ? !page.applyWatermark
        ? { text: `Watermarks muted on page ${pageIndex + 1}.`, action: 'unmute' }
        : !activeLayer.enabled
          ? { text: 'Selected watermark layer is hidden.', action: 'showLayer' }
          : !activeLayerVisibleHere
            ? {
                text: `Active layer targets "${activeLayer.pageRange || 'custom'}", not page ${pageIndex + 1}.`,
              }
            : activeLayer.style === 'tiled'
              ? { text: 'Tiled grid repeats automatically across the sheet.' }
              : null
      : null;

  const [draftBox, setDraftBox] = useState<NormalizedRect | null>(null);
  const dragStateRef = useRef<{
    kind: 'draw' | 'handle' | 'crop-handle' | 'crop-draw' | 'wm-move';
    handle?: DragHandle;
    startX: number;
    startY: number;
    boxId?: string;
    initialRect: NormalizedRect;
    layerId?: string;
    initialPos?: { x: number; y: number };
  } | null>(null);

  const cropRect: NormalizedRect =
    cropDraft ?? page.prep.crop ?? { x: 0.08, y: 0.08, width: 0.84, height: 0.84 };

  useEffect(() => {
    setHoverCursor(
      toolMode === 'inspect'
        ? 'default'
        : toolMode === 'preview'
          ? canDragWatermarkHere
            ? 'grab'
            : 'default'
          : 'crosshair'
    );
  }, [toolMode, canDragWatermarkHere]);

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
        const src = await decodePageSourceToCanvas(page, PREVIEW_MAX_EDGE, browserCanvasFactory);
        if (cancelled) {
          purgeCanvas(src);
          return;
        }
        sourceCacheRef.current = { pageId: page.id, canvas: src };
      } catch (err) {
        if (!cancelled) {
          setDecodeError(err instanceof Error ? err.message : 'Unable to decode page.');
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
        target.width = rendered.width;
        target.height = rendered.height;
        const ctx = target.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, target.width, target.height);
          ctx.drawImage(rendered as unknown as CanvasImageSource, 0, 0);
        }
      } finally {
        purgeCanvas(rendered);
      }
    });

    return () => cancelAnimationFrame(rafId);
  }, [page, pageIndex, totalPages, layers, toolMode, decoding]);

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
      showCanvasHint('Export preview locked — click Watermark above to move or adjust it.');
      return;
    }

    if (toolMode === 'preview') {
      if (!canDragWatermarkHere || !activeLayer) {
        if (watermarkSuppressionReason) showCanvasHint(watermarkSuppressionReason.text);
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
        };
        setHoverCursor(getCursorForHandle(hit, 'crop', true));
      } else {
        const init = { x: nx, y: ny, width: 0.02, height: 0.02 };
        dragStateRef.current = {
          kind: 'crop-draw',
          startX: nx,
          startY: ny,
          initialRect: init,
        };
        onCropDraftChange(init);
        setHoverCursor('crosshair');
      }
      return;
    }

    const selectedBox = selectedRedactionId
      ? page.redactions.find((b) => b.id === selectedRedactionId)
      : null;
    if (selectedBox) {
      const selHit = hitTestBoxHandle(selectedBox, nx, ny, w, h);
      if (selHit) {
        dragStateRef.current = {
          kind: 'handle',
          handle: selHit,
          startX: nx,
          startY: ny,
          boxId: selectedBox.id,
          initialRect: {
            x: selectedBox.x,
            y: selectedBox.y,
            width: selectedBox.width,
            height: selectedBox.height,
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
      const handle = hitTestBoxHandle(hitBox, nx, ny, w, h) ?? 'move';
      onSelectRedaction(hitBox.id);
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

    onSelectRedaction(null);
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
      if (toolMode === 'preview') {
        setHoverCursor(activeLayer && activeLayer.style !== 'tiled' ? 'grab' : 'default');
        return;
      }
      if (toolMode === 'crop') {
        const hit = hitTestBoxHandle(cropRect, nx, ny, w, h);
        setHoverCursor(getCursorForHandle(hit, 'crop', false));
      } else if (toolMode === 'redact') {
        const selectedBox = selectedRedactionId
          ? page.redactions.find((b) => b.id === selectedRedactionId)
          : null;
        if (selectedBox) {
          const hit = hitTestBoxHandle(selectedBox, nx, ny, w, h);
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
          setHoverCursor('crosshair');
        }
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
    } else if (drag.kind === 'crop-draw') {
      onCropDraftChange(
        normalizeRect({
          x: drag.startX,
          y: drag.startY,
          width: dx,
          height: dy,
        })
      );
    } else if (drag.kind === 'crop-handle' && drag.handle) {
      onCropDraftChange(resizeRectWithHandle(drag.initialRect, drag.handle, dx, dy));
    } else if (drag.kind === 'handle' && drag.handle && drag.boxId) {
      onUpdateRedaction(
        drag.boxId,
        resizeRectWithHandle(drag.initialRect, drag.handle, dx, dy)
      );
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragStateRef.current;
    if (!drag) return;
    dragStateRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setHoverCursor(
      toolMode === 'preview'
        ? activeLayer && activeLayer.style !== 'tiled'
          ? 'grab'
          : 'default'
        : 'crosshair'
    );

    if (drag.kind === 'draw' && draftBox) {
      if (draftBox.width >= MIN_BOX_SIZE && draftBox.height >= MIN_BOX_SIZE) {
        const id = `red-${Math.random().toString(36).slice(2, 9)}`;
        onAddRedaction({
          id,
          ...draftBox,
          mode: activeRedactionMode,
          color: activeRedactionMode === 'pixelate' ? undefined : activeRedactionColor,
        });
        onSelectRedaction(id);
      } else if (draftBox.width > 0.002 || draftBox.height > 0.002) {
        showCanvasHint('Drag slightly wider to place a cover box (use Zoom + for small text).');
      }
      setDraftBox(null);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (toolMode === 'crop') {
      if (e.key === 'Enter') {
        e.preventDefault();
        onApplyCrop(cropRect);
        onExitCrop();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onCancelCrop();
      }
      return;
    }
    if (!selectedRedactionId || toolMode !== 'redact') return;
    const box = page.redactions.find((b) => b.id === selectedRedactionId);
    if (!box) return;

    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      onDeleteRedaction(box.id);
      return;
    }
    const step = e.shiftKey ? 0.03 : 0.01;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      onUpdateRedaction(box.id, { x: clamp01(box.x - step) });
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      onUpdateRedaction(box.id, { x: clamp01(Math.min(1 - box.width, box.x + step)) });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      onUpdateRedaction(box.id, { y: clamp01(box.y - step) });
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      onUpdateRedaction(box.id, { y: clamp01(Math.min(1 - box.height, box.y + step)) });
    }
  }

  const safeTitle = page.sourceName.trim() || 'Untitled page';
  const orientedDims = getOrientedDimensions(page.width, page.height, page.prep);
  const previewCropDims =
    toolMode === 'crop'
      ? getOrientedDimensions(page.width, page.height, { ...page.prep, crop: cropRect })
      : orientedDims;
  const selectedBox =
    toolMode === 'redact' && selectedRedactionId
      ? page.redactions.find((b) => b.id === selectedRedactionId) ?? null
      : null;

  return (
    <div className="pop-card flex min-w-0 flex-col gap-2.5 rounded-2xl p-3 lg:min-h-[calc(100vh-140px)]">
      {/* Canvas Integrated Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e2edfc] pb-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 text-xs">
          <span
            dir="auto"
            title={safeTitle}
            className="min-w-0 truncate font-semibold text-slate-900"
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
              title="Reset crop to full page"
              className="shrink-0 cursor-pointer rounded-lg border border-[#cfe2fb] bg-white px-2 py-0.5 text-[10px] font-bold text-[#155ec2] hover:bg-[#eef5ff]"
            >
              Cropped · Reset
            </button>
          )}
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {/* Direct Canvas Interaction Mode Buttons inside Canvas */}
          <div className="flex items-center gap-0.5 rounded-xl border border-[#cfe2fb] bg-[#f7faff] p-0.5">
            <button
              type="button"
              onClick={() => onToolModeChange('preview')}
              title="Watermark mode — drag to reposition"
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold transition-colors ${
                toolMode === 'preview'
                  ? 'bg-[#55abff] text-slate-950'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900'
              }`}
            >
              <Move className="h-3.5 w-3.5" aria-hidden="true" />
              Watermark
            </button>
            <button
              type="button"
              onClick={() => onToolModeChange('redact')}
              title="Hide details — draw black-out or blur cover boxes"
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold transition-colors ${
                toolMode === 'redact'
                  ? 'bg-[#55abff] text-slate-950'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900'
              }`}
            >
              <SquarePen className="h-3.5 w-3.5" aria-hidden="true" />
              Hide
            </button>
            <button
              type="button"
              onClick={() => onToolModeChange('crop')}
              title="Crop page area"
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold transition-colors ${
                toolMode === 'crop'
                  ? 'bg-[#55abff] text-slate-950'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900'
              }`}
            >
              <Crop className="h-3.5 w-3.5" aria-hidden="true" />
              Crop
            </button>
          </div>

          {toolMode === 'crop' && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  onApplyCrop(cropRect);
                  onExitCrop();
                }}
                className="pop-pill-btn inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#55abff] px-2.5 py-1 text-xs font-bold text-slate-950"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Apply crop
              </button>
              <button
                type="button"
                onClick={() => {
                  onApplyCrop(null);
                  onExitCrop();
                }}
                className="cursor-pointer rounded-lg border border-[#cfe2fb] bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-[#eef5ff]"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => onCancelCrop()}
                className="cursor-pointer rounded-lg border border-[#cfe2fb] bg-white px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-[#eef5ff] hover:text-slate-800"
              >
                Cancel
              </button>
            </div>
          )}

          <div className="flex items-center rounded-lg border border-[#cfe2fb] bg-[#f7faff] p-0.5">
            <button
              type="button"
              onClick={() => onRotatePage(-90)}
              aria-label="Rotate left 90 degrees"
              title="Rotate left 90°"
              className="cursor-pointer rounded p-1 text-slate-700 transition-colors hover:bg-white"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onRotatePage(90)}
              aria-label="Rotate right 90 degrees"
              title="Rotate right 90°"
              className="cursor-pointer rounded p-1 text-slate-700 transition-colors hover:bg-white"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center rounded-lg border border-[#cfe2fb] bg-[#f7faff] p-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
              aria-label="Zoom out preview"
              className="cursor-pointer rounded p-1 text-slate-700 transition-colors hover:bg-white"
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="tabular-nums px-1.5 text-xs font-semibold text-slate-800">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))))}
              aria-label="Zoom in preview"
              className="cursor-pointer rounded p-1 text-slate-700 transition-colors hover:bg-white"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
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
              Retry
            </button>
            {onRemovePage && (
              <button
                type="button"
                onClick={onRemovePage}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-900 hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Remove page
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="sky-scrollbar relative flex flex-1 max-h-[72vh] min-h-[300px] items-center justify-center overflow-auto rounded-xl border border-[#dcebfa] bg-[#e4efff] bg-[radial-gradient(#bdd8fc_1px,transparent_1px)] [background-size:16px_16px] p-4 sm:min-h-[340px] sm:p-6 lg:min-h-[calc(100vh-225px)]">
          <div
            ref={overlayRef}
            role={toolMode === 'redact' || toolMode === 'crop' ? 'application' : undefined}
            tabIndex={toolMode === 'redact' || toolMode === 'crop' ? 0 : undefined}
            aria-label={
              toolMode === 'redact'
                ? 'Interactive cover box surface'
                : toolMode === 'crop'
                  ? 'Interactive crop surface'
                  : toolMode === 'inspect'
                    ? 'Document export preview'
                    : 'Document canvas — drag to move watermark'
            }
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              if (!dragStateRef.current) setHoverCursor('default');
            }}
            onKeyDown={handleKeyDown}
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: 'center center',
              touchAction:
                toolMode === 'redact' || toolMode === 'crop' || canDragWatermarkHere
                  ? 'none'
                  : 'auto',
              cursor: hoverCursor,
            }}
            className="relative inline-block select-none shadow-[0_18px_44px_rgba(15,23,42,0.16)]"
          >
            <canvas
              ref={displayCanvasRef}
              className="block max-h-[63vh] max-w-full rounded-[2px] bg-white lg:max-h-[66vh]"
            />

            {decoding && (
              <div className="absolute inset-0 flex items-center justify-center rounded-[2px] bg-white/85 text-xs font-semibold text-[#155ec2] backdrop-blur-[1px]">
                Loading page…
              </div>
            )}

            {/* Clickable PII Suggestion Ghost Outlines */}
            {toolMode === 'redact' &&
              onApplyPiiSuggestion &&
              piiSuggestions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => onApplyPiiSuggestion(s)}
                  aria-label={`Hide ${s.label.toLowerCase()} ${s.maskedPreview}`}
                  title={`Click to hide ${s.label.toLowerCase()} (${s.maskedPreview})`}
                  style={{
                    left: `${s.stageRect.x * 100}%`,
                    top: `${s.stageRect.y * 100}%`,
                    width: `${s.stageRect.width * 100}%`,
                    height: `${s.stageRect.height * 100}%`,
                  }}
                  className="group absolute z-10 cursor-pointer rounded-[3px] border-2 border-dashed border-[#155ec2] bg-[#55abff]/15 transition-colors hover:bg-[#55abff]/35 focus-visible:outline-2 focus-visible:outline-[#155ec2]"
                >
                  <span className="rd-pii-chip pointer-events-none absolute -top-5 left-0 whitespace-nowrap rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
                    Hide {s.label}
                  </span>
                </button>
              ))}

            {/* 8-Handle Resizable Cover Boxes */}
            {toolMode === 'redact' &&
              page.redactions.map((box) => {
                const isSelected = box.id === selectedRedactionId;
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

            {/* Selected Box Custom Color / Pixelate Mini Bar */}
            {selectedBox && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                style={{
                  left: `${Math.min(72, Math.max(0, selectedBox.x * 100))}%`,
                  top:
                    selectedBox.y > 0.14
                      ? `${selectedBox.y * 100}%`
                      : `${(selectedBox.y + selectedBox.height) * 100}%`,
                }}
                className={`absolute z-20 flex items-center gap-1 rounded-full border border-slate-900 bg-slate-900 px-2 py-1 text-[10px] font-semibold text-white shadow-lg ${
                  selectedBox.y > 0.14 ? '-translate-y-[calc(100%+6px)]' : 'translate-y-1.5'
                }`}
              >
                {QUICK_COVER_COLORS.map((c) => {
                  const selected =
                    selectedBox.mode !== 'pixelate' &&
                    (
                      selectedBox.color ??
                      (selectedBox.mode === 'solid-white' ? '#ffffff' : '#000000')
                    ).toLowerCase() === c.color;
                  return (
                    <button
                      key={c.color}
                      type="button"
                      aria-label={`Box color ${c.label}`}
                      onClick={() =>
                        onUpdateRedaction(selectedBox.id, {
                          mode: c.color === '#ffffff' ? 'solid-white' : 'solid-black',
                          color: c.color,
                        })
                      }
                      style={{ backgroundColor: c.color }}
                      className={`h-3.5 w-3.5 cursor-pointer rounded-full border ${
                        selected ? 'border-[#55abff] ring-1 ring-[#55abff]' : 'border-white/40'
                      }`}
                    />
                  );
                })}
                <button
                  type="button"
                  onClick={() => onUpdateRedaction(selectedBox.id, { mode: 'pixelate' })}
                  className={`ml-0.5 cursor-pointer rounded-full px-1.5 py-0.5 transition-colors ${
                    selectedBox.mode === 'pixelate'
                      ? 'bg-[#55abff] text-slate-950'
                      : 'text-slate-200 hover:bg-white/15'
                  }`}
                >
                  Blur
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteRedaction(selectedBox.id)}
                  aria-label="Delete selected box"
                  className="ml-0.5 cursor-pointer rounded-full p-0.5 text-red-300 hover:bg-red-500/30 hover:text-white"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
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

            {/* Snipping-Tool 8-Handle Crop Box */}
            {toolMode === 'crop' && (
              <div
                style={{
                  left: `${cropRect.x * 100}%`,
                  top: `${cropRect.y * 100}%`,
                  width: `${cropRect.width * 100}%`,
                  height: `${cropRect.height * 100}%`,
                }}
                className="pointer-events-none absolute border-2 border-white bg-[#3898ff]/10 shadow-[0_0_0_9999px_rgba(15,23,42,0.48)]"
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
                <span className="tabular-nums absolute right-2 bottom-2 rounded-lg bg-slate-900/90 px-2 py-0.5 text-[10px] font-bold text-white">
                  {previewCropDims.width}×{previewCropDims.height} px
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {(canvasHint || watermarkSuppressionReason || toolMode === 'inspect') && !decodeError && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dcebfa] bg-[#f5f9ff] px-3 py-1.5 text-[11px] font-semibold text-slate-700"
        >
          <span>
            {canvasHint ??
              watermarkSuppressionReason?.text ??
              'Export preview locked — switch to Watermark to adjust.'}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {!canvasHint && watermarkSuppressionReason?.action === 'unmute' && onUnmutePageWatermark && (
              <button
                type="button"
                onClick={onUnmutePageWatermark}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#55abff] bg-white px-2 py-0.5 text-[11px] font-bold text-[#155ec2] hover:bg-[#e4efff]"
              >
                <Eye className="h-3 w-3" aria-hidden="true" />
                Show on page
              </button>
            )}
            {!canvasHint && watermarkSuppressionReason?.action === 'showLayer' && onShowActiveLayer && (
              <button
                type="button"
                onClick={onShowActiveLayer}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#55abff] bg-white px-2 py-0.5 text-[11px] font-bold text-[#155ec2] hover:bg-[#e4efff]"
              >
                <Eye className="h-3 w-3" aria-hidden="true" />
                Show layer
              </button>
            )}
            {toolMode === 'inspect' && !canvasHint && (
              <button
                type="button"
                onClick={() => onToolModeChange('preview')}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#cfe2fb] bg-white px-2 py-0.5 text-[11px] font-bold text-[#155ec2] hover:bg-[#e4efff]"
              >
                <Move className="h-3 w-3" aria-hidden="true" />
                Watermark
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
