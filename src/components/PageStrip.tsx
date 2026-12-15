import { useEffect, useState } from 'react';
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
import { doesLayerApplyToPage } from '../lib/compositor';
import type { DocumentPage, WatermarkLayer } from '../lib/types';

interface PageStripProps {
  pages: DocumentPage[];
  layers: WatermarkLayer[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
  onDelete: (id: string) => void;
  onToggleWatermark: (id: string) => void;
  onAddMore: () => void;
  onDropFiles: (files: FileList) => void;
}

const WINDOW_SIZE = 20;

function formatBoxCount(count: number): string {
  return count === 1 ? '1 box' : `${count} boxes`;
}

function smartMiddleTruncate(name: string, maxLen = 20): string {
  const clean = name.trim();
  if (!clean) return 'Untitled';
  if (clean.length <= maxLen) return clean;
  const keepEnd = Math.min(8, Math.floor(maxLen * 0.36));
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
  onAddMore,
  onDropFiles,
}: PageStripProps) {
  const [windowStart, setWindowStart] = useState<number>(0);
  const [jumpInput, setJumpInput] = useState<string>('');
  const [dropActive, setDropActive] = useState<boolean>(false);

  const activeIndex = pages.findIndex((p) => p.id === activeId);

  useEffect(() => {
    if (activeIndex >= 0) {
      const targetStart = Math.floor(activeIndex / WINDOW_SIZE) * WINDOW_SIZE;
      setWindowStart(targetStart);
    } else if (windowStart >= pages.length) {
      setWindowStart(Math.max(0, Math.floor(Math.max(0, pages.length - 1) / WINDOW_SIZE) * WINDOW_SIZE));
    }
  }, [activeIndex, pages.length]);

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
      aria-label="Pages"
      className="pop-card rounded-2xl p-2.5"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-xs font-bold uppercase tracking-wider text-slate-700">
            Pages
          </h2>
          <span className="tabular-nums rounded-full bg-[#e4efff] px-2 py-0.5 text-[11px] font-bold text-[#1d76e8]">
            {pages.length}
          </span>
        </div>

        {pages.length > WINDOW_SIZE && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              disabled={!hasPrevWindow}
              onClick={() => setWindowStart((s) => Math.max(0, s - WINDOW_SIZE))}
              aria-label="Previous pages"
              className="inline-flex cursor-pointer items-center rounded-lg border border-[#cfe2fb] bg-[#f7faff] p-1 text-slate-700 hover:bg-[#e4efff] disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="tabular-nums text-[11px] font-semibold text-slate-600">
              {windowStart + 1}–{Math.min(windowStart + WINDOW_SIZE, pages.length)} of {pages.length}
            </span>
            <button
              type="button"
              disabled={!hasNextWindow}
              onClick={() => setWindowStart((s) => Math.min(pages.length - 1, s + WINDOW_SIZE))}
              aria-label="Next pages"
              className="inline-flex cursor-pointer items-center rounded-lg border border-[#cfe2fb] bg-[#f7faff] p-1 text-slate-700 hover:bg-[#e4efff] disabled:opacity-35"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <form onSubmit={handleJumpSubmit} className="flex items-center gap-1">
              <input
                type="number"
                min={1}
                max={pages.length}
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                placeholder="Go #"
                aria-label="Jump to page number"
                className="tabular-nums w-14 rounded-lg border border-[#cfe2fb] bg-white px-1.5 py-0.5 text-xs text-slate-800"
              />
            </form>
          </div>
        )}
      </div>

      <div className="flex gap-2.5 overflow-x-auto pb-1">
        {visiblePages.map((page, offsetIdx) => {
          const index = windowStart + offsetIdx;
          const isActive = page.id === activeId;
          const activeLayerCount = layers.filter((l) =>
            doesLayerApplyToPage(l, page, index, pages.length)
          ).length;

          return (
            <div
              key={page.id}
              className={`flex w-32 shrink-0 flex-col rounded-xl border p-1.5 transition-all ${
                isActive
                  ? 'border-[#1d76e8] bg-[#f2f8ff] ring-2 ring-[#55abff]/50'
                  : 'border-[#dcebfa] bg-white hover:border-[#93c5fd]'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelect(page.id)}
                className="relative mb-1.5 block h-16 w-full cursor-pointer overflow-hidden rounded-lg bg-[#eef5ff] text-left"
                aria-label={`Select page ${index + 1}: ${page.sourceName.trim() || 'Untitled'}`}
                aria-pressed={isActive}
              >
                <img
                  src={page.thumbnailUrl}
                  alt={page.sourceName.trim() || `Page ${index + 1}`}
                  width={128}
                  height={64}
                  className="h-full w-full object-contain"
                />
                <span className="tabular-nums absolute top-1 left-1 rounded-md bg-slate-900/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {index + 1}
                </span>
                {activeLayerCount > 0 && (
                  <span
                    title={`${activeLayerCount} watermark active`}
                    className="tabular-nums absolute top-1 right-1 rounded-md bg-[#55abff] px-1.5 py-0.5 text-[9px] font-bold text-slate-950"
                  >
                    {activeLayerCount} mark
                  </span>
                )}
                {page.redactions.length > 0 && (
                  <span className="tabular-nums absolute right-1 bottom-1 rounded-md bg-amber-400 px-1 py-0.5 text-[10px] font-bold text-slate-950">
                    {formatBoxCount(page.redactions.length)}
                  </span>
                )}
              </button>

              <p
                dir="auto"
                title={page.sourceName.trim() || 'Untitled'}
                className="mb-1 min-w-0 truncate text-[11px] font-semibold text-slate-800"
              >
                {smartMiddleTruncate(page.sourceName)}
              </p>

              <div className="flex items-center justify-between gap-1 text-slate-500">
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => onMove(page.id, -1)}
                    disabled={index === 0}
                    aria-label={`Move page ${index + 1} left`}
                    className="cursor-pointer rounded p-1 transition-colors hover:bg-[#e4efff] hover:text-slate-900 disabled:cursor-default disabled:opacity-30"
                  >
                    <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onMove(page.id, 1)}
                    disabled={index === pages.length - 1}
                    aria-label={`Move page ${index + 1} right`}
                    className="cursor-pointer rounded p-1 transition-colors hover:bg-[#e4efff] hover:text-slate-900 disabled:cursor-default disabled:opacity-30"
                  >
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => onToggleWatermark(page.id)}
                    aria-label={
                      page.applyWatermark
                        ? `Mute watermarks on page ${index + 1}`
                        : `Unmute watermarks on page ${index + 1}`
                    }
                    title={page.applyWatermark ? 'Watermarks active' : 'Watermarks muted'}
                    className={`cursor-pointer rounded p-1 transition-colors ${
                      page.applyWatermark
                        ? 'text-[#1d76e8] hover:bg-[#e4efff]'
                        : 'text-slate-400 hover:bg-slate-100'
                    }`}
                  >
                    {page.applyWatermark ? (
                      <Eye className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <EyeOff className="h-3 w-3" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(page.id)}
                    aria-label={`Remove page ${index + 1}`}
                    className="cursor-pointer rounded p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {/* Inline Drop / Add Box directly beside thumbnails */}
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
          className={`flex w-28 shrink-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed p-2 text-center transition-colors ${
            dropActive
              ? 'border-[#1d76e8] bg-[#dcebfa] text-[#1d76e8]'
              : 'border-[#bdd8fc] bg-[#f7faff] text-slate-600 hover:border-[#55abff] hover:text-[#1d76e8]'
          }`}
        >
          <FilePlus2 className="h-5 w-5" aria-hidden="true" />
          <span className="text-[11px] font-bold leading-tight">Drop or add files</span>
        </button>
      </div>
    </section>
  );
}
