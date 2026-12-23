import { Crop, Download, Layers, SlidersHorizontal, SquarePen } from 'lucide-react';
import type { StudioStageMode } from '../lib/shortcuts';
import { COMMON_COPY } from '../copy/common';
import { WORKSPACE_COPY } from '../copy/workspace';

interface MobileTabItem {
  mode: StudioStageMode;
  label: string;
  icon: typeof Layers;
}

const STUDIO_MOBILE_TABS: MobileTabItem[] = [
  { mode: 'preview', label: COMMON_COPY.nav.watermark, icon: Layers },
  { mode: 'redact', label: COMMON_COPY.nav.hide, icon: SquarePen },
  { mode: 'crop', label: COMMON_COPY.nav.crop, icon: Crop },
  { mode: 'inspect', label: COMMON_COPY.nav.export, icon: SlidersHorizontal },
];

interface MobileBottomDockProps {
  activeMode: StudioStageMode;
  exporting: boolean;
  hidden: boolean;
  onSelectMode: (mode: StudioStageMode) => void;
  onDownload: () => void;
  formatText: string;
}

/**
 * Single source of truth for mobile Studio mode switching and bottom-zone export.
 * Must render outside any transformed ancestor (such as `.rd-enter`) so `fixed` sticks to the viewport.
 */
export function MobileBottomDock({
  activeMode,
  exporting,
  hidden,
  onSelectMode,
  onDownload,
  formatText,
}: MobileBottomDockProps) {
  if (hidden) return null;

  return (
    <nav
      aria-label={WORKSPACE_COPY.dock.label}
      className="fixed inset-x-0 bottom-0 z-40 border-t-[1.5px] border-slate-900 bg-white/95 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(15,23,42,0.1)] backdrop-blur-xs lg:hidden"
    >
      <div className="mx-auto flex max-w-lg items-center gap-1">
        <div className="grid min-w-0 flex-1 grid-cols-4 gap-1">
          {STUDIO_MOBILE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeMode === tab.mode;
            return (
              <button
                key={tab.mode}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectMode(tab.mode)}
                className={`flex min-h-[48px] min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-bold leading-none transition-colors ${
                  active
                    ? 'border border-slate-900 bg-[#55abff] text-slate-950 shadow-[0_1.5px_0_#0f172a]'
                    : 'text-slate-600 hover:bg-[#eef5ff] hover:text-slate-950'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {activeMode !== 'inspect' && (
          <button
            type="button"
            disabled={exporting}
            onClick={onDownload}
            aria-label={exporting ? WORKSPACE_COPY.dock.saving : COMMON_COPY.download(formatText)}
            title={COMMON_COPY.download(formatText)}
            className="pop-pill-btn inline-flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#55abff] text-slate-950 hover:bg-[#70b9ff] disabled:opacity-60"
          >
            <Download className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>
    </nav>
  );
}
