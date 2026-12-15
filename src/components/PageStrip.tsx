import { ArrowLeft, ArrowRight, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import type { DocumentPage } from '../lib/types';

interface PageStripProps {
  pages: DocumentPage[];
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
  if (!clean) return 'Untitled page';
  if (clean.length <= maxLen) return clean;
  const keepEnd = Math.min(9, Math.floor(maxLen * 0.36));
  const keepStart = maxLen - keepEnd - 1;
  return `${clean.slice(0, keepStart)}…${clean.slice(clean.length - keepEnd)}`;
}

export function PageStrip({
  pages,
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
      aria-label="Document pages"
      className="rounded-xl border border-[#e5e0d5] bg-white p-2.5"
    >
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold text-zinc-900">
            Pages ({pages.length})
          </h2>
          <span className="hidden text-xs text-stone-500 sm:inline">
            Click a page to edit redactions or crop
          </span>
        </div>
        <button
          type="button"
          onClick={onAddMore}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#d6d0c4] bg-[#f6f4ef] px-2.5 py-1 text-xs font-medium text-zinc-800 transition-colors hover:bg-[#edeae2]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add files
        </button>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {pages.map((page, index) => {
          const isActive = page.id === activeId;
          const displayName = smartMiddleTruncate(page.sourceName);
          return (
            <div
              key={page.id}
              className={`flex w-32 shrink-0 flex-col rounded-lg border p-1.5 transition-colors ${
                isActive
                  ? 'border-blue-700 bg-blue-50/45 ring-1 ring-blue-700'
                  : 'border-[#e5e0d5] bg-[#faf9f6] hover:border-stone-400'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelect(page.id)}
                className="relative mb-1.5 block h-16 w-full cursor-pointer overflow-hidden rounded bg-[#edeae2] text-left"
                aria-label={`Select page ${index + 1}: ${page.sourceName.trim() || 'Untitled page'}`}
                aria-pressed={isActive}
              >
                <img
                  src={page.thumbnailUrl}
                  alt={page.sourceName.trim() || `Page ${index + 1}`}
                  width={128}
                  height={64}
                  className="h-full w-full object-contain"
                />
                <span className="font-mono-num absolute top-1 left-1 rounded bg-zinc-900/85 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {index + 1}
                </span>
                {page.redactions.length > 0 && (
                  <span className="font-mono-num absolute right-1 bottom-1 rounded bg-amber-600 px-1 py-0.5 text-[10px] font-semibold text-white">
                    {formatBoxCount(page.redactions.length)}
                  </span>
                )}
              </button>

              <p
                dir="auto"
                title={page.sourceName.trim() || 'Untitled page'}
                className="mb-1 min-w-0 truncate text-[11px] font-medium text-zinc-800"
              >
                {displayName}
              </p>

              <div className="flex items-center justify-between gap-1 text-stone-500">
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => onMove(page.id, -1)}
                    disabled={index === 0}
                    aria-label={`Move page ${index + 1} left`}
                    className="cursor-pointer rounded p-1 transition-colors hover:bg-stone-200 hover:text-zinc-900 disabled:cursor-default disabled:opacity-30"
                  >
                    <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onMove(page.id, 1)}
                    disabled={index === pages.length - 1}
                    aria-label={`Move page ${index + 1} right`}
                    className="cursor-pointer rounded p-1 transition-colors hover:bg-stone-200 hover:text-zinc-900 disabled:cursor-default disabled:opacity-30"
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
                        ? `Turn off watermark on page ${index + 1}`
                        : `Turn on watermark on page ${index + 1}`
                    }
                    title={page.applyWatermark ? 'Watermark on' : 'Watermark off'}
                    className={`cursor-pointer rounded p-1 transition-colors ${
                      page.applyWatermark
                        ? 'text-emerald-700 hover:bg-emerald-100'
                        : 'text-stone-400 hover:bg-stone-200'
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
                    className="cursor-pointer rounded p-1 text-stone-500 transition-colors hover:bg-red-100 hover:text-red-700"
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
