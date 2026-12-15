import {
  AlertTriangle,
  Copy,
  Crop,
  Download,
  Eye,
  EyeOff,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-react';
import type {
  DocumentPage,
  ExportFormat,
  RedactionMode,
  WatermarkAnchor,
  WatermarkLayer,
  WatermarkStyle,
  WatermarkWeight,
} from '../lib/types';
import { SIZE_TARGETS, WATERMARK_COLORS, WATERMARK_TYPES } from '../lib/presets';
import type { StageToolMode } from './StageCanvas';

export type InspectorTab = 'watermark' | 'redact' | 'export';

interface InspectorPanelProps {
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  pages: DocumentPage[];
  activePage: DocumentPage | null;
  layers: WatermarkLayer[];
  activeLayerId: string | null;
  onSelectLayer: (id: string) => void;
  onAddLayerOfType: (style: WatermarkStyle) => void;
  onDuplicateLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onUpdateLayer: (id: string, patch: Partial<WatermarkLayer>) => void;
  onToggleLayerPage: (layerId: string, pageId: string) => void;
  toolMode: StageToolMode;
  onToolModeChange: (mode: StageToolMode) => void;
  activeRedactionMode: RedactionMode;
  onRedactionModeChange: (mode: RedactionMode) => void;
  onRotatePage: (delta: 90 | -90) => void;
  onClearPageRedactions: () => void;
  exportFormat: ExportFormat;
  onExportFormatChange: (fmt: ExportFormat) => void;
  targetBytes: number | null;
  onTargetBytesChange: (bytes: number | null) => void;
  customTargetKb: string;
  onCustomTargetKbChange: (val: string) => void;
  baseFilename: string;
  onBaseFilenameChange: (val: string) => void;
  exporting: boolean;
  exportProgress: string | null;
  lastExportSummary: { filename: string; totalBytes: number; lowRes: boolean } | null;
  onExport: () => void;
}

const STYLE_LABELS: Record<WatermarkStyle, string> = {
  palang: 'Cross-line',
  tiled: 'Tiled grid',
  diagonal: 'Diagonal banner',
  stamp: 'Corner seal',
};

const ANCHORS: Array<{ id: WatermarkAnchor; label: string }> = [
  { id: 'tl', label: 'Top L' },
  { id: 'tr', label: 'Top R' },
  { id: 'center', label: 'Center' },
  { id: 'bl', label: 'Bot L' },
  { id: 'br', label: 'Bot R' },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatBoxCount(count: number): string {
  return count === 1 ? '1 box' : `${count} boxes`;
}

export function InspectorPanel(props: InspectorPanelProps) {
  const {
    activeTab,
    onTabChange,
    pages,
    activePage,
    layers,
    activeLayerId,
    onSelectLayer,
    onAddLayerOfType,
    onDuplicateLayer,
    onDeleteLayer,
    onUpdateLayer,
    onToggleLayerPage,
    toolMode,
    onToolModeChange,
    activeRedactionMode,
    onRedactionModeChange,
    onRotatePage,
    onClearPageRedactions,
    exportFormat,
    onExportFormatChange,
    targetBytes,
    onTargetBytesChange,
    customTargetKb,
    onCustomTargetKbChange,
    baseFilename,
    onBaseFilenameChange,
    exporting,
    exportProgress,
    lastExportSummary,
    onExport,
  } = props;

  const activeLayer = layers.find((l) => l.id === activeLayerId) ?? layers[0] ?? null;
  const pageCount = pages.length;

  return (
    <aside
      aria-label="Properties"
      className="pop-card flex min-w-0 flex-col overflow-hidden rounded-2xl"
    >
      {/* Collector Pill Tabs */}
      <div
        role="tablist"
        aria-label="Tools"
        className="grid grid-cols-3 gap-1 border-b border-[#dcebfa] bg-[#f4f9ff] p-1.5"
      >
        {(
          [
            { id: 'watermark', label: 'Watermark' },
            { id: 'redact', label: 'Hide & Crop' },
            { id: 'export', label: 'Export' },
          ] as const
        ).map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => {
                onTabChange(tab.id);
                if (tab.id === 'redact' && toolMode === 'preview') {
                  onToolModeChange('redact');
                } else if (tab.id !== 'redact' && toolMode !== 'preview') {
                  onToolModeChange('preview');
                }
              }}
              className={`cursor-pointer rounded-xl px-2 py-2 text-xs font-bold transition-all ${
                selected
                  ? 'border border-slate-900 bg-[#55abff] text-slate-950 shadow-[0_2px_0_#0f172a]'
                  : 'text-slate-600 hover:bg-white hover:text-slate-950'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="max-h-[70vh] space-y-4 overflow-y-auto overscroll-contain p-4">
        {activeTab === 'watermark' && (
          <>
            {/* Add Watermark by Type (No forced presets) */}
            <div>
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Add Type
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {WATERMARK_TYPES.map((wt) => (
                  <button
                    key={wt.style}
                    type="button"
                    onClick={() => onAddLayerOfType(wt.style)}
                    className="flex cursor-pointer items-center justify-between rounded-xl border border-[#cfe2fb] bg-[#f7faff] px-2.5 py-2 text-left transition-all hover:border-[#3898ff] hover:bg-[#eef6ff] active:translate-y-[1px]"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-slate-900">{wt.label}</div>
                      <div className="truncate text-[10px] text-slate-500">{wt.hint}</div>
                    </div>
                    <Plus className="h-3.5 w-3.5 shrink-0 text-[#1d76e8]" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>

            {/* Active Layers List */}
            <div>
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Layers ({layers.length})
              </span>
              <div className="space-y-1.5">
                {layers.map((layer) => {
                  const isSelected = activeLayer?.id === layer.id;
                  const scopeLabel =
                    layer.pageScope === 'selected'
                      ? `${layer.pageIds?.length ?? 0}/${pageCount} pg`
                      : 'All pages';
                  return (
                    <div
                      key={layer.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 transition-colors ${
                        isSelected
                          ? 'border-[#1d76e8] bg-[#eef6ff] ring-1 ring-[#55abff]'
                          : 'border-[#dcebfa] bg-white'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectLayer(layer.id)}
                        className="min-w-0 flex-1 cursor-pointer text-left"
                      >
                        <div dir="auto" className="truncate text-xs font-bold text-slate-900">
                          {STYLE_LABELS[layer.style]} · {layer.text || 'Watermark'}
                        </div>
                        <div className="font-mono-num text-[10px] text-slate-500">
                          {scopeLabel} · {Math.round(layer.opacity * 100)}% · {layer.angle}°
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onUpdateLayer(layer.id, { enabled: !layer.enabled })}
                          aria-label={layer.enabled ? 'Hide layer' : 'Show layer'}
                          className={`cursor-pointer rounded-lg p-1 transition-colors ${
                            layer.enabled
                              ? 'text-[#1d76e8] hover:bg-[#dcebfa]'
                              : 'text-slate-400 hover:bg-slate-100'
                          }`}
                        >
                          {layer.enabled ? (
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateLayer(layer.id)}
                          aria-label="Duplicate layer"
                          className="cursor-pointer rounded-lg p-1 text-slate-600 transition-colors hover:bg-[#dcebfa]"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        {layers.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteLayer(layer.id)}
                            aria-label="Delete layer"
                            className="cursor-pointer rounded-lg p-1 text-slate-500 transition-colors hover:bg-red-100 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {activeLayer && (
              <div className="space-y-3 border-t border-[#e2edfc] pt-3">
                {/* Apply To Pages Scope */}
                <div className="rounded-xl border border-[#cfe2fb] bg-[#f7faff] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">Apply to</span>
                    <div className="inline-flex gap-1 rounded-lg bg-white p-0.5 border border-[#dcebfa]">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateLayer(activeLayer.id, { pageScope: 'all', pageIds: [] })
                        }
                        className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-bold transition-colors ${
                          (activeLayer.pageScope ?? 'all') === 'all'
                            ? 'bg-[#55abff] text-slate-950'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        All pages
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateLayer(activeLayer.id, {
                            pageScope: 'selected',
                            pageIds:
                              activeLayer.pageScope === 'selected' &&
                              (activeLayer.pageIds?.length ?? 0) > 0
                                ? activeLayer.pageIds
                                : activePage
                                  ? [activePage.id]
                                  : [],
                          })
                        }
                        className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-bold transition-colors ${
                          activeLayer.pageScope === 'selected'
                            ? 'bg-[#55abff] text-slate-950'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        Pick pages
                      </button>
                    </div>
                  </div>

                  {activeLayer.pageScope === 'selected' && (
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      {pages.map((p, i) => {
                        const checked = (activeLayer.pageIds ?? []).includes(p.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => onToggleLayerPage(activeLayer.id, p.id)}
                            aria-pressed={checked}
                            className={`font-mono-num min-w-7 cursor-pointer rounded-lg border px-2 py-1 text-xs font-bold transition-colors ${
                              checked
                                ? 'border-slate-900 bg-[#55abff] text-slate-950'
                                : 'border-[#cfe2fb] bg-white text-slate-500 hover:border-[#3898ff]'
                            }`}
                          >
                            {i + 1}
                          </button>
                        );
                      })}
                      {activePage && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateLayer(activeLayer.id, { pageIds: [activePage.id] })
                          }
                          className="ml-auto cursor-pointer text-[11px] font-semibold text-[#1d76e8] hover:underline"
                        >
                          Current only
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="wm-style" className="mb-1 block text-xs font-semibold text-slate-800">
                      Type
                    </label>
                    <select
                      id="wm-style"
                      value={activeLayer.style}
                      onChange={(e) =>
                        onUpdateLayer(activeLayer.id, { style: e.target.value as WatermarkStyle })
                      }
                      className="w-full rounded-xl border border-[#cfe2fb] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                    >
                      {WATERMARK_TYPES.map((t) => (
                        <option key={t.style} value={t.style}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="wm-weight" className="mb-1 block text-xs font-semibold text-slate-800">
                      Weight
                    </label>
                    <select
                      id="wm-weight"
                      value={activeLayer.fontWeight ?? 'bold'}
                      onChange={(e) =>
                        onUpdateLayer(activeLayer.id, {
                          fontWeight: e.target.value as WatermarkWeight,
                        })
                      }
                      className="w-full rounded-xl border border-[#cfe2fb] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                    >
                      <option value="normal">Regular</option>
                      <option value="bold">Bold</option>
                      <option value="heavy">Heavy</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="wm-text" className="mb-1 block text-xs font-semibold text-slate-800">
                    Text
                  </label>
                  <input
                    id="wm-text"
                    dir="auto"
                    type="text"
                    autoComplete="off"
                    value={activeLayer.text}
                    onChange={(e) => onUpdateLayer(activeLayer.id, { text: e.target.value })}
                    placeholder="FOR VERIFICATION ONLY"
                    className="w-full rounded-xl border border-[#cfe2fb] bg-white px-2.5 py-1.5 text-sm text-slate-900"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="min-w-0">
                    <label htmlFor="wm-recipient" className="mb-1 block text-xs font-semibold text-slate-800">
                      Recipient
                    </label>
                    <input
                      id="wm-recipient"
                      dir="auto"
                      type="text"
                      autoComplete="off"
                      value={activeLayer.recipient}
                      onChange={(e) => onUpdateLayer(activeLayer.id, { recipient: e.target.value })}
                      placeholder="Optional…"
                      className="w-full rounded-xl border border-[#cfe2fb] bg-white px-2.5 py-1.5 text-sm text-slate-900"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="mb-1 flex items-center justify-between">
                      <label htmlFor="wm-date" className="text-xs font-semibold text-slate-800">
                        Date
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-600">
                        <input
                          type="checkbox"
                          checked={activeLayer.includeDate}
                          onChange={(e) =>
                            onUpdateLayer(activeLayer.id, { includeDate: e.target.checked })
                          }
                          className="accent-[#1d76e8]"
                        />
                        Show
                      </label>
                    </div>
                    <input
                      id="wm-date"
                      type="text"
                      autoComplete="off"
                      disabled={!activeLayer.includeDate}
                      value={activeLayer.dateText}
                      onChange={(e) => onUpdateLayer(activeLayer.id, { dateText: e.target.value })}
                      className="w-full rounded-xl border border-[#cfe2fb] bg-white px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-semibold text-slate-800">Color</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {WATERMARK_COLORS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        aria-label={`Set color ${c.label}`}
                        onClick={() => onUpdateLayer(activeLayer.id, { color: c.value })}
                        style={{ backgroundColor: c.value }}
                        className={`h-6 w-6 cursor-pointer rounded-full border transition-transform hover:scale-110 ${
                          activeLayer.color.toLowerCase() === c.value
                            ? 'ring-2 ring-[#1d76e8] ring-offset-1'
                            : 'border-slate-300'
                        }`}
                      />
                    ))}
                    <label className="sr-only" htmlFor="wm-hex">
                      Custom color
                    </label>
                    <input
                      id="wm-hex"
                      type="color"
                      aria-label="Custom color"
                      value={activeLayer.color}
                      onChange={(e) => onUpdateLayer(activeLayer.id, { color: e.target.value })}
                      className="h-7 w-9 cursor-pointer rounded-lg border border-[#cfe2fb] bg-white p-0.5"
                    />
                  </div>
                </div>

                {/* Anchor placement when using Cross-line corner or Corner seal */}
                {((activeLayer.style === 'palang' && activeLayer.palangSpan === 'corner') ||
                  activeLayer.style === 'stamp') && (
                  <div>
                    <span className="mb-1.5 block text-xs font-semibold text-slate-800">
                      Position
                    </span>
                    <div className="grid grid-cols-5 gap-1">
                      {ANCHORS.map((anc) => {
                        const fallbackAnchor = activeLayer.style === 'stamp' ? 'br' : 'tl';
                        const isActive = (activeLayer.cornerAnchor ?? fallbackAnchor) === anc.id;
                        return (
                          <button
                            key={anc.id}
                            type="button"
                            onClick={() => onUpdateLayer(activeLayer.id, { cornerAnchor: anc.id })}
                            className={`cursor-pointer rounded-lg border py-1 text-[10px] font-bold transition-colors ${
                              isActive
                                ? 'border-slate-900 bg-[#55abff] text-slate-950'
                                : 'border-[#cfe2fb] bg-white text-slate-600 hover:bg-[#eef5ff]'
                            }`}
                          >
                            {anc.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-2.5">
                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <label htmlFor="wm-opacity" className="font-semibold text-slate-800">
                        Opacity
                      </label>
                      <span className="font-mono-num text-slate-600">
                        {Math.round(activeLayer.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      id="wm-opacity"
                      type="range"
                      min={5}
                      max={90}
                      value={Math.round(activeLayer.opacity * 100)}
                      onChange={(e) =>
                        onUpdateLayer(activeLayer.id, { opacity: Number(e.target.value) / 100 })
                      }
                      className="w-full cursor-pointer accent-[#1d76e8]"
                    />
                    {activeLayer.opacity > 0.65 && (
                      <p className="mt-1 flex items-center gap-1.5 rounded-lg bg-amber-50 px-2 py-1 text-[11px] text-amber-900">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        High opacity can hide document text.
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="mb-1 flex justify-between text-xs">
                        <label htmlFor="wm-size" className="font-semibold text-slate-800">
                          Size
                        </label>
                        <span className="font-mono-num text-slate-600">{activeLayer.fontSize}</span>
                      </div>
                      <input
                        id="wm-size"
                        type="range"
                        min={10}
                        max={60}
                        value={activeLayer.fontSize}
                        onChange={(e) =>
                          onUpdateLayer(activeLayer.id, { fontSize: Number(e.target.value) })
                        }
                        className="w-full cursor-pointer accent-[#1d76e8]"
                      />
                    </div>

                    <div>
                      <div className="mb-1 flex justify-between text-xs">
                        <label htmlFor="wm-angle" className="font-semibold text-slate-800">
                          Angle
                        </label>
                        <span className="font-mono-num text-slate-600">{activeLayer.angle}°</span>
                      </div>
                      <input
                        id="wm-angle"
                        type="range"
                        min={-90}
                        max={90}
                        value={activeLayer.angle}
                        onChange={(e) =>
                          onUpdateLayer(activeLayer.id, { angle: Number(e.target.value) })
                        }
                        className="w-full cursor-pointer accent-[#1d76e8]"
                      />
                    </div>
                  </div>

                  {activeLayer.style === 'tiled' && (
                    <div>
                      <div className="mb-1 flex justify-between text-xs">
                        <label htmlFor="wm-spacing" className="font-semibold text-slate-800">
                          Spacing
                        </label>
                        <span className="font-mono-num text-slate-600">
                          {activeLayer.spacing.toFixed(1)}×
                        </span>
                      </div>
                      <input
                        id="wm-spacing"
                        type="range"
                        min={11}
                        max={35}
                        value={Math.round(activeLayer.spacing * 10)}
                        onChange={(e) =>
                          onUpdateLayer(activeLayer.id, { spacing: Number(e.target.value) / 10 })
                        }
                        className="w-full cursor-pointer accent-[#1d76e8]"
                      />
                    </div>
                  )}

                  {(activeLayer.style === 'palang' || activeLayer.style === 'stamp') && (
                    <div className="space-y-2 rounded-xl border border-[#cfe2fb] bg-[#f7faff] p-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-800">
                          <input
                            type="checkbox"
                            checked={activeLayer.showRails !== false}
                            onChange={(e) =>
                              onUpdateLayer(activeLayer.id, { showRails: e.target.checked })
                            }
                            className="accent-[#1d76e8]"
                          />
                          {activeLayer.style === 'stamp' ? 'Box border' : 'Parallel lines'}
                        </label>

                        {activeLayer.style === 'palang' && (
                          <div className="inline-flex rounded-lg border border-[#cfe2fb] bg-white p-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateLayer(activeLayer.id, { palangSpan: 'corner' })
                              }
                              className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                activeLayer.palangSpan === 'corner'
                                  ? 'bg-[#55abff] text-slate-950'
                                  : 'text-slate-600'
                              }`}
                            >
                              Corner
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateLayer(activeLayer.id, { palangSpan: 'full' })}
                              className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                activeLayer.palangSpan === 'full'
                                  ? 'bg-[#55abff] text-slate-950'
                                  : 'text-slate-600'
                              }`}
                            >
                              Full sheet
                            </button>
                          </div>
                        )}
                      </div>

                      {activeLayer.showRails !== false && (
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <div className="mb-1 flex justify-between text-[11px]">
                              <label htmlFor="wm-rail-width" className="font-semibold text-slate-700">
                                Stroke
                              </label>
                              <span className="font-mono-num text-slate-600">
                                {activeLayer.lineWidth} px
                              </span>
                            </div>
                            <input
                              id="wm-rail-width"
                              type="range"
                              min={1}
                              max={12}
                              step={0.5}
                              value={activeLayer.lineWidth}
                              onChange={(e) =>
                                onUpdateLayer(activeLayer.id, {
                                  lineWidth: Number(e.target.value),
                                })
                              }
                              className="w-full cursor-pointer accent-[#1d76e8]"
                            />
                          </div>

                          {activeLayer.style === 'palang' && (
                            <div>
                              <div className="mb-1 flex justify-between text-[11px]">
                                <label htmlFor="wm-rail-gap" className="font-semibold text-slate-700">
                                  Line gap
                                </label>
                                <span className="font-mono-num text-slate-600">
                                  {activeLayer.bandGap}
                                </span>
                              </div>
                              <input
                                id="wm-rail-gap"
                                type="range"
                                min={28}
                                max={150}
                                value={activeLayer.bandGap}
                                onChange={(e) =>
                                  onUpdateLayer(activeLayer.id, { bandGap: Number(e.target.value) })
                                }
                                className="w-full cursor-pointer accent-[#1d76e8]"
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'redact' && (
          <div className="space-y-4">
            <div>
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Orient & Crop
              </span>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => onRotatePage(-90)}
                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#cfe2fb] bg-white px-2 py-2 text-xs font-semibold text-slate-800 hover:bg-[#eef5ff]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  -90°
                </button>
                <button
                  type="button"
                  onClick={() => onRotatePage(90)}
                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#cfe2fb] bg-white px-2 py-2 text-xs font-semibold text-slate-800 hover:bg-[#eef5ff]"
                >
                  <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  +90°
                </button>
                <button
                  type="button"
                  onClick={() => onToolModeChange(toolMode === 'crop' ? 'redact' : 'crop')}
                  className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-bold transition-colors ${
                    toolMode === 'crop'
                      ? 'border-slate-900 bg-[#55abff] text-slate-950'
                      : 'border-[#cfe2fb] bg-white text-slate-800 hover:bg-[#eef5ff]'
                  }`}
                >
                  <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                  Crop
                </button>
              </div>
            </div>

            <div className="border-t border-[#e2edfc] pt-3">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Blackout Tool
                </span>
                <button
                  type="button"
                  onClick={() => onToolModeChange(toolMode === 'redact' ? 'preview' : 'redact')}
                  className={`cursor-pointer rounded-lg px-2.5 py-0.5 text-[11px] font-bold ${
                    toolMode === 'redact'
                      ? 'bg-[#55abff] text-slate-950'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {toolMode === 'redact' ? 'Drawing on' : 'Enable draw'}
                </button>
              </div>

              <div className="space-y-1.5">
                {(
                  [
                    { id: 'solid-black', title: 'Solid black', desc: 'Flattened mask for sensitive digits' },
                    { id: 'solid-white', title: 'Solid white', desc: 'Clean whiteout cover' },
                    { id: 'pixelate', title: 'Pixelate', desc: 'Coarse mosaic blocks' },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.id}
                    className={`flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 transition-colors ${
                      activeRedactionMode === item.id
                        ? 'border-[#1d76e8] bg-[#eef6ff]'
                        : 'border-[#dcebfa] hover:bg-[#f7faff]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="redaction-mode"
                      checked={activeRedactionMode === item.id}
                      onChange={() => {
                        onRedactionModeChange(item.id);
                        onToolModeChange('redact');
                      }}
                      className="mt-0.5 accent-[#1d76e8]"
                    />
                    <div>
                      <div className="text-xs font-bold text-slate-900">{item.title}</div>
                      <div className="text-[11px] text-slate-500">{item.desc}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {activePage && (
              <div className="flex items-center justify-between rounded-xl bg-[#f7faff] px-3 py-2 text-xs">
                <span className="font-mono-num font-semibold text-slate-700">
                  {formatBoxCount(activePage.redactions.length)}
                </span>
                {activePage.redactions.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearPageRedactions}
                    className="cursor-pointer font-semibold text-red-600 hover:underline"
                  >
                    Clear page
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'export' && (
          <div className="space-y-4">
            <div>
              <label htmlFor="export-name" className="mb-1 block text-xs font-semibold text-slate-800">
                File name
              </label>
              <input
                id="export-name"
                dir="auto"
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={baseFilename}
                onChange={(e) => onBaseFilenameChange(e.target.value)}
                placeholder="readydoc-pack…"
                className="w-full rounded-xl border border-[#cfe2fb] bg-white px-2.5 py-1.5 text-sm text-slate-900"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Format
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'pdf', label: 'Combined PDF', note: 'Multi-page doc' },
                    { id: 'jpg', label: 'JPG', note: pageCount > 1 ? 'First page' : 'Compact image' },
                    { id: 'png', label: 'PNG', note: 'Lossless sharp' },
                    { id: 'zip', label: 'ZIP', note: `All ${pageCount} pages` },
                  ] as const
                ).map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => onExportFormatChange(fmt.id)}
                    className={`cursor-pointer rounded-xl border p-2 text-left transition-colors ${
                      exportFormat === fmt.id
                        ? 'border-[#1d76e8] bg-[#eef6ff] ring-1 ring-[#55abff]'
                        : 'border-[#dcebfa] hover:bg-[#f7faff]'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">{fmt.label}</div>
                    <div className="text-[10px] text-slate-500">{fmt.note}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Max Size
              </span>
              <div className="flex flex-wrap gap-1.5">
                {SIZE_TARGETS.map((target) => {
                  const selected = targetBytes === target.maxBytes && customTargetKb === '';
                  return (
                    <button
                      key={target.label}
                      type="button"
                      onClick={() => {
                        onCustomTargetKbChange('');
                        onTargetBytesChange(target.maxBytes);
                      }}
                      className={`font-mono-num cursor-pointer rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                        selected
                          ? 'border-slate-900 bg-[#55abff] text-slate-950'
                          : 'border-[#cfe2fb] bg-white text-slate-700 hover:bg-[#eef5ff]'
                      }`}
                    >
                      {target.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-2.5 flex items-center gap-2">
                <label htmlFor="custom-kb" className="text-xs font-medium text-slate-600">
                  Custom KB:
                </label>
                <input
                  id="custom-kb"
                  type="number"
                  inputMode="numeric"
                  min={50}
                  max={50000}
                  value={customTargetKb}
                  onChange={(e) => {
                    const val = e.target.value;
                    onCustomTargetKbChange(val);
                    const kb = Number(val);
                    onTargetBytesChange(Number.isFinite(kb) && kb >= 50 ? kb * 1024 : null);
                  }}
                  placeholder="850"
                  className="font-mono-num w-24 rounded-xl border border-[#cfe2fb] px-2 py-1 text-xs text-slate-900"
                />
              </div>

              {exportFormat === 'png' && targetBytes !== null && (
                <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                  Size limits re-encode pages as optimized JPEG.
                </p>
              )}
            </div>

            <div aria-live="polite" className="space-y-2">
              {exportProgress && (
                <div className="rounded-xl border border-[#93c5fd] bg-[#eef6ff] px-3 py-2 text-xs font-semibold text-[#1d76e8]">
                  {exportProgress}
                </div>
              )}

              {lastExportSummary && (
                <div className="rd-receipt-in rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-950">
                  <div dir="auto" className="break-all font-bold">
                    {lastExportSummary.filename}
                  </div>
                  <div className="font-mono-num mt-0.5 text-[11px]">
                    {formatBytes(lastExportSummary.totalBytes)} · Flattened locally · 0 B sent
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={exporting}
              onClick={onExport}
              className="pop-pill-btn flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#55abff] px-4 py-3 text-sm font-bold text-slate-950 hover:bg-[#70b9ff] disabled:opacity-60"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {exporting ? 'Creating file…' : `Download ${exportFormat.toUpperCase()}`}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
