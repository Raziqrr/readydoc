import { AlertTriangle, Copy, Download, Eye, EyeOff, Plus, RotateCcw, RotateCw, Crop, ShieldAlert, Trash2 } from 'lucide-react';
import type {
  DocumentPage,
  ExportFormat,
  RedactionMode,
  WatermarkLayer,
  WatermarkStyle,
} from '../lib/types';
import { SIZE_TARGETS, WATERMARK_COLORS, WATERMARK_PRESETS } from '../lib/presets';
import type { StageToolMode } from './StageCanvas';

export type InspectorTab = 'watermark' | 'redact' | 'export';

interface InspectorPanelProps {
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  layers: WatermarkLayer[];
  activeLayerId: string | null;
  onSelectLayer: (id: string) => void;
  onApplyPreset: (presetId: string) => void;
  onAddLayer: () => void;
  onDuplicateLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onUpdateLayer: (id: string, patch: Partial<WatermarkLayer>) => void;
  activePage: DocumentPage | null;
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
  pageCount: number;
}

const STYLE_LABELS: Record<WatermarkStyle, string> = {
  palang: 'Palang //',
  tiled: 'Tiled Grid',
  diagonal: 'Diagonal Banner',
  stamp: 'Corner Stamp',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function InspectorPanel(props: InspectorPanelProps) {
  const {
    activeTab,
    onTabChange,
    layers,
    activeLayerId,
    onSelectLayer,
    onApplyPreset,
    onAddLayer,
    onDuplicateLayer,
    onDeleteLayer,
    onUpdateLayer,
    activePage,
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
    pageCount,
  } = props;

  const activeLayer = layers.find((l) => l.id === activeLayerId) ?? layers[0] ?? null;

  return (
    <aside
      aria-label="Document controls"
      className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-xs"
    >
      {/* Tabs */}
      <div role="tablist" aria-label="Editor tools" className="grid grid-cols-3 border-b border-slate-200 bg-slate-50/70 p-1">
        {(
          [
            { id: 'watermark', label: 'Watermark' },
            { id: 'redact', label: 'Redact & Prep' },
            { id: 'export', label: 'Size & Export' },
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
              className={`rounded-lg px-2 py-2 text-xs font-semibold transition-colors ${
                selected
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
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
            <div>
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Quick Presets
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {WATERMARK_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onApplyPreset(preset.id)}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-2 text-left transition-colors hover:border-blue-400 hover:bg-blue-50/40"
                  >
                    <div className="text-xs font-semibold text-slate-900">{preset.name}</div>
                    <div className="mt-0.5 text-[10px] text-slate-500">{preset.badge}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Layers ({layers.length})
                </span>
                <button
                  type="button"
                  onClick={onAddLayer}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  Add Layer
                </button>
              </div>

              <div className="space-y-1.5">
                {layers.map((layer) => {
                  const isSelected = activeLayer?.id === layer.id;
                  return (
                    <div
                      key={layer.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
                        isSelected
                          ? 'border-blue-600 bg-blue-50/50'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectLayer(layer.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate text-xs font-semibold text-slate-900">
                          {STYLE_LABELS[layer.style]} · {layer.text || 'Watermark'}
                        </div>
                        <div className="tabular-nums text-[10px] text-slate-500">
                          {Math.round(layer.opacity * 100)}% opacity · {layer.angle}°
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onUpdateLayer(layer.id, { enabled: !layer.enabled })}
                          aria-label={layer.enabled ? 'Hide layer' : 'Show layer'}
                          className={`rounded p-1 transition-colors ${
                            layer.enabled ? 'text-emerald-700 hover:bg-emerald-100' : 'text-slate-400 hover:bg-slate-100'
                          }`}
                        >
                          {layer.enabled ? <Eye className="h-3.5 w-3.5" aria-hidden="true" /> : <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateLayer(layer.id)}
                          aria-label="Duplicate layer"
                          className="rounded p-1 text-slate-600 transition-colors hover:bg-slate-100"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        {layers.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteLayer(layer.id)}
                            aria-label="Delete layer"
                            className="rounded p-1 text-slate-500 transition-colors hover:bg-red-100 hover:text-red-700"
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
              <div className="space-y-3 border-t border-slate-200 pt-3">
                <div>
                  <label htmlFor="wm-style" className="mb-1 block text-xs font-medium text-slate-700">
                    Layer Style
                  </label>
                  <select
                    id="wm-style"
                    value={activeLayer.style}
                    onChange={(e) =>
                      onUpdateLayer(activeLayer.id, { style: e.target.value as WatermarkStyle })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                  >
                    <option value="palang">Palang (// Parallel Rails)</option>
                    <option value="tiled">Tiled Diagonal Grid (Anti-Crop)</option>
                    <option value="diagonal">Single Diagonal Banner</option>
                    <option value="stamp">Corner Metadata Stamp</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="wm-text" className="mb-1 block text-xs font-medium text-slate-700">
                    Purpose Text
                  </label>
                  <input
                    id="wm-text"
                    type="text"
                    autoComplete="off"
                    value={activeLayer.text}
                    onChange={(e) => onUpdateLayer(activeLayer.id, { text: e.target.value })}
                    placeholder="FOR VERIFICATION ONLY…"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="wm-recipient" className="mb-1 block text-xs font-medium text-slate-700">
                      Recipient (Optional)
                    </label>
                    <input
                      id="wm-recipient"
                      type="text"
                      autoComplete="off"
                      value={activeLayer.recipient}
                      onChange={(e) => onUpdateLayer(activeLayer.id, { recipient: e.target.value })}
                      placeholder="Bank / Landlord…"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label htmlFor="wm-date" className="text-xs font-medium text-slate-700">
                        Date Stamp
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-600">
                        <input
                          type="checkbox"
                          checked={activeLayer.includeDate}
                          onChange={(e) =>
                            onUpdateLayer(activeLayer.id, { includeDate: e.target.checked })
                          }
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
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <span className="mb-1 block text-xs font-medium text-slate-700">Color</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {WATERMARK_COLORS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        aria-label={`Set color ${c.label}`}
                        onClick={() => onUpdateLayer(activeLayer.id, { color: c.value })}
                        style={{ backgroundColor: c.value }}
                        className={`h-6 w-6 rounded-full border transition-transform hover:scale-110 ${
                          activeLayer.color.toLowerCase() === c.value
                            ? 'ring-2 ring-blue-600 ring-offset-1'
                            : 'border-slate-300'
                        }`}
                      />
                    ))}
                    <label className="sr-only" htmlFor="wm-hex">
                      Custom hex color
                    </label>
                    <input
                      id="wm-hex"
                      type="color"
                      aria-label="Pick custom watermark color"
                      value={activeLayer.color}
                      onChange={(e) => onUpdateLayer(activeLayer.id, { color: e.target.value })}
                      className="h-7 w-9 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                    />
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <label htmlFor="wm-opacity" className="font-medium text-slate-700">
                        Opacity
                      </label>
                      <span className="tabular-nums text-slate-600">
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
                      className="w-full"
                    />
                    {activeLayer.opacity > 0.65 && (
                      <p className="mt-1 flex items-center gap-1 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        High opacity may obscure ID numbers or facial details.
                      </p>
                    )}
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <label htmlFor="wm-size" className="font-medium text-slate-700">
                        Text Size
                      </label>
                      <span className="tabular-nums text-slate-600">{activeLayer.fontSize}</span>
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
                      className="w-full"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <label htmlFor="wm-angle" className="font-medium text-slate-700">
                        Angle
                      </label>
                      <span className="tabular-nums text-slate-600">{activeLayer.angle}°</span>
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
                      className="w-full"
                    />
                  </div>

                  {activeLayer.style === 'tiled' && (
                    <div>
                      <div className="mb-1 flex justify-between text-xs">
                        <label htmlFor="wm-spacing" className="font-medium text-slate-700">
                          Grid Spacing
                        </label>
                        <span className="tabular-nums text-slate-600">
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
                        className="w-full"
                      />
                    </div>
                  )}

                  {activeLayer.style === 'palang' && (
                    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700">Palang Placement</span>
                        <div className="inline-flex rounded border border-slate-300 bg-white p-0.5">
                          <button
                            type="button"
                            onClick={() => onUpdateLayer(activeLayer.id, { palangSpan: 'corner' })}
                            className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                              activeLayer.palangSpan === 'corner'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600'
                            }`}
                          >
                            Corner
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateLayer(activeLayer.id, { palangSpan: 'full' })}
                            className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                              activeLayer.palangSpan === 'full'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600'
                            }`}
                          >
                            Full Cross
                          </button>
                        </div>
                      </div>

                      <div>
                        <div className="mb-1 flex justify-between text-xs">
                          <label htmlFor="wm-rail-width" className="font-medium text-slate-700">
                            Line Thickness
                          </label>
                          <span className="tabular-nums text-slate-600">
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
                            onUpdateLayer(activeLayer.id, { lineWidth: Number(e.target.value) })
                          }
                          className="w-full"
                        />
                      </div>

                      <div>
                        <div className="mb-1 flex justify-between text-xs">
                          <label htmlFor="wm-rail-gap" className="font-medium text-slate-700">
                            Rail Gap
                          </label>
                          <span className="tabular-nums text-slate-600">{activeLayer.bandGap}</span>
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
                          className="w-full"
                        />
                      </div>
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
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Page Orientation & Crop
              </span>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => onRotatePage(-90)}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  -90°
                </button>
                <button
                  type="button"
                  onClick={() => onRotatePage(90)}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50"
                >
                  <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  +90°
                </button>
                <button
                  type="button"
                  onClick={() => onToolModeChange(toolMode === 'crop' ? 'redact' : 'crop')}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-2 text-xs font-medium transition-colors ${
                    toolMode === 'crop'
                      ? 'border-emerald-700 bg-emerald-700 text-white'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                  Crop
                </button>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-3">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Redaction Mask Style
                </span>
                <button
                  type="button"
                  onClick={() => onToolModeChange(toolMode === 'redact' ? 'preview' : 'redact')}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                    toolMode === 'redact'
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {toolMode === 'redact' ? 'Drawing Active' : 'Enable Draw'}
                </button>
              </div>

              <div className="space-y-1.5">
                {(
                  [
                    {
                      id: 'solid-black',
                      title: 'Solid Black (Safest)',
                      desc: 'Recommended for ID numbers and account digits.',
                    },
                    {
                      id: 'solid-white',
                      title: 'Solid White',
                      desc: 'Clean whiteout mask for light forms.',
                    },
                    {
                      id: 'pixelate',
                      title: 'Pixelate Block',
                      desc: 'Coarse block mask; use Solid Black for small digits.',
                    },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.id}
                    className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2 transition-colors ${
                      activeRedactionMode === item.id
                        ? 'border-blue-600 bg-blue-50/50'
                        : 'border-slate-200 hover:bg-slate-50'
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
                      className="mt-0.5"
                    />
                    <div>
                      <div className="text-xs font-semibold text-slate-900">{item.title}</div>
                      <div className="text-[11px] text-slate-500">{item.desc}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {activePage && (
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                <span className="tabular-nums text-slate-700">
                  Boxes on this page: <strong>{activePage.redactions.length}</strong>
                </span>
                {activePage.redactions.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearPageRedactions}
                    className="font-medium text-red-700 hover:underline"
                  >
                    Clear Page
                  </button>
                )}
              </div>
            )}

            <p className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-[11px] text-emerald-900">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Export rasterizes every page into flat pixels so hidden text cannot be copied out.
            </p>
          </div>
        )}

        {activeTab === 'export' && (
          <div className="space-y-4">
            <div>
              <label htmlFor="export-name" className="mb-1 block text-xs font-medium text-slate-700">
                Output File Name
              </label>
              <input
                id="export-name"
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={baseFilename}
                onChange={(e) => onBaseFilenameChange(e.target.value)}
                placeholder="readydoc-pack…"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Export Format
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'pdf', label: 'Combined PDF', note: 'Best for portals' },
                    { id: 'jpg', label: 'JPG Image', note: pageCount > 1 ? 'First page' : 'Smallest image' },
                    { id: 'png', label: 'PNG Image', note: 'Lossless text' },
                    { id: 'zip', label: 'ZIP Archive', note: `All ${pageCount} pages` },
                  ] as const
                ).map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => onExportFormatChange(fmt.id)}
                    className={`rounded-lg border p-2 text-left transition-colors ${
                      exportFormat === fmt.id
                        ? 'border-blue-700 bg-blue-50/60 ring-1 ring-blue-700'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900">{fmt.label}</div>
                    <div className="text-[10px] text-slate-500">{fmt.note}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                Portal File Size Target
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
                      className={`tabular-nums rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        selected
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {target.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-2 flex items-center gap-2">
                <label htmlFor="custom-kb" className="text-xs text-slate-600">
                  Custom max KB:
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
                  placeholder="e.g. 850…"
                  className="tabular-nums w-28 rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-900"
                />
              </div>

              {exportFormat === 'png' && targetBytes !== null && (
                <p className="mt-2 rounded bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                  Target-size limits re-encode pages as optimized JPEG to meet your byte cap cleanly.
                </p>
              )}
            </div>

            <div aria-live="polite" className="space-y-2">
              {exportProgress && (
                <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-medium text-blue-900">
                  {exportProgress}
                </p>
              )}

              {lastExportSummary && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                  <div className="font-semibold">Downloaded {lastExportSummary.filename}</div>
                  <div className="tabular-nums mt-0.5">
                    Final size: <strong>{formatBytes(lastExportSummary.totalBytes)}</strong> · EXIF
                    stripped · 0 bytes uploaded
                  </div>
                  {lastExportSummary.lowRes && (
                    <div className="mt-1 text-amber-800">
                      Resolution stepped down to satisfy your file size or device memory limit.
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={exporting}
              onClick={onExport}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-800 disabled:opacity-60"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {exporting ? 'Exporting…' : `Download ${exportFormat.toUpperCase()}`}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
