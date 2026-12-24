import { Trash2 } from 'lucide-react';
import type { BlurVariant, MaskChar, RedactionBox } from '../lib/types';
import {
  buildMaskStarsPatch,
  isSolidColorMode,
  resolveColorSelectionPatch,
} from '../lib/redact/fill';
import { COMMON_COPY } from '../copy/common';
import { STAGE_COPY } from '../copy/stage';

const QUICK_COVER_COLORS = [
  { label: COMMON_COPY.colors.black, color: '#000000' },
  { label: COMMON_COPY.colors.white, color: '#ffffff' },
  { label: COMMON_COPY.colors.slate, color: '#475569' },
  { label: COMMON_COPY.colors.navy, color: '#1e3a8a' },
] as const;

interface SelectionQuickBarProps {
  selectedBoxes: RedactionBox[];
  selectedIds: string[];
  activeBlurBlockSize: number;
  activeBlurVariant: BlurVariant;
  activeMaskChar: MaskChar;
  onUpdateRedactions: (ids: string[], patch: Partial<RedactionBox>) => void;
  onDeleteRedactions: (ids: string[]) => void;
  onHint: (msg: string) => void;
  variant: 'floating' | 'docked';
  floatingStyle?: React.CSSProperties;
  floatingClassName?: string;
}

/**
 * Shared cover-box action bar. Renders floating over unzoomed sm+ canvases
 * and viewport-docked (outside the zoomed surface) on narrow or zoomed views.
 */
export function SelectionQuickBar({
  selectedBoxes,
  selectedIds,
  activeBlurBlockSize,
  activeBlurVariant,
  activeMaskChar,
  onUpdateRedactions,
  onDeleteRedactions,
  onHint,
  variant,
  floatingStyle,
  floatingClassName = '',
}: SelectionQuickBarProps) {
  if (selectedBoxes.length === 0) return null;
  const primaryBox = selectedBoxes.length === 1 ? selectedBoxes[0] : null;
  const isDocked = variant === 'docked';

  return (
    <div
      role="toolbar"
      aria-label={STAGE_COPY.quickBar.label}
      onPointerDown={(e) => e.stopPropagation()}
      style={isDocked ? undefined : floatingStyle}
      className={
        isDocked
          ? 'flex w-full flex-nowrap items-center justify-between gap-1 overflow-x-auto rounded-xl border border-slate-900 bg-slate-900 px-1.5 py-1 text-[11px] font-semibold text-white shadow-sm'
          : `absolute z-20 flex max-w-[calc(100%-8px)] flex-wrap items-center justify-center gap-1 rounded-2xl border border-slate-900 bg-slate-900 px-2 py-1 text-[10px] font-semibold text-white shadow-lg sm:w-max sm:flex-nowrap sm:rounded-full ${floatingClassName}`
      }
    >
      <div className={`flex items-center ${isDocked ? 'shrink-0 flex-nowrap gap-0.5' : 'flex-wrap gap-1'}`}>
        {selectedBoxes.length > 1 && (
          <span className="tabular-nums mr-0.5 rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] font-bold text-[#93c5fd]">
            {selectedBoxes.length}
          </span>
        )}

        {QUICK_COVER_COLORS.map((c) => {
          const selected = selectedBoxes.every(
            (b) =>
              isSolidColorMode(b.mode) &&
              (b.color ?? (b.mode === 'solid-white' ? '#ffffff' : '#000000')).toLowerCase() ===
                c.color
          );
          return (
            <button
              key={c.color}
              type="button"
              aria-label={COMMON_COPY.boxColor(c.label)}
              aria-pressed={selected}
              onClick={() => {
                const allPattern = selectedBoxes.every((b) => b.mode === 'pattern');
                onUpdateRedactions(
                  selectedIds,
                  resolveColorSelectionPatch(c.color, allPattern ? 'pattern' : 'solid-black')
                );
              }}
              className={`inline-flex cursor-pointer items-center justify-center rounded-full ${
                isDocked ? 'h-7 w-7' : 'h-6 w-6'
              } hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#55abff]`}
            >
              <span
                style={{ backgroundColor: c.color }}
                className={`block h-3.5 w-3.5 rounded-full border ${
                  selected ? 'border-[#55abff] ring-2 ring-[#55abff]/60' : 'border-white/50'
                }`}
              />
            </button>
          );
        })}
      </div>

      <div className={`flex shrink-0 items-center ${isDocked ? 'gap-0.5' : 'gap-1'}`}>
        <button
          type="button"
          onClick={() =>
            onUpdateRedactions(selectedIds, {
              mode: 'auto-bg',
              color: undefined,
            })
          }
          className={`cursor-pointer rounded-full transition-colors ${
            isDocked ? 'min-h-[30px] px-2 py-1' : 'min-h-[24px] px-2 py-0.5'
          } ${
            selectedBoxes.every((b) => b.mode === 'auto-bg')
              ? 'bg-[#55abff] text-slate-950'
              : 'text-slate-100 hover:bg-white/15'
          }`}
        >
          {COMMON_COPY.cover.erase}
        </button>

        <button
          type="button"
          onClick={() => {
            onUpdateRedactions(selectedIds, {
              mode: 'pixelate',
              blurBlockSize: primaryBox?.blurBlockSize ?? activeBlurBlockSize,
              blurVariant: primaryBox?.blurVariant ?? activeBlurVariant,
            });
            onHint(STAGE_COPY.quickBar.blurHint);
          }}
          className={`cursor-pointer rounded-full transition-colors ${
            isDocked ? 'min-h-[30px] px-2 py-1' : 'min-h-[24px] px-2 py-0.5'
          } ${
            selectedBoxes.every((b) => b.mode === 'pixelate')
              ? 'bg-[#55abff] text-slate-950'
              : 'text-slate-100 hover:bg-white/15'
          }`}
        >
          {COMMON_COPY.cover.blur}
        </button>

        <button
          type="button"
          aria-label={STAGE_COPY.quickBar.mask}
          onClick={() =>
            onUpdateRedactions(
              selectedIds,
              buildMaskStarsPatch(primaryBox?.maskChar ?? activeMaskChar)
            )
          }
          className={`cursor-pointer rounded-full transition-colors ${
            isDocked ? 'min-h-[30px] px-1.5 py-1' : 'min-h-[24px] px-2 py-0.5'
          } ${
            selectedBoxes.every((b) => b.mode === 'mask-stars')
              ? 'bg-[#55abff] text-slate-950'
              : 'text-slate-100 hover:bg-white/15'
          }`}
        >
          ****
        </button>

        <button
          type="button"
          onClick={() => onDeleteRedactions(selectedIds)}
          aria-label={
            selectedBoxes.length > 1
              ? STAGE_COPY.quickBar.deleteMany(selectedBoxes.length)
              : STAGE_COPY.quickBar.deleteOne
          }
          className={`inline-flex cursor-pointer items-center justify-center rounded-full text-red-300 transition-colors hover:bg-red-500/30 hover:text-white ${
            isDocked ? 'h-8 w-8' : 'h-6 w-6'
          }`}
        >
          <Trash2 className={isDocked ? 'h-4 w-4' : 'h-3.5 w-3.5'} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
