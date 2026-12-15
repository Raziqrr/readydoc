import { useEffect, useRef, useState } from 'react';
import { Check, RotateCcw, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import type {
  CanvasLike,
  DocumentPage,
  NormalizedRect,
  RedactionBox,
  RedactionMode,
  WatermarkLayer,
} from '../lib/types';
import { browserCanvasFactory, purgeCanvas } from '../lib/canvasLifecycle';
import { renderPageToCanvas } from '../lib/compositor';
import { clamp01, normalizeRect } from '../lib/geometry';
import { decodePageSourceToCanvas } from '../lib/ingest';

export type StageToolMode = 'preview' | 'redact' | 'crop';

interface StageCanvasProps {
  page: DocumentPage;
  layers: WatermarkLayer[];
  toolMode: StageToolMode;
  activeRedactionMode: RedactionMode;
  selectedRedactionId: string | null;
  onSelectRedaction: (id: string | null) => void;
  onAddRedaction: (box: RedactionBox) => void;
  onUpdateRedaction: (id: string, patch: Partial<RedactionBox>) => void;
  onDeleteRedaction: (id: string) => void;
  onApplyCrop: (crop: NormalizedRect | null) => void;
  onExitCrop: () => void;
  onRenderTiming?: (ms: number) => void;
}

const PREVIEW_MAX_EDGE = 1100;

export function StageCanvas({
  page,
  layers,
  toolMode,
  activeRedactionMode,
  selectedRedactionId,
  onSelectRedaction,
  onAddRedaction,
  onUpdateRedaction,
  onDeleteRedaction,
  onApplyCrop,
  onExitCrop,
  onRenderTiming,
}: StageCanvasProps) {
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceCacheRef = useRef<{ pageId: string; canvas: CanvasLike } | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  const [zoom, setZoom] = useState<number>(1);
  const [decoding, setDecoding] = useState<boolean>(false);
  const [decodeError, setDecodeError] = useState<string | null>(null);

  // Draft box while dragging in redact mode
  const [draftBox, setDraftBox] = useState<NormalizedRect | null>(null);
  const dragStateRef = useRef<{
    kind: 'draw' | 'move' | 'crop';
    startX: number;
    startY: number;
    boxId?: string;
    initialRect?: NormalizedRect;
  } | null>(null);

  // Crop working rect (normalized 0..1 on oriented uncropped page)
  const [cropRect, setCropRect] = useState<NormalizedRect>(
    page.prep.crop ?? { x: 0.05, y: 0.05, width: 0.9, height: 0.9 }
  );

  useEffect(() => {
    setCropRect(page.prep.crop ?? { x: 0.05, y: 0.05, width: 0.9, height: 0.9 });
  }, [page.id, page.prep.crop]);

  // Decode source canvas lazily ONLY for the active page (1-active-canvas memory invariant).
  useEffect(() => {
    let cancelled = false;

    async function loadSource() {
      if (sourceCacheRef.current?.pageId === page.id) return;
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

    loadSource();

    return () => {
      cancelled = true;
    };
  }, [page.id, page.sourceBlob]);

  // Dispose cached source canvas on unmount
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

  // Composite preview frame coalesced with requestAnimationFrame (<= 50 ms target)
  useEffect(() => {
    let rafId = 0;
    rafId = requestAnimationFrame(() => {
      const srcEntry = sourceCacheRef.current;
      const target = displayCanvasRef.current;
      if (!srcEntry || srcEntry.pageId !== page.id || !target) return;

      const start = performance.now();
      // In crop mode, show uncropped oriented page so the user can adjust bounds.
      const effectivePage: DocumentPage =
        toolMode === 'crop' ? { ...page, prep: { ...page.prep, crop: null } } : page;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rendered = renderPageToCanvas(
        srcEntry.canvas,
        effectivePage,
        layers,
        Math.min(PREVIEW_MAX_EDGE, Math.round(720 * dpr)),
        browserCanvasFactory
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
      onRenderTiming?.(Math.max(1, Math.round(performance.now() - start)));
    });

    return () => cancelAnimationFrame(rafId);
  }, [page, layers, toolMode, decoding, onRenderTiming]);

  function getNormalizedPointer(clientX: number, clientY: number): { nx: number; ny: number } {
    const el = overlayRef.current;
    if (!el) return { nx: 0, ny: 0 };
    const rect = el.getBoundingClientRect();
    return {
      nx: clamp01((clientX - rect.left) / Math.max(1, rect.width)),
      ny: clamp01((clientY - rect.top) / Math.max(1, rect.height)),
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (toolMode === 'preview') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { nx, ny } = getNormalizedPointer(e.clientX, e.clientY);

    if (toolMode === 'crop') {
      dragStateRef.current = { kind: 'crop', startX: nx, startY: ny };
      setCropRect({ x: nx, y: ny, width: 0.02, height: 0.02 });
      return;
    }

    // Check if clicking an existing redaction box
    const hit = [...page.redactions].reverse().find(
      (b) => nx >= b.x && nx <= b.x + b.width && ny >= b.y && ny <= b.y + b.height
    );
    if (hit) {
      onSelectRedaction(hit.id);
      dragStateRef.current = {
        kind: 'move',
        startX: nx,
        startY: ny,
        boxId: hit.id,
        initialRect: { x: hit.x, y: hit.y, width: hit.width, height: hit.height },
      };
      return;
    }

    onSelectRedaction(null);
    dragStateRef.current = { kind: 'draw', startX: nx, startY: ny };
    setDraftBox({ x: nx, y: ny, width: 0.01, height: 0.01 });
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragStateRef.current;
    if (!drag) return;
    const { nx, ny } = getNormalizedPointer(e.clientX, e.clientY);

    if (drag.kind === 'draw') {
      setDraftBox(
        normalizeRect({
          x: drag.startX,
          y: drag.startY,
          width: nx - drag.startX,
          height: ny - drag.startY,
        })
      );
    } else if (drag.kind === 'crop') {
      setCropRect(
        normalizeRect({
          x: drag.startX,
          y: drag.startY,
          width: nx - drag.startX,
          height: ny - drag.startY,
        })
      );
    } else if (drag.kind === 'move' && drag.boxId && drag.initialRect) {
      const dx = nx - drag.startX;
      const dy = ny - drag.startY;
      const nextX = clamp01(Math.min(1 - drag.initialRect.width, drag.initialRect.x + dx));
      const nextY = clamp01(Math.min(1 - drag.initialRect.height, drag.initialRect.y + dy));
      onUpdateRedaction(drag.boxId, { x: nextX, y: nextY });
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragStateRef.current;
    if (!drag) return;
    dragStateRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (drag.kind === 'draw' && draftBox) {
      if (draftBox.width >= 0.025 && draftBox.height >= 0.02) {
        const id = `red-${Math.random().toString(36).slice(2, 9)}`;
        onAddRedaction({
          id,
          ...draftBox,
          mode: activeRedactionMode,
        });
        onSelectRedaction(id);
      }
      setDraftBox(null);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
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

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span className="font-semibold text-slate-800">{page.sourceName}</span>
          <span className="tabular-nums rounded bg-slate-100 px-1.5 py-0.5 font-medium">
            {page.width} × {page.height} px
          </span>
          {!page.applyWatermark && (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800">
              Watermark off on this page
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {toolMode === 'crop' && (
            <>
              <button
                type="button"
                onClick={() => {
                  onApplyCrop(cropRect);
                  onExitCrop();
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-emerald-800"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Apply Crop
              </button>
              <button
                type="button"
                onClick={() => {
                  onApplyCrop(null);
                  onExitCrop();
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </button>
            </>
          )}

          {toolMode === 'redact' && selectedRedactionId && (
            <button
              type="button"
              onClick={() => onDeleteRedaction(selectedRedactionId)}
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 transition-colors hover:bg-red-100"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete Box
            </button>
          )}

          <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
              aria-label="Zoom out preview"
              className="rounded p-1 text-slate-700 transition-colors hover:bg-white"
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="tabular-nums px-1.5 text-xs font-medium text-slate-700">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))))}
              aria-label="Zoom in preview"
              className="rounded p-1 text-slate-700 transition-colors hover:bg-white"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {toolMode === 'redact' && (
        <p className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs text-slate-100">
          Drag anywhere on the document to cover sensitive numbers. Click a box to move it, or press
          Arrow keys / Delete.
        </p>
      )}
      {toolMode === 'crop' && (
        <p className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs text-blue-900">
          Drag across the page to set the crop area, then select Apply Crop.
        </p>
      )}

      {decodeError ? (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          {decodeError}
        </div>
      ) : (
        <div className="relative flex max-h-[65vh] min-h-[300px] items-center justify-center overflow-auto rounded-lg border border-slate-200 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:16px_16px] p-4">
          <div
            ref={overlayRef}
            role={toolMode === 'redact' ? 'application' : undefined}
            tabIndex={toolMode === 'redact' ? 0 : undefined}
            aria-label={
              toolMode === 'redact'
                ? 'Interactive redaction surface. Drag to draw boxes or use Arrow keys to move selected box.'
                : 'Document preview'
            }
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onKeyDown={handleKeyDown}
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: 'center center',
              touchAction: toolMode === 'preview' ? 'auto' : 'none',
            }}
            className={`relative inline-block shadow-md transition-transform ${
              toolMode !== 'preview' ? 'cursor-crosshair select-none' : ''
            }`}
          >
            <canvas
              ref={displayCanvasRef}
              className="block max-h-[56vh] max-w-full rounded bg-white"
            />

            {decoding && (
              <div className="absolute inset-0 flex items-center justify-center rounded bg-white/80 text-xs font-medium text-slate-700">
                Rendering preview…
              </div>
            )}

            {/* Selection outlines in Redact mode */}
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
                    className={`pointer-events-none absolute border-2 ${
                      isSelected ? 'border-blue-500 ring-2 ring-blue-300' : 'border-amber-400/80'
                    }`}
                  />
                );
              })}

            {draftBox && (
              <div
                style={{
                  left: `${draftBox.x * 100}%`,
                  top: `${draftBox.y * 100}%`,
                  width: `${draftBox.width * 100}%`,
                  height: `${draftBox.height * 100}%`,
                }}
                className="pointer-events-none absolute border-2 border-dashed border-blue-600 bg-blue-500/20"
              />
            )}

            {toolMode === 'crop' && (
              <div
                style={{
                  left: `${cropRect.x * 100}%`,
                  top: `${cropRect.y * 100}%`,
                  width: `${cropRect.width * 100}%`,
                  height: `${cropRect.height * 100}%`,
                }}
                className="pointer-events-none absolute border-2 border-emerald-600 bg-emerald-500/10 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
