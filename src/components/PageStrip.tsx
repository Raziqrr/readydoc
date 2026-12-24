import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FilePlus2,
  Trash2,
} from 'lucide-react';
import { doesLayerPrintOnPage } from '../lib/compositor';
import type { DocumentPage, WatermarkLayer } from '../lib/types';
import { WORKSPACE_COPY } from '../copy/workspace';

interface PageStripProps {
  pages: DocumentPage[];
  layers: WatermarkLayer[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
  onDelete: (id: string) => void;
  onToggleWatermark: (id: string) => void;
  onToggleFirstPageOnlyWatermark?: (firstOnly: boolean) => void;
  onAddMore: () => void;
  onDropFiles: (files: FileList) => void;
}

const WINDOW_SIZE = 20;

function formatBoxCount(count: number): string {
  return count === 1 ? WORKSPACE_COPY.pages.oneBox : WORKSPACE_COPY.pages.boxes(count);
}

function smartMiddleTruncate(name: string, maxLen = 18): string {
  const clean = name.trim();
  if (!clean) return WORKSPACE_COPY.pages.untitled;
  if (clean.length <= maxLen) return clean;
  const keepEnd = Math.min(7, Math.floor(maxLen * 0.36));
  const keepStart = maxLen - keepEnd - 1;
  return `${clean.slice(0, keepStart)}…${clean.slice(clean.length - keepEnd)}`;
}

export function PageStrip({
  pages,
  layers,
  activeId,
  onSelect,
  onMove,
  onDelete,
  onToggleWatermark,
  onToggleFirstPageOnlyWatermark,
  onAddMore,
  onDropFiles,
}: PageStripProps) {
  const [windowStart, setWindowStart] = useState<number>(0);
  const [jumpInput, setJumpInput] = useState<string>('');
  const [dropActive, setDropActive] = useState<boolean>(false);
  const [canScrollLeft, setCanScrollLeft] = useState<boolean>(false);
  const [canScrollRight, setCanScrollRight] = useState<boolean>(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const activeIndex = pages.findIndex((p) => p.id === activeId);

  const syncScrollState = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    if (activeIndex >= 0) {
      const targetStart = Math.floor(activeIndex / WINDOW_SIZE) * WINDOW_SIZE;
      setWindowStart(targetStart);
    } else if (windowStart >= pages.length) {
      setWindowStart(Math.max(0, Math.floor(Math.max(0, pages.length - 1) / WINDOW_SIZE) * WINDOW_SIZE));
    }
  }, [activeIndex, pages.length]);

  useEffect(() => {
    syncScrollState();
    const el = scrollContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => syncScrollState());
    ro.observe(el);
    return () => ro.disconnect();
  }, [syncScrollState, pages.length, windowStart]);

  function scrollByStrip(delta: number) {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  }

  if (pages.length === 0) return null;

  const visiblePages = pages.slice(windowStart, windowStart + WINDOW_SIZE);
  const hasPrevWindow = windowStart > 0;
  const hasNextWindow = windowStart + WINDOW_SIZE < pages.length;

  function handleJumpSubmit(e: { preventDefault: () => void }) {
    e.preventDefault();
    const num = parseInt(jumpInput, 10);
    if (!Number.isFinite(num) || num < 1 || num > pages.length) return;
    const target = pages[num - 1];
    if (target) {
      onSelect(target.id);
      setJumpInput('');
    }
  }

  return (
    <section
      aria-label={WORKSPACE_COPY.pages.title}
      className="pop-card flex flex-col rounded-2xl p-2 lg:p-2.5 lg:max-h-[calc(100vh-140px)]"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 px-1">
        <div className="flex items-center gap-1.5">
          <h2 className="text-[13px] font-semibold text-slate-900">
            {WORKSPACE_COPY.pages.title}
          </h2>
          <span className="tabular-nums rounded-lg bg-[#e4efff] px-2 py-0.5 text-[11px] font-bold text-[#155ec2]">
            {pages.length}
          </span>
        </div>

        {pages.length > 1 && onToggleFirstPageOnlyWatermark && (() => {
          const isFirstOnly = Boolean(pages[0]?.applyWatermark) && pages.slice(1).every((p) => !p.applyWatermark);
          return (
            <button
              type="button"
              aria-pressed={isFirstOnly}
              onClick={() => onToggleFirstPageOnlyWatermark(!isFirstOnly)}
              title={
                isFirstOnly
                  ? WORKSPACE_COPY.pages.markingFirstTitle
                  : WORKSPACE_COPY.pages.markAllTitle
              }
              className={`cursor-pointer rounded-lg border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                isFirstOnly
                  ? 'border-slate-900 bg-[#55abff] text-slate-950 shadow-[0_1.5px_0_#0f172a]'
                  : 'border-[#cfe2fb] bg-[#f5f9ff] text-slate-600 hover:border-[#55abff] hover:text-slate-900'
              }`}
            >
              {isFirstOnly ? WORKSPACE_COPY.pages.markingFirst : WORKSPACE_COPY.pages.markAll}
            </button>
          );
        })()}

        {pages.length > WINDOW_SIZE && (
          <div className="flex flex-wrap items-center gap-1 text-xs">
            <button
              type="button"
              disabled={!hasPrevWindow}
              onClick={() => setWindowStart((s) => Math.max(0, s - WINDOW_SIZE))}
              aria-label={WORKSPACE_COPY.pages.previous}
              className="inline-flex cursor-pointer items-center rounded-lg border border-[#cfe2fb] bg-[#f5f9ff] p-1 text-slate-700 hover:bg-[#e4efff] disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="tabular-nums text-[11px] font-semibold text-slate-600">
              {windowStart + 1}–{Math.min(windowStart + WINDOW_SIZE, pages.length)}
            </span>
            <button
              type="button"
              disabled={!hasNextWindow}
              onClick={() => setWindowStart((s) => Math.min(pages.length - 1, s + WINDOW_SIZE))}
              aria-label={WORKSPACE_COPY.pages.next}
              className="inline-flex cursor-pointer items-center rounded-lg border border-[#cfe2fb] bg-[#f5f9ff] p-1 text-slate-700 hover:bg-[#e4efff] disabled:opacity-35"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <form onSubmit={handleJumpSubmit} className="flex items-center">
              <input
                type="number"
                min={1}
                max={pages.length}
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                placeholder="#"
                aria-label={WORKSPACE_COPY.pages.jump}
                className="tabular-nums w-12 rounded-lg border border-[#cfe2fb] bg-white px-1.5 py-0.5 text-xs text-slate-800"
              />
            </form>
          </div>
        )}
      </div>

      <div className="flex min-h-0 flex-1 items-stretch gap-2 lg:flex-col">
        <div className="flex min-h-0 min-w-0 flex-1 items-center gap-1.5 lg:flex-col lg:items-stretch">
          {pages.length > 2 && (
            <button
              type="button"
              onClick={() => scrollByStrip(-260)}
              disabled={!canScrollLeft}
              aria-label={WORKSPACE_COPY.pages.scrollLeftLabel}
              title={WORKSPACE_COPY.pages.scrollLeft}
              className="flex h-full shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] px-1 text-slate-700 transition-colors hover:border-[#55abff] hover:bg-[#e4efff] hover:text-[#155ec2] disabled:cursor-default disabled:opacity-30 lg:hidden"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <div
            ref={scrollContainerRef}
            onScroll={syncScrollState}
            className="sky-scrollbar flex min-h-0 min-w-0 flex-1 touch-pan-x overscroll-x-contain gap-2 overflow-x-auto overflow-y-hidden px-1 py-1.5 lg:touch-auto lg:overscroll-auto lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto lg:p-1"
          >
            {visiblePages.map((page, offsetIdx) => {
              const index = windowStart + offsetIdx;
              const isActive = page.id === activeId;
              const activeLayerCount = layers.filter((l) =>
                doesLayerPrintOnPage(l, page, index, pages.length)
              ).length;

              return (
                <div
                  key={page.id}
                  className={`flex w-40 shrink-0 flex-col rounded-xl p-1.5 text-left transition-colors lg:w-full ${
                    isActive
                      ? 'border-2 border-[#155ec2] bg-[#e4efff]'
                      : 'border border-[#dcebfa] bg-[#f5f9ff] hover:border-[#93c5fd] hover:bg-[#eaf2ff]'
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={isActive}
                    aria-label={WORKSPACE_COPY.pages.select(index + 1, page.sourceName.trim())}
                    onClick={() => onSelect(page.id)}
                    className="w-full cursor-pointer text-left"
                  >
                    <div className="relative mb-1 block h-11 w-full overflow-hidden rounded-lg bg-white lg:h-20">
                      <img
                        src={page.thumbnailUrl}
                        alt={page.sourceName.trim() || WORKSPACE_COPY.pages.number(index + 1)}
                        width={128}
                        height={80}
                        className="pointer-events-none h-full w-full object-contain"
                      />
                      <span className="tabular-nums absolute top-1 left-1 rounded-lg bg-slate-900/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {index + 1}
                      </span>
                      {activeLayerCount > 0 && (
                        <span
                          title={WORKSPACE_COPY.pages.activeWatermarks(activeLayerCount)}
                          className="tabular-nums absolute top-1 right-1 rounded-lg bg-[#55abff] px-1.5 py-0.5 text-[10px] font-bold text-slate-950"
                        >
                          {activeLayerCount}
                        </span>
                      )}
                      {page.redactions.length > 0 && (
                        <span className="tabular-nums absolute right-1 bottom-1 rounded-lg bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                          {formatBoxCount(page.redactions.length)}
                        </span>
                      )}
                    </div>

                    <p
                      dir="auto"
                      title={page.sourceName.trim() || WORKSPACE_COPY.pages.untitled}
                      className="mb-1 min-w-0 truncate text-[11px] font-semibold text-slate-800"
                    >
                      {smartMiddleTruncate(
                        pages.length === 1
                          ? page.sourceName.replace(/\s*\(p\.\d+\)$/i, '')
                          : page.sourceName
                      )}
                    </p>
                  </button>

                  <div className="flex items-center justify-between gap-0.5 text-slate-500">
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => onMove(page.id, -1)}
                        disabled={index === 0}
                        aria-label={WORKSPACE_COPY.pages.moveEarlier(index + 1)}
                        className="inline-flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded-lg p-1 transition-colors hover:bg-white hover:text-slate-900 disabled:cursor-default disabled:opacity-30 lg:min-h-[28px] lg:min-w-[24px]"
                      >
                        <ArrowLeft className="h-3.5 w-3.5 lg:h-3 lg:w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMove(page.id, 1)}
                        disabled={index === pages.length - 1}
                        aria-label={WORKSPACE_COPY.pages.moveLater(index + 1)}
                        className="inline-flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded-lg p-1 transition-colors hover:bg-white hover:text-slate-900 disabled:cursor-default disabled:opacity-30 lg:min-h-[28px] lg:min-w-[24px]"
                      >
                        <ArrowRight className="h-3.5 w-3.5 lg:h-3 lg:w-3" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => onToggleWatermark(page.id)}
                        aria-label={
                          page.applyWatermark
                            ? WORKSPACE_COPY.pages.mute(index + 1)
                            : WORKSPACE_COPY.pages.unmute(index + 1)
                        }
                        title={page.applyWatermark ? WORKSPACE_COPY.pages.active : WORKSPACE_COPY.pages.muted}
                        className={`inline-flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded-lg p-1 transition-colors lg:min-h-[28px] lg:min-w-[24px] ${
                          page.applyWatermark
                            ? 'text-[#155ec2] hover:bg-white'
                            : 'text-slate-500 hover:bg-white hover:text-slate-900'
                        }`}
                      >
                        {page.applyWatermark ? (
                          <Eye className="h-3.5 w-3.5 lg:h-3 lg:w-3" aria-hidden="true" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5 lg:h-3 lg:w-3" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(page.id)}
                        aria-label={WORKSPACE_COPY.pages.remove(index + 1)}
                        className="inline-flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded-lg p-1 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600 lg:min-h-[28px] lg:min-w-[24px]"
                      >
                        <Trash2 className="h-3.5 w-3.5 lg:h-3 lg:w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {pages.length > 2 && (
            <button
              type="button"
              onClick={() => scrollByStrip(260)}
              disabled={!canScrollRight}
              aria-label={WORKSPACE_COPY.pages.scrollRightLabel}
              title={WORKSPACE_COPY.pages.scrollRight}
              className="flex h-full shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] px-1 text-slate-700 transition-colors hover:border-[#55abff] hover:bg-[#e4efff] hover:text-[#155ec2] disabled:cursor-default disabled:opacity-30 lg:hidden"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Pinned Add / Drop Box (always visible regardless of page count) */}
        <button
          type="button"
          onClick={onAddMore}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDropActive(true);
          }}
          onDragLeave={() => setDropActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDropActive(false);
            if (e.dataTransfer.files?.length) onDropFiles(e.dataTransfer.files);
          }}
          className={`flex w-20 shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed p-2 text-center transition-colors lg:w-full lg:flex-row lg:py-2.5 ${
            dropActive
              ? 'border-[#155ec2] bg-[#dcebfa] text-[#155ec2]'
              : 'border-[#bdd8fc] bg-[#f5f9ff] text-slate-600 hover:border-[#55abff] hover:text-[#155ec2]'
          }`}
        >
          <FilePlus2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="text-[11px] font-bold leading-tight">{WORKSPACE_COPY.pages.add}</span>
        </button>
      </div>
    </section>
  );
}
