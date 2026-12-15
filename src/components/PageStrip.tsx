import { ArrowLeft, ArrowRight, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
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
}

function formatBoxCount(count: number): string {
  return count === 1 ? '1 box' : `${count} boxes`;
}

function smartMiddleTruncate(name: string, maxLen = 22): string {
  const clean = name.trim();
  if (!clean) return 'Untitled';
  if (clean.length <= maxLen) return clean;
  const keepEnd = Math.min(9, Math.floor(maxLen * 0.36));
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
}: PageStripProps) {
  if (pages.length === 0) return null;

  return (
    <section
      aria-label="Pages"
      className="pop-card rounded-2xl p-2.5"
    >
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-xs font-bold uppercase tracking-wider text-slate-700">
            Pages
          </h2>
          <span className="font-mono-num rounded-full bg-[#e4efff] px-2 py-0.5 text-[11px] font-bold text-[#1d76e8]">
            {pages.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onAddMore}
          className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#cfe2fb] bg-[#eef5ff] px-2.5 py-1 text-xs font-semibold text-slate-800 transition-colors hover:bg-[#dcebfa]"
        >
          <Plus className="h-3.5 w-3.5 text-[#1d76e8]" aria-hidden="true" />
          Add files
        </button>
      </div>

      <div className="flex gap-2.5 overflow-x-auto pb-1">
        {pages.map((page, index) => {
          const isActive = page.id === activeId;
          const activeLayerCount = layers.filter((l) => doesLayerApplyToPage(l, page)).length;
          return (
            <div
              key={page.id}
              className={`flex w-34 shrink-0 flex-col rounded-xl border p-1.5 transition-all ${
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
                <span className="font-mono-num absolute top-1 left-1 rounded-md bg-slate-900/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {String(index + 1).padStart(2, '0')}
                </span>
                {activeLayerCount > 0 && (
                  <span
                    title={`${activeLayerCount} watermark active`}
                    className="font-mono-num absolute top-1 right-1 rounded-md bg-[#55abff] px-1 py-0.5 text-[9px] font-bold text-slate-950"
                  >
                    {activeLayerCount}×WM
                  </span>
                )}
                {page.redactions.length > 0 && (
                  <span className="font-mono-num absolute right-1 bottom-1 rounded-md bg-amber-400 px-1 py-0.5 text-[10px] font-bold text-slate-950">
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
      </div>
    </section>
  );
}
