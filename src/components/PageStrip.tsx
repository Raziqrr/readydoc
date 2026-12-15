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
      className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            Pages ({pages.length})
          </h2>
          <span className="text-xs text-slate-500">Click to edit redactions or prep</span>
        </div>
        <button
          type="button"
          onClick={onAddMore}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add Files
        </button>
      </div>

      <div className="flex gap-2.5 overflow-x-auto pb-1">
        {pages.map((page, index) => {
          const isActive = page.id === activeId;
          return (
            <div
              key={page.id}
              className={`group flex w-32 shrink-0 flex-col rounded-lg border p-1.5 transition-colors ${
                isActive
                  ? 'border-blue-700 bg-blue-50/50 ring-1 ring-blue-700'
                  : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelect(page.id)}
                className="relative mb-1.5 block h-20 w-full overflow-hidden rounded bg-slate-200 text-left"
                aria-label={`Select page ${index + 1}: ${page.sourceName}`}
                aria-pressed={isActive}
              >
                <img
                  src={page.thumbnailUrl}
                  alt={page.sourceName}
                  width={128}
                  height={80}
                  className="h-full w-full object-contain"
                />
                <span className="tabular-nums absolute top-1 left-1 rounded bg-slate-900/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {index + 1}
                </span>
                {page.redactions.length > 0 && (
                  <span className="tabular-nums absolute right-1 bottom-1 rounded bg-amber-600 px-1 py-0.5 text-[10px] font-semibold text-white">
                    {page.redactions.length} box
                  </span>
                )}
              </button>

              <p className="mb-1 min-w-0 truncate text-[11px] font-medium text-slate-700">
                {page.sourceName}
              </p>

              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => onMove(page.id, -1)}
                    disabled={index === 0}
                    aria-label={`Move page ${index + 1} left`}
                    className="rounded p-1 text-slate-600 transition-colors hover:bg-slate-200 disabled:opacity-30"
                  >
                    <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onMove(page.id, 1)}
                    disabled={index === pages.length - 1}
                    aria-label={`Move page ${index + 1} right`}
                    className="rounded p-1 text-slate-600 transition-colors hover:bg-slate-200 disabled:opacity-30"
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
                        ? `Disable watermark on page ${index + 1}`
                        : `Enable watermark on page ${index + 1}`
                    }
                    title={page.applyWatermark ? 'Watermark ON' : 'Watermark OFF'}
                    className={`rounded p-1 transition-colors ${
                      page.applyWatermark
                        ? 'text-emerald-700 hover:bg-emerald-100'
                        : 'text-slate-400 hover:bg-slate-200'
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
                    className="rounded p-1 text-slate-500 transition-colors hover:bg-red-100 hover:text-red-700"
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
