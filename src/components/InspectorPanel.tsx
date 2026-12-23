import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Asterisk,
  Briefcase,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  Copy,
  Crop,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileImage,
  FileText,
  FolderArchive,
  Grid2x2,
  Grid3x3,
  Grip,
  HardDrive,
  Hash,
  Home,
  Image,
  Landmark,
  Layers,
  LayoutGrid,
  Link2,
  Lock,
  Maximize2,
  Move,
  Palette,
  Pipette,
  Plus,
  RectangleHorizontal,
  RotateCcw,
  RotateCw,
  Rows3,
  ScanSearch,
  Search,
  ShieldCheck,
  Slash,
  SlidersHorizontal,
  Sparkles,
  Square,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import { layerPageNumbers } from '../lib/compositor';
import { buildWatermarkShareUrl } from '../lib/urlPresets';
import {
  buildMaskStarsPatch,
  getBoxListVisual,
  getUniformSelectionAttr,
  getUniformSelectionMode,
  isSolidColorMode,
  resolveColorSelectionPatch,
  resolveSolidColorMode,
} from '../lib/redact/fill';
import type {
  BlurVariant,
  DocumentPage,
  ExportFormat,
  ExportMode,
  ExportVerificationReport,
  MaskChar,
  NormalizedRect,
  PatternVariant,
  PerFileExportSummary,
  RedactionBox,
  RedactionMode,
  WatermarkLayer,
  WatermarkStyle,
  WatermarkWeight,
} from '../lib/types';
import type { ProjectedPiiSuggestion } from '../lib/pii/projection';
import type { PiiPageScanResult } from '../lib/pii/types';
import { getDefaultWatermarkPos, WATERMARK_COLORS, WATERMARK_TYPES } from '../lib/presets';
import {
  CROP_ASPECT_PRESETS,
  sanitizeFilename,
  type CropAspectPreset,
} from '../lib/geometry';
import { AnchorMatrixPicker } from './AnchorMatrixPicker';
import { PRE_EXPORT_COPY } from '../lib/preExportCopy';
import { focusIfLost } from './focus';
import type { StageToolMode } from './StageCanvas';
import PreExportCheckPanel, { isExportPaused, type PreExportCheckControls } from './PreExportCheckPanel';

export type InspectorTab = 'watermark' | 'redact' | 'export';

export interface ExportReceiptSummary {
  filename: string;
  fileCount: number;
  totalBytes: number;
  targetBytes: number | null;
  lowRes: boolean;
  unverifiedOverride?: boolean;
  /** Set when the user exported past the leak check: how many secrets it found readable (0: it never finished). */
  readableSecrets?: number;
  /** The document changed after this file was made. */
  outdated?: boolean;
  verification?: ExportVerificationReport;
  files: Array<{ filename: string; blob: Blob }>;
  perFileSummaries?: PerFileExportSummary[];
}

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
  toolMode: StageToolMode;
  onToolModeChange: (mode: StageToolMode) => void;
  activeRedactionMode: RedactionMode;
  onRedactionModeChange: (mode: RedactionMode) => void;
  activeRedactionColor: string;
  onRedactionColorChange: (color: string) => void;
  activeBlurBlockSize: number;
  onBlurBlockSizeChange: (blockSize: number) => void;
  activeBlurVariant: BlurVariant;
  onBlurVariantChange: (variant: BlurVariant) => void;
  activePatternVariant: PatternVariant;
  onPatternVariantChange: (variant: PatternVariant) => void;
  activeMaskChar: MaskChar;
  onMaskCharChange: (char: MaskChar) => void;
  eyedropperActive: boolean;
  onEyedropperActiveChange: (active: boolean) => void;
  selectedRedactionIds: string[];
  onSelectRedactions: (ids: string[]) => void;
  onUpdateRedactions: (ids: string[], patch: Partial<RedactionBox>) => void;
  onDeleteRedactions: (ids: string[]) => void;
  onRotatePage: (delta: 90 | -90) => void;
  onClearPageRedactions: () => void;
  cropRect: NormalizedRect | null;
  cropDims: { width: number; height: number } | null;
  estimatedCropBytes?: number | null;
  cropAspectPreset?: CropAspectPreset;
  onCropAspectPresetChange?: (preset: CropAspectPreset) => void;
  onApplyCrop: (crop: NormalizedRect | null) => void;
  onResetCrop?: () => void;
  onExitCrop?: () => void;
  onCancelCrop: () => void;
  exportFormat: Exclude<ExportFormat, 'zip'>;
  onExportFormatChange: (fmt: Exclude<ExportFormat, 'zip'>) => void;
  exportMode?: ExportMode;
  onExportModeChange?: (mode: ExportMode) => void;
  uniqueSourceCount?: number;
  bundleZip: boolean;
  onBundleZipChange: (bundle: boolean) => void;
  targetBytes: number | null;
  onTargetBytesChange: (bytes: number | null) => void;
  baseFilename: string;
  onBaseFilenameChange: (val: string) => void;
  exporting: boolean;
  exportProgress: string | null;
  exportStep?: { current: number; total: number } | null;
  lastExportSummary: ExportReceiptSummary | null;
  pendingBlockedExport?: {
    filename: string;
    reason: string;
  } | null;
  pdfPasswordEnabled?: boolean;
  onPdfPasswordEnabledChange?: (enabled: boolean) => void;
  pdfPassword?: string;
  onPdfPasswordChange?: (password: string) => void;
  onDownloadAnyway?: () => void;
  onDismissBlockedExport?: () => void;
  onDownloadExportFile?: (file: { filename: string; blob: Blob }) => void;
  onSaveExportAsZip?: () => void;
  onPrepareAnotherCopy?: () => void;
  onExport: () => void;
  piiScanResult: PiiPageScanResult | null;
  piiSuggestions: ProjectedPiiSuggestion[];
  piiScanning: boolean;
  /** Finds of this page the user ignored and could still bring back. */
  ignoredPiiCount: number;
  onScanPii: () => void;
  onApplyPiiSuggestion: (suggestion: ProjectedPiiSuggestion) => void;
  onApplyAllPii: () => void;
  onKeywordRedactAll?: (query: string) => Promise<{ boxCount: number; pageCount: number }>;
  onIgnorePii: (id: string) => void;
  onShowIgnoredPii: () => void;
  leakNotice?: string | null;
  preExportCheck?: PreExportCheckControls;
}

const STYLE_LABELS: Record<WatermarkStyle, string> = {
  palang: 'Cross-line',
  tiled: 'Tiled grid',
  diagonal: 'Diagonal banner',
  stamp: 'Corner seal',
};

const BOX_COLORS = [
  { label: 'Black', value: '#000000' },
  { label: 'White', value: '#ffffff' },
  { label: 'Slate', value: '#475569' },
  { label: 'Navy', value: '#1e3a8a' },
];

const QUICK_KB_STEPS = [
  { label: '500 KB', bytes: 500_000 },
  { label: '1 MB', bytes: 1_000_000 },
  { label: '2 MB', bytes: 2_000_000 },
  { label: '5 MB', bytes: 5_000_000 },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function SectionHeading({
  icon: Icon,
  title,
}: {
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  title: string;
}) {
  return (
    <div className="flex items-center gap-1.5 pb-1.5">
      <Icon className="h-3.5 w-3.5 text-[#155ec2]" aria-hidden={true} />
      <h3 className="text-[13px] font-semibold tracking-tight text-slate-950">{title}</h3>
    </div>
  );
}

function ModuleCard({
  title,
  icon: Icon,
  badge,
  topBorder = true,
  open,
  onToggle,
  children,
}: {
  title: string;
  icon?: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  badge?: string;
  topBorder?: boolean;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const panelId = useId();
  return (
    <div className={topBorder ? 'border-t border-[#e2edfc] pt-2.5' : ''}>
      <h2 className="m-0 text-xs font-normal">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={panelId}
          className="flex w-full min-h-[34px] cursor-pointer items-center justify-between gap-2 py-1 text-left lg:min-h-0"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            {Icon && <Icon className="h-3.5 w-3.5 shrink-0 text-[#155ec2]" aria-hidden={true} />}
            <span className="font-display text-xs font-bold text-slate-900">{title}</span>
            {badge && (
              <span className="max-w-[140px] truncate rounded-lg bg-[#eef5ff] px-2 py-0.5 text-[10px] font-semibold text-[#155ec2]">
                {badge}
              </span>
            )}
          </div>
          {open ? (
            <ChevronUp className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
          )}
        </button>
      </h2>
      {open && (
        <div id={panelId} className="mt-2 space-y-2.5">
          {children}
        </div>
      )}
    </div>
  );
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
    toolMode,
    onToolModeChange,
    activeRedactionMode,
    onRedactionModeChange,
    activeRedactionColor,
    onRedactionColorChange,
    activeBlurBlockSize,
    onBlurBlockSizeChange,
    activeBlurVariant,
    onBlurVariantChange,
    activePatternVariant,
    onPatternVariantChange,
    activeMaskChar,
    onMaskCharChange,
    eyedropperActive,
    onEyedropperActiveChange,
    selectedRedactionIds,
    onSelectRedactions,
    onUpdateRedactions,
    onDeleteRedactions,
    onRotatePage,
    onClearPageRedactions,
    cropRect,
    cropDims,
    estimatedCropBytes = null,
    cropAspectPreset = 'free',
    onCropAspectPresetChange,
    onApplyCrop,
    onResetCrop,
    onExitCrop,
    onCancelCrop,
    exportFormat,
    onExportFormatChange,
    exportMode = 'combined',
    onExportModeChange,
    uniqueSourceCount = 1,
    bundleZip,
    onBundleZipChange,
    targetBytes,
    onTargetBytesChange,
    baseFilename,
    onBaseFilenameChange,
    exporting,
    exportProgress,
    exportStep = null,
    lastExportSummary,
    pendingBlockedExport = null,
    pdfPasswordEnabled = false,
    onPdfPasswordEnabledChange,
    pdfPassword = '',
    onPdfPasswordChange,
    onDownloadAnyway,
    onDismissBlockedExport,
    onDownloadExportFile,
    onSaveExportAsZip,
    onPrepareAnotherCopy,
    onExport,
    piiScanResult,
    piiSuggestions,
    piiScanning,
    ignoredPiiCount,
    onScanPii,
    onApplyPiiSuggestion,
    onApplyAllPii,
    onKeywordRedactAll,
    onIgnorePii,
    onShowIgnoredPii,
    leakNotice = null,
    preExportCheck,
  } = props;

  const [openModules, setOpenModules] = useState<Record<string, boolean>>({
    addLayer: true,
    scope: false,
    content: true,
    style: true,
    placement: true,
    rotateCrop: true,
    piiCheck: true,
    coverStyle: true,
    boxes: (activePage?.redactions.length ?? 0) > 0,
    fileName: true,
    format: true,
    fileSize: true,
  });
  const [showRecipientField, setShowRecipientField] = useState<boolean>(false);
  const [keywordQuery, setKeywordQuery] = useState<string>('');
  const [keywordSearching, setKeywordSearching] = useState<boolean>(false);
  const [keywordStatus, setKeywordStatus] = useState<string | null>(null);
  const prevBoxCountRef = useRef<number>(activePage?.redactions.length ?? 0);
  const lastBoxAnchorIdxRef = useRef<number | null>(null);

  useEffect(() => {
    const count = activePage?.redactions.length ?? 0;
    const prev = prevBoxCountRef.current;
    prevBoxCountRef.current = count;
    if (prev === 0 && count > 0) {
      setOpenModules((cur) => ({ ...cur, boxes: true }));
    } else if (count === 0) {
      setOpenModules((cur) => (cur.boxes ? { ...cur, boxes: false } : cur));
      lastBoxAnchorIdxRef.current = null;
    }
  }, [activePage?.redactions.length]);

  const toggleModule = (key: string) =>
    setOpenModules((prev) => ({ ...prev, [key]: !prev[key] }));

  const activeLayer = layers.find((l) => l.id === activeLayerId) ?? layers[0] ?? null;
  const pageCount = pages.length;
  const isPaused = preExportCheck !== undefined && isExportPaused(preExportCheck);
  const downloadButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasPausedRef = useRef(false);
  const scanButtonRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (isPaused) wasPausedRef.current = true;
    else if (wasPausedRef.current && !exporting) {
      wasPausedRef.current = false;
      focusIfLost(downloadButtonRef.current); // the button that settled the warning went away with it
    }
  }, [exporting, isPaused]);
  const receipt = isPaused ? null : lastExportSummary; // a warning is about the file to come, not the last one
  const activePageNumber = Math.max(
    1,
    activePage ? pages.findIndex((p) => p.id === activePage.id) + 1 : 1
  );

  const matchedRangeCount =
    activeLayer?.pageScope === 'selected'
      ? layerPageNumbers(activeLayer, pages).length
      : pageCount;

  const currentLimitKb = targetBytes !== null ? Math.round(targetBytes / 1000) : 1000;
  const [customKbText, setCustomKbText] = useState<string>(() => String(currentLimitKb));
  const [editingCustomKb, setEditingCustomKb] = useState<boolean>(false);
  const [showExportPassword, setShowExportPassword] = useState<boolean>(false);
  const [shareLinkState, setShareLinkState] = useState<'idle' | 'copied' | 'fallback'>('idle');
  const [shareLinkFallbackUrl, setShareLinkFallbackUrl] = useState<string>('');
  const shareTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setShareLinkState('idle');
    setShareLinkFallbackUrl('');
  }, [activeLayer?.id, activeLayer?.text, activeLayer?.recipient, activeLayer?.style]);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
    };
  }, []);

  async function handleCopyRequestLink() {
    if (!activeLayer || typeof window === 'undefined') return;
    const shareUrl = buildWatermarkShareUrl(`${window.location.origin}${window.location.pathname}`, {
      purpose: activeLayer.text,
      recipient: activeLayer.recipient,
      style: activeLayer.style,
    });
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(shareUrl);
      setShareLinkFallbackUrl('');
      setShareLinkState('copied');
      if (shareTimerRef.current !== null) window.clearTimeout(shareTimerRef.current);
      shareTimerRef.current = window.setTimeout(() => setShareLinkState('idle'), 2200);
    } catch {
      setShareLinkFallbackUrl(shareUrl);
      setShareLinkState('fallback');
    }
  }

  useEffect(() => {
    if (!editingCustomKb) {
      setCustomKbText(String(currentLimitKb));
    }
  }, [currentLimitKb, editingCustomKb]);
  const hasRecipient = showRecipientField || Boolean(activeLayer?.recipient.trim());

  const resolvedDefaultPos = activeLayer ? getDefaultWatermarkPos(activeLayer) : { x: 0.32, y: 0.3 };
  const activePosX = resolvedDefaultPos.x;
  const activePosY = resolvedDefaultPos.y;

  const outputFilenamePreview = (() => {
    const clean = sanitizeFilename(baseFilename);
    if ((exportFormat === 'jpg' || exportFormat === 'png') && pageCount > 1) {
      return bundleZip ? `${clean}.zip` : `${clean}-1..${pageCount}.${exportFormat}`;
    }
    return `${clean}.${exportFormat}`;
  })();

  const exportButtonLabel = exporting
    ? 'Creating…'
    : (exportFormat === 'jpg' || exportFormat === 'png') && pageCount > 1
      ? bundleZip
        ? 'Download ZIP'
        : `Download ${pageCount} ${exportFormat.toUpperCase()}s`
      : `Download ${exportFormat.toUpperCase()}`;

  return (
    <aside
      aria-label="Properties"
      className="pop-card flex min-w-0 flex-col overflow-hidden rounded-2xl lg:max-h-[calc(100vh-140px)]"
    >
      {/* Tabs with Icons — desktop only (mobile uses single MobileBottomDock) */}
      <div
        role="tablist"
        aria-label="Tools"
        className="hidden grid-cols-[1fr_1.24fr_0.88fr] gap-1 border-b border-[#dcebfa] bg-[#f4f9ff] p-1.5 lg:grid"
      >
        {(
          [
            { id: 'watermark', label: 'Watermark', icon: Layers, title: 'Watermark settings (W)' },
            { id: 'redact', label: 'Hide & Crop', icon: SquarePen, title: 'Hide details & crop (H / C)' },
            { id: 'export', label: 'Export', icon: Download, title: 'Export & file size options' },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              title={tab.title}
              onClick={() => {
                onTabChange(tab.id);
                if (tab.id === 'redact') {
                  onToolModeChange('redact');
                } else if (tab.id === 'watermark') {
                  onToolModeChange('preview');
                } else {
                  onToolModeChange('inspect');
                }
              }}
              className={`inline-flex cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl px-1.5 py-2 text-xs font-semibold transition-[background-color,color,border-color,box-shadow] ${
                selected
                  ? 'border border-slate-900 bg-[#55abff] text-slate-950 shadow-[0_2px_0_#0f172a]'
                  : 'text-slate-600 hover:bg-white hover:text-slate-950'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div className="sky-scrollbar space-y-3.5 p-4 pb-6 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">
        {toolMode === 'crop' && (
          <div className="space-y-3">
            <SectionHeading icon={Crop} title="Crop Selection" />
            <div className="space-y-2 rounded-xl bg-[#f5f9ff] p-3 text-xs text-slate-700">
              {cropDims && (
                <div className="flex items-center justify-between font-semibold text-slate-900">
                  <span>Output size</span>
                  <span className="tabular-nums rounded-lg bg-white px-2 py-0.5 text-[#155ec2]">
                    {cropDims.width} × {cropDims.height} px
                  </span>
                </div>
              )}
              {estimatedCropBytes !== null && (
                <div className="flex items-center justify-between font-semibold text-slate-700">
                  <span>Est. page size</span>
                  <span
                    title="Approximate preview-scale size (excludes watermarks, redactions, and export compression)"
                    className="tabular-nums rounded-lg bg-white px-2 py-0.5 text-slate-900"
                  >
                    ~{Math.max(1, Math.round(estimatedCropBytes / 1024))} KB
                  </span>
                </div>
              )}
              {onCropAspectPresetChange && (
                <div className="space-y-1.5 pt-1">
                  <span className="text-[11px] font-semibold text-slate-700">Aspect ratio</span>
                  <div
                    role="group"
                    aria-label="Crop aspect ratio presets"
                    className="flex flex-wrap gap-1"
                  >
                    {CROP_ASPECT_PRESETS.map((preset) => {
                      const active = cropAspectPreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onCropAspectPresetChange(preset.id)}
                          className={`inline-flex min-h-[34px] cursor-pointer items-center justify-center rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors lg:min-h-[28px] lg:px-2 ${
                            active
                              ? 'border-slate-900 bg-[#55abff] text-slate-950 shadow-[0_1.5px_0_#0f172a]'
                              : 'border-[#cfe2fb] bg-white text-slate-700 hover:bg-[#eef5ff]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <p className="leading-relaxed text-slate-600">
                Drag corners or edges on the document to trim borders. Press Enter to apply, or Esc to cancel.
              </p>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  if (cropRect) onApplyCrop(cropRect);
                  if (onExitCrop) onExitCrop();
                  else onToolModeChange('redact');
                }}
                className="pop-pill-btn flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#55abff] px-3 py-2 text-xs font-bold text-slate-950 hover:bg-[#70b9ff]"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Apply crop
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (onResetCrop) onResetCrop();
                    else onApplyCrop(null);
                  }}
                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#cfe2fb] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-[#eef5ff]"
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset full page
                </button>
                <button
                  type="button"
                  onClick={() => onCancelCrop()}
                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#cfe2fb] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-[#eef5ff]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {toolMode !== 'crop' && activeTab === 'watermark' && (
          <>
            <ModuleCard
              title="Add Watermark Layer"
              icon={Layers}
              topBorder={false}
              badge={layers.length > 0 ? `${layers.length} active` : undefined}
              open={openModules.addLayer}
              onToggle={() => toggleModule('addLayer')}
            >
              <div className="grid grid-cols-1 gap-1.5 min-[360px]:grid-cols-2">
                {WATERMARK_TYPES.map((wt) => (
                  <button
                    key={wt.style}
                    type="button"
                    onClick={() => onAddLayerOfType(wt.style)}
                    className="flex min-h-[38px] cursor-pointer items-center justify-between rounded-xl border border-[#cfe2fb] bg-[#f7faff] px-2.5 py-2 text-left transition-[border-color,background-color,transform] hover:border-[#3898ff] hover:bg-[#eef6ff] active:translate-y-[1px] lg:min-h-0"
                  >
                    <span className="truncate text-xs font-bold text-slate-900">{wt.label}</span>
                    <Plus className="h-3.5 w-3.5 shrink-0 text-[#155ec2]" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </ModuleCard>

            <div className="space-y-1.5">
              {layers.map((layer) => {
                const isSelected = activeLayer?.id === layer.id;
                const scopeLabel =
                  layer.pageScope === 'selected'
                    ? layer.pageRange?.trim()
                      ? `Pg ${layer.pageRange}`
                      : `Pg ${layerPageNumbers(layer, pages).join(', ') || 'none'}`
                    : 'All';
                return (
                  <div
                    key={layer.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 transition-colors ${
                      isSelected
                        ? 'border-[#155ec2] bg-[#eef6ff] ring-1 ring-[#55abff]'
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
                      <div className="tabular-nums text-[10px] text-slate-500">
                        {scopeLabel} · {Math.round(layer.opacity * 100)}%
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => onUpdateLayer(layer.id, { enabled: !layer.enabled })}
                        aria-label={layer.enabled ? 'Hide layer' : 'Show layer'}
                        className={`inline-flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded-lg p-1 transition-colors lg:min-h-0 lg:min-w-0 ${
                          layer.enabled
                            ? 'text-[#155ec2] hover:bg-[#dcebfa]'
                            : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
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
                        className="inline-flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded-lg p-1 text-slate-600 transition-colors hover:bg-[#dcebfa] lg:min-h-0 lg:min-w-0"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteLayer(layer.id)}
                        aria-label="Delete layer"
                        className="inline-flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded-lg p-1 text-slate-500 transition-colors hover:bg-red-100 hover:text-red-700 lg:min-h-0 lg:min-w-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {layers.length === 0 && (
                <div className="rounded-xl border border-dashed border-[#cfe2fb] bg-[#f5f9ff] px-3 py-2.5 text-center text-[11px] font-medium text-slate-600">
                  No watermark layers active. Pick a style above to add one, or move to Hide &amp; Crop.
                </div>
              )}
            </div>

            {activeLayer && (
              <div className="space-y-2.5 pt-1">
                <ModuleCard
                  title="Pages"
                  badge={
                    activeLayer.pageScope === 'selected'
                      ? `${matchedRangeCount}/${pageCount} pg`
                      : 'All'
                  }
                  open={openModules.scope}
                  onToggle={() => toggleModule('scope')}
                >
                  <div className="flex gap-1 rounded-lg border border-[#dcebfa] bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateLayer(activeLayer.id, { pageScope: 'all', pageRange: '' })
                      }
                      className={`flex-1 cursor-pointer rounded-md py-1 text-xs font-bold transition-colors ${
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
                          pageRange: activeLayer.pageRange?.trim() || String(activePageNumber),
                        })
                      }
                      className={`flex-1 cursor-pointer rounded-md py-1 text-xs font-bold transition-colors ${
                        activeLayer.pageScope === 'selected'
                          ? 'bg-[#55abff] text-slate-950'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Custom range
                    </button>
                  </div>

                  {activeLayer.pageScope === 'selected' && (
                    <div className="space-y-2">
                      <input
                        type="text"
                        aria-label="Page range"
                        value={activeLayer.pageRange ?? ''}
                        onChange={(e) =>
                          onUpdateLayer(activeLayer.id, { pageRange: e.target.value })
                        }
                        placeholder={layerPageNumbers(activeLayer, pages).join(', ') || 'e.g. 1-3, 5, 10-20 or odd'}
                        className="tabular-nums w-full rounded-lg border border-[#cfe2fb] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateLayer(activeLayer.id, { pageRange: String(activePageNumber) })
                            }
                            className="cursor-pointer rounded-md border border-[#cfe2fb] bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-[#eef5ff]"
                          >
                            Current ({activePageNumber})
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateLayer(activeLayer.id, { pageRange: 'odd' })}
                            className="cursor-pointer rounded-md border border-[#cfe2fb] bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-[#eef5ff]"
                          >
                            Odd
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateLayer(activeLayer.id, { pageRange: 'even' })}
                            className="cursor-pointer rounded-md border border-[#cfe2fb] bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-[#eef5ff]"
                          >
                            Even
                          </button>
                        </div>
                        <span className="tabular-nums text-[11px] font-bold text-[#155ec2]">
                          {matchedRangeCount}/{pageCount}
                        </span>
                      </div>
                      {Boolean(activeLayer.pageRange?.trim()) && matchedRangeCount === 0 && (
                        <p className="text-[11px] font-semibold text-amber-700">
                          No pages matched in 1–{pageCount}. Try e.g. &quot;1-3, 5&quot;, &quot;odd&quot;, or &quot;even&quot;.
                        </p>
                      )}
                    </div>
                  )}
                </ModuleCard>

                <ModuleCard
                  title="Text & Tags"
                  badge={activeLayer.text || 'Empty'}
                  open={openModules.content}
                  onToggle={() => toggleModule('content')}
                >
                  <input
                    id="wm-text"
                    dir="auto"
                    type="text"
                    aria-label="Watermark text"
                    autoComplete="off"
                    value={activeLayer.text}
                    onChange={(e) => onUpdateLayer(activeLayer.id, { text: e.target.value })}
                    placeholder="Enter text…"
                    className="w-full rounded-xl border border-[#cfe2fb] bg-white px-2.5 py-1.5 text-sm font-medium text-slate-900"
                  />

                  <div className="flex flex-wrap gap-1.5">
                    {!hasRecipient && (
                      <button
                        type="button"
                        onClick={() => setShowRecipientField(true)}
                        className="inline-flex min-h-[30px] cursor-pointer items-center gap-1 rounded-full border border-dashed border-[#93c5fd] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#155ec2] hover:bg-[#eef5ff] lg:min-h-0 lg:py-0.5"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        Recipient
                      </button>
                    )}
                    {!activeLayer.includeDate && (
                      <button
                        type="button"
                        onClick={() => onUpdateLayer(activeLayer.id, { includeDate: true })}
                        className="inline-flex min-h-[30px] cursor-pointer items-center gap-1 rounded-full border border-dashed border-[#93c5fd] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#155ec2] hover:bg-[#eef5ff] lg:min-h-0 lg:py-0.5"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        Date
                      </button>
                    )}
                  </div>

                  {hasRecipient && (
                    <div className="flex items-center gap-1.5">
                      <input
                        id="wm-recipient"
                        dir="auto"
                        type="text"
                        aria-label="Recipient"
                        autoComplete="off"
                        value={activeLayer.recipient}
                        onChange={(e) => onUpdateLayer(activeLayer.id, { recipient: e.target.value })}
                        placeholder="Recipient name…"
                        className="flex-1 rounded-xl border border-[#cfe2fb] bg-white px-2.5 py-1.5 text-xs text-slate-900"
                      />
                      <button
                        type="button"
                        aria-label="Remove recipient"
                        onClick={() => {
                          setShowRecipientField(false);
                          onUpdateLayer(activeLayer.id, { recipient: '' });
                        }}
                        className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        { label: 'Bank KYC', Icon: Landmark },
                        { label: 'Landlord / Tenant', Icon: Home },
                        { label: 'HR Onboarding', Icon: Briefcase },
                        { label: 'Govt Portal', Icon: Building2 },
                      ] as const
                    ).map(({ label: preset, Icon }) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setShowRecipientField(true);
                          onUpdateLayer(activeLayer.id, { recipient: preset });
                        }}
                        className={`inline-flex min-h-[30px] cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors lg:min-h-0 lg:px-2 lg:py-0.5 ${
                          activeLayer.recipient === preset
                            ? 'border-[#155ec2] bg-[#e2efff] text-[#155ec2]'
                            : 'border-[#cfe2fb] bg-[#f7fbff] text-slate-600 hover:border-[#55abff] hover:text-slate-900'
                        }`}
                      >
                        <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                        {preset}
                      </button>
                    ))}
                  </div>

                  {activeLayer.includeDate && (
                    <div className="flex items-center gap-1.5">
                      <input
                        id="wm-date"
                        type="text"
                        aria-label="Date stamp"
                        autoComplete="off"
                        value={activeLayer.dateText}
                        onChange={(e) => onUpdateLayer(activeLayer.id, { dateText: e.target.value })}
                        className="flex-1 rounded-xl border border-[#cfe2fb] bg-white px-2.5 py-1.5 text-xs text-slate-900"
                      />
                      <button
                        type="button"
                        aria-label="Remove date"
                        onClick={() => onUpdateLayer(activeLayer.id, { includeDate: false })}
                        className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  {(activeLayer.text.trim() || activeLayer.recipient.trim()) && (
                    <div className="space-y-1.5 border-t border-[#e2edf9] pt-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyRequestLink()}
                        className="inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#cfe2fb] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#155ec2] transition-colors hover:border-[#55abff] hover:bg-[#eef5ff]"
                      >
                        {shareLinkState === 'copied' ? (
                          <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                        ) : (
                          <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {shareLinkState === 'copied' ? 'Link copied' : 'Copy request link'}
                      </button>
                      {shareLinkState === 'fallback' && shareLinkFallbackUrl && (
                        <input
                          type="text"
                          readOnly
                          aria-label="Shareable watermark request link"
                          value={shareLinkFallbackUrl}
                          onFocus={(e) => e.currentTarget.select()}
                          className="w-full rounded-lg border border-[#cfe2fb] bg-[#f5f9ff] px-2 py-1 text-[11px] text-slate-800"
                        />
                      )}
                    </div>
                  )}
                </ModuleCard>

                <ModuleCard
                  title="Style"
                  badge={`${Math.round(activeLayer.opacity * 100)}% · ${activeLayer.angle}°`}
                  open={openModules.style}
                  onToggle={() => toggleModule('style')}
                >
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="wm-style" className="mb-1 block text-[11px] font-semibold text-slate-600">
                        Type
                      </label>
                      <select
                        id="wm-style"
                        value={activeLayer.style}
                        onChange={(e) =>
                          onUpdateLayer(activeLayer.id, { style: e.target.value as WatermarkStyle })
                        }
                        className="w-full rounded-xl border border-[#cfe2fb] bg-white px-2 py-1.5 text-xs font-semibold text-slate-900"
                      >
                        {WATERMARK_TYPES.map((t) => (
                          <option key={t.style} value={t.style}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="wm-weight" className="mb-1 block text-[11px] font-semibold text-slate-600">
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
                        className="w-full rounded-xl border border-[#cfe2fb] bg-white px-2 py-1.5 text-xs font-semibold text-slate-900"
                      >
                        <option value="normal">Regular</option>
                        <option value="bold">Bold</option>
                        <option value="heavy">Heavy</option>
                      </select>
                    </div>
                  </div>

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
                            ? 'ring-2 ring-[#155ec2] ring-offset-1'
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

                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <label htmlFor="wm-opacity" className="font-semibold text-slate-800">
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
                      className="min-h-[28px] w-full cursor-pointer accent-[#155ec2] lg:min-h-0"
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
                        className="min-h-[28px] w-full cursor-pointer accent-[#155ec2] lg:min-h-0"
                      />
                    </div>

                    <div>
                      <div className="mb-1 flex justify-between text-xs">
                        <label htmlFor="wm-angle" className="font-semibold text-slate-800">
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
                        className="min-h-[28px] w-full cursor-pointer accent-[#155ec2] lg:min-h-0"
                      />
                    </div>
                  </div>
                </ModuleCard>

                {/* Position & Custom X/Y + Lines */}
                <ModuleCard
                  title="Position & Lines"
                  badge={STYLE_LABELS[activeLayer.style]}
                  open={openModules.placement}
                  onToggle={() => toggleModule('placement')}
                >
                  {activeLayer.style !== 'tiled' && (
                    <div className="flex items-center gap-3">
                      <AnchorMatrixPicker
                        activeCornerAnchor={activeLayer.cornerAnchor}
                        defaultCornerAnchor={activeLayer.style === 'stamp' ? 'br' : 'tl'}
                        posX={activePosX}
                        posY={activePosY}
                        hasCustomPos={activeLayer.posX !== undefined || activeLayer.posY !== undefined}
                        onSelectPresetAnchor={(anc) =>
                          onUpdateLayer(activeLayer.id, {
                            cornerAnchor: anc,
                            posX: undefined,
                            posY: undefined,
                            palangSpan: anc === 'center' ? 'full' : 'corner',
                          })
                        }
                        onChangeCustomPos={(x, y) =>
                          onUpdateLayer(activeLayer.id, {
                            posX: x,
                            posY: y,
                            palangSpan: 'corner',
                          })
                        }
                      />

                      <div className="min-w-0 flex-1 space-y-2">
                        <div>
                          <div className="mb-0.5 flex justify-between text-[11px]">
                            <label htmlFor="wm-pos-x" className="inline-flex items-center gap-1 font-semibold text-slate-700">
                              <Move className="h-3 w-3 text-[#155ec2]" aria-hidden="true" />
                              X
                            </label>
                            <span className="tabular-nums text-slate-600">
                              {Math.round(activePosX * 100)}%
                            </span>
                          </div>
                          <input
                            id="wm-pos-x"
                            type="range"
                            min={5}
                            max={95}
                            value={Math.round(activePosX * 100)}
                            onChange={(e) =>
                              onUpdateLayer(activeLayer.id, {
                                posX: Number(e.target.value) / 100,
                                posY: activePosY,
                              })
                            }
                            className="min-h-[28px] w-full cursor-pointer accent-[#155ec2] lg:min-h-0"
                          />
                        </div>

                        <div>
                          <div className="mb-0.5 flex justify-between text-[11px]">
                            <label htmlFor="wm-pos-y" className="font-semibold text-slate-700">
                              Y
                            </label>
                            <span className="tabular-nums text-slate-600">
                              {Math.round(activePosY * 100)}%
                            </span>
                          </div>
                          <input
                            id="wm-pos-y"
                            type="range"
                            min={5}
                            max={95}
                            value={Math.round(activePosY * 100)}
                            onChange={(e) =>
                              onUpdateLayer(activeLayer.id, {
                                posX: activePosX,
                                posY: Number(e.target.value) / 100,
                              })
                            }
                            className="min-h-[28px] w-full cursor-pointer accent-[#155ec2] lg:min-h-0"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {activeLayer.style === 'tiled' && (
                    <div>
                      <div className="mb-1 flex justify-between text-xs">
                        <label htmlFor="wm-spacing" className="font-semibold text-slate-800">
                          Grid spacing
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
                        className="w-full cursor-pointer accent-[#155ec2]"
                      />
                    </div>
                  )}

                  {(activeLayer.style === 'palang' || activeLayer.style === 'stamp') && (
                    <div className="space-y-2 border-t border-[#e2edfc] pt-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-800">
                          <input
                            type="checkbox"
                            checked={activeLayer.showRails !== false}
                            onChange={(e) =>
                              onUpdateLayer(activeLayer.id, { showRails: e.target.checked })
                            }
                            className="accent-[#155ec2]"
                          />
                          {activeLayer.style === 'stamp' ? 'Box border' : 'Parallel lines'}
                        </label>

                        {activeLayer.style === 'palang' && (
                          <div className="inline-flex rounded-lg border border-[#cfe2fb] bg-white p-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateLayer(activeLayer.id, {
                                  palangSpan: 'corner',
                                  posX: undefined,
                                  posY: undefined,
                                })
                              }
                              className={`min-h-[28px] cursor-pointer rounded-md px-2 py-1 text-[11px] font-bold lg:min-h-0 lg:py-0.5 ${
                                activeLayer.palangSpan === 'corner'
                                  ? 'bg-[#55abff] text-slate-950'
                                  : 'text-slate-600'
                              }`}
                            >
                              Corner
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateLayer(activeLayer.id, {
                                  palangSpan: 'full',
                                  posX: undefined,
                                  posY: undefined,
                                })
                              }
                              className={`min-h-[28px] cursor-pointer rounded-md px-2 py-1 text-[11px] font-bold lg:min-h-0 lg:py-0.5 ${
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
                                onUpdateLayer(activeLayer.id, {
                                  lineWidth: Number(e.target.value),
                                })
                              }
                              className="min-h-[28px] w-full cursor-pointer accent-[#155ec2] lg:min-h-0"
                            />
                          </div>

                          {activeLayer.style === 'palang' && (
                            <div>
                              <div className="mb-1 flex justify-between text-[11px]">
                                <label htmlFor="wm-rail-gap" className="font-semibold text-slate-700">
                                  Line gap
                                </label>
                                <span className="tabular-nums text-slate-600">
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
                                className="min-h-[28px] w-full cursor-pointer accent-[#155ec2] lg:min-h-0"
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </ModuleCard>
              </div>
            )}
          </>
        )}

        {toolMode !== 'crop' && activeTab === 'redact' && (
          <div className="space-y-3">
            <div className="hidden lg:block">
              <ModuleCard
                title="Rotate & Crop"
                icon={Crop}
                topBorder={false}
                open={openModules.rotateCrop}
                onToggle={() => toggleModule('rotateCrop')}
              >
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onRotatePage(-90)}
                    className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] px-2 py-2 text-xs font-semibold text-slate-800 hover:bg-[#e4efff]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    -90°
                  </button>
                  <button
                    type="button"
                    onClick={() => onRotatePage(90)}
                    className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] px-2 py-2 text-xs font-semibold text-slate-800 hover:bg-[#e4efff]"
                  >
                    <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                    +90°
                  </button>
                  <button
                    type="button"
                    onClick={() => onToolModeChange('crop')}
                    className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#cfe2fb] bg-[#f5f9ff] px-2 py-2 text-xs font-bold text-slate-800 transition-colors hover:bg-[#e4efff]"
                  >
                    <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                    Crop
                  </button>
                </div>
              </ModuleCard>
            </div>

            {(
              <>
                <ModuleCard
                  title="Private Text Check"
                  icon={ScanSearch}
                  badge={piiSuggestions.length > 0 ? `${piiSuggestions.length} found` : undefined}
                  open={openModules.piiCheck}
                  onToggle={() => toggleModule('piiCheck')}
                >

                  {leakNotice && (
                    <div
                      role="status"
                      className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-950"
                    >
                      <div className="font-bold">Leak Check flagged this file</div>
                      <p className="mt-0.5">{leakNotice}</p>
                      <p className="mt-1 text-amber-900">
                        Cover anything you want hidden below, then click{' '}
                        <button
                          type="button"
                          onClick={() => onTabChange('export')}
                          className="cursor-pointer font-bold underline"
                        >
                          Export
                        </button>{' '}
                        to flatten every page into pixels and strip metadata.
                      </p>
                    </div>
                  )}

                  <div className="space-y-2.5 rounded-xl bg-[#f5f9ff] p-3 text-xs">
                    {activePage?.sourceType !== 'pdf' ? (
                      <p className="leading-relaxed text-slate-600">
                        Images have no readable text layer. Draw cover boxes directly on the page.
                      </p>
                    ) : (
                      <>
                        {onKeywordRedactAll && (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              const clean = keywordQuery.trim();
                              if (!clean || keywordSearching) return;
                              setKeywordSearching(true);
                              setKeywordStatus(null);
                              try {
                                const res = await onKeywordRedactAll(clean);
                                setKeywordStatus(
                                  res.boxCount > 0
                                    ? `Covered ${res.boxCount} match${res.boxCount === 1 ? '' : 'es'} across ${res.pageCount} page${res.pageCount === 1 ? '' : 's'}.`
                                    : `No matches found for "${clean}" in PDF text.`
                                );
                              } catch (err) {
                                setKeywordStatus(
                                  err instanceof Error
                                    ? err.message
                                    : 'Unable to search PDF text locally.'
                                );
                              } finally {
                                setKeywordSearching(false);
                              }
                            }}
                            className="space-y-1.5"
                          >
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-1.5">
                              <div className="relative min-w-0 flex-1">
                                <Search
                                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
                                  aria-hidden="true"
                                />
                                <input
                                  type="search"
                                  value={keywordQuery}
                                  onChange={(e) => {
                                    setKeywordQuery(e.target.value);
                                    if (keywordStatus) setKeywordStatus(null);
                                  }}
                                  aria-label="Find and redact phrase across PDF pages"
                                  placeholder="Find & redact word, name, ID…"
                                  className="min-h-[42px] w-full rounded-xl border border-[#cfe2fb] bg-white py-2 pr-2.5 pl-8 text-xs text-slate-900 sm:min-h-0 sm:py-1.5"
                                />
                              </div>
                              <button
                                type="submit"
                                disabled={!keywordQuery.trim() || keywordSearching}
                                className="inline-flex min-h-[42px] w-full shrink-0 cursor-pointer items-center justify-center gap-1 rounded-xl border border-slate-900 bg-[#55abff] px-3 py-2 text-xs font-bold text-slate-950 shadow-[0_1.5px_0_#0f172a] hover:bg-[#70b9ff] disabled:cursor-default disabled:opacity-50 sm:min-h-0 sm:w-auto sm:px-2.5 sm:py-1.5"
                              >
                                <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                {keywordSearching ? 'Finding…' : 'Redact all'}
                              </button>
                            </div>
                            {keywordStatus && (
                              <p className="text-[11px] font-semibold text-[#155ec2]">{keywordStatus}</p>
                            )}
                          </form>
                        )}

                        <div className="flex items-center justify-between gap-2">
                          <button
                            ref={scanButtonRef}
                            type="button"
                            disabled={piiScanning}
                            onClick={onScanPii}
                            className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl border border-[#cfe2fb] bg-white px-3 py-1.5 text-xs font-bold text-slate-900 transition-colors hover:border-[#55abff] hover:bg-[#eef5ff] disabled:opacity-60"
                          >
                            <ScanSearch className="h-3.5 w-3.5 text-[#155ec2]" aria-hidden="true" />
                            {piiScanning
                              ? 'Scanning…'
                              : piiScanResult
                                ? 'Re-scan page'
                                : 'Find private text'}
                          </button>

                          {piiSuggestions.length > 0 && (
                            <button
                              type="button"
                              onClick={onApplyAllPii}
                              className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-xl border border-slate-900 bg-[#55abff] px-2.5 py-1 text-xs font-bold text-slate-950 shadow-[0_1.5px_0_#0f172a] hover:bg-[#70b9ff]"
                            >
                              Hide all ({piiSuggestions.length})
                            </button>
                          )}
                        </div>

                        <div aria-live="polite" className="space-y-1.5">
                          {!piiScanResult && !piiScanning && (
                            <p className="text-[11px] leading-relaxed text-slate-600">
                              Finds emails, phone numbers, card digits, IBANs, and IDs on this PDF page in your browser.
                            </p>
                          )}

                          {piiScanResult && !piiScanResult.hasTextLayer && (
                            <p className="text-[11px] leading-relaxed text-slate-600">
                              Scanned PDF page — no text layer found. Draw cover boxes directly.
                            </p>
                          )}

                          {piiScanResult &&
                            piiScanResult.hasTextLayer &&
                            piiSuggestions.length === 0 && (
                              <p className="text-[11px] leading-relaxed font-medium text-slate-700">
                                {ignoredPiiCount === 0 &&
                                  'No email, phone, card, or ID number patterns matched auto-scan. '}
                                {leakNotice
                                  ? 'Other hidden text spans still exist until you Export to flatten pixels.'
                                  : 'Exporting still flattens any remaining selectable text into pixels.'}
                              </p>
                            )}

                          {ignoredPiiCount > 0 && (
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-700">
                              <span className="font-medium">
                                You ignored {ignoredPiiCount} {ignoredPiiCount === 1 ? 'find' : 'finds'} on this page.
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  scanButtonRef.current?.focus({ preventScroll: true }); // this button goes away
                                  onShowIgnoredPii();
                                }}
                                className="min-h-9 shrink-0 cursor-pointer font-bold text-[#155ec2] hover:underline lg:min-h-6"
                              >
                                Show again
                              </button>
                            </div>
                          )}

                          {piiSuggestions.length > 0 && (
                            <ul className="sky-scrollbar space-y-1.5 pr-0.5 lg:max-h-44 lg:overflow-y-auto">
                              {piiSuggestions.map((s) => (
                                <li
                                  key={s.id}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-[#dcebfa] bg-white px-2.5 py-1.5"
                                >
                                  <div className="min-w-0">
                                    <div className="text-[11px] font-bold text-[#155ec2]">
                                      {s.label}
                                    </div>
                                    <div className="tabular-nums truncate text-xs font-semibold text-slate-800">
                                      {s.maskedPreview}
                                    </div>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => onApplyPiiSuggestion(s)}
                                      aria-label={`Hide ${s.label.toLowerCase()} ${s.maskedPreview}`}
                                      className="inline-flex min-h-[36px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg bg-[#55abff] px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-[#70b9ff] lg:min-h-0 lg:min-w-0"
                                    >
                                      Hide
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onIgnorePii(s.id)}
                                      aria-label={`Ignore ${s.label.toLowerCase()} ${s.maskedPreview}`}
                                      title="Ignore suggestion"
                                      className="inline-flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded-lg p-1 text-slate-500 hover:bg-[#eef5ff] hover:text-slate-800 lg:min-h-0 lg:min-w-0"
                                    >
                                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </ModuleCard>

                <ModuleCard
                  title="Cover Box Style"
                  icon={Palette}
                  badge={(() => {
                    const pageBoxes = activePage?.redactions ?? [];
                    const selSet = new Set(selectedRedactionIds);
                    const selCount = pageBoxes.filter((b) => selSet.has(b.id)).length;
                    return selCount > 0 ? `${selCount} selected` : undefined;
                  })()}
                  open={openModules.coverStyle}
                  onToggle={() => toggleModule('coverStyle')}
                >

                  {(() => {
                    const pageBoxes = activePage?.redactions ?? [];
                    const selSet = new Set(selectedRedactionIds);
                    const selectedOnPage = pageBoxes.filter((b) => selSet.has(b.id));
                    const activeSelIds = selectedOnPage.map((b) => b.id);
                    const uniformMode = getUniformSelectionMode(selectedOnPage);
                    const displayMode = uniformMode ?? activeRedactionMode;
                    const uniformColor = getUniformSelectionAttr(selectedOnPage, (b) =>
                      b.color ?? (b.mode === 'solid-white' ? '#ffffff' : undefined)
                    );
                    const displayColor = uniformColor ?? activeRedactionColor;
                    const uniformBlur = getUniformSelectionAttr(selectedOnPage, (b) =>
                      b.mode === 'pixelate' ? (b.blurBlockSize ?? activeBlurBlockSize) : undefined
                    );
                    const displayBlur = uniformBlur ?? activeBlurBlockSize;
                    const displayBlurVariant: BlurVariant =
                      getUniformSelectionAttr(selectedOnPage, (b) => b.blurVariant) ?? activeBlurVariant;
                    const displayPatternVariant: PatternVariant =
                      getUniformSelectionAttr(selectedOnPage, (b) => b.patternVariant) ?? activePatternVariant;
                    const displayMaskChar: MaskChar =
                      getUniformSelectionAttr(selectedOnPage, (b) => b.maskChar) ?? activeMaskChar;
                    const isColorTab = isSolidColorMode(displayMode);

                    const applyBoxPatch = (patch: Partial<RedactionBox>) => {
                      if (activeSelIds.length > 0) {
                        onUpdateRedactions(activeSelIds, patch);
                      }
                      onToolModeChange('redact');
                    };

                    const FILL_OPTIONS: Array<{
                      id: 'color' | 'auto-bg' | 'pixelate' | 'pattern' | 'mask-stars';
                      label: string;
                      Icon: typeof Palette;
                      active: boolean;
                      onClick: () => void;
                    }> = [
                      {
                        id: 'color',
                        label: 'Color',
                        Icon: Palette,
                        active: isColorTab,
                        onClick: () => {
                          const mode = resolveSolidColorMode(displayColor);
                          onEyedropperActiveChange(false);
                          onRedactionModeChange(mode);
                          applyBoxPatch({ mode, color: displayColor });
                        },
                      },
                      {
                        id: 'auto-bg',
                        label: 'Erase',
                        Icon: Eraser,
                        active: displayMode === 'auto-bg',
                        onClick: () => {
                          onEyedropperActiveChange(false);
                          onRedactionModeChange('auto-bg');
                          applyBoxPatch({ mode: 'auto-bg', color: undefined });
                        },
                      },
                      {
                        id: 'pixelate',
                        label: 'Blur',
                        Icon: Grid3x3,
                        active: displayMode === 'pixelate',
                        onClick: () => {
                          onEyedropperActiveChange(false);
                          onRedactionModeChange('pixelate');
                          applyBoxPatch({
                            mode: 'pixelate',
                            blurBlockSize: displayBlur,
                            blurVariant: displayBlurVariant,
                          });
                        },
                      },
                      {
                        id: 'pattern',
                        label: 'Pattern',
                        Icon: Hash,
                        active: displayMode === 'pattern',
                        onClick: () => {
                          onEyedropperActiveChange(false);
                          onRedactionModeChange('pattern');
                          applyBoxPatch({
                            mode: 'pattern',
                            patternVariant: displayPatternVariant,
                            color: displayColor,
                          });
                        },
                      },
                      {
                        id: 'mask-stars',
                        label: 'Mask',
                        Icon: Asterisk,
                        active: displayMode === 'mask-stars',
                        onClick: () => {
                          onEyedropperActiveChange(false);
                          onRedactionModeChange('mask-stars');
                          applyBoxPatch(buildMaskStarsPatch(displayMaskChar));
                        },
                      },
                    ];

                    const renderColorControls = (targetMode: RedactionMode) => (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {BOX_COLORS.map((c) => (
                          <button
                            key={c.value}
                            type="button"
                            aria-label={`Box color ${c.label}`}
                            onClick={() => {
                              const patch = resolveColorSelectionPatch(c.value, targetMode);
                              onRedactionColorChange(c.value);
                              onRedactionModeChange(patch.mode);
                              applyBoxPatch(patch);
                            }}
                            style={{ backgroundColor: c.value }}
                            className={`h-6 w-6 cursor-pointer rounded-full border transition-transform hover:scale-110 ${
                              displayColor.toLowerCase() === c.value
                                ? 'ring-2 ring-[#155ec2] ring-offset-1'
                                : 'border-slate-300'
                            }`}
                          />
                        ))}
                        <label className="sr-only" htmlFor="box-hex">
                          Custom box color
                        </label>
                        <input
                          id="box-hex"
                          type="color"
                          aria-label="Custom box color"
                          value={displayColor}
                          onChange={(e) => {
                            const patch = resolveColorSelectionPatch(e.target.value, targetMode);
                            onRedactionColorChange(e.target.value);
                            onRedactionModeChange(patch.mode);
                            applyBoxPatch(patch);
                          }}
                          className="h-7 w-9 cursor-pointer rounded-lg border border-[#cfe2fb] bg-white p-0.5"
                        />
                        <button
                          type="button"
                          aria-pressed={eyedropperActive}
                          aria-label="Pick color from document"
                          title="Sample exact paper or ink color from document (I)"
                          onClick={() => {
                            onToolModeChange('redact');
                            onEyedropperActiveChange(!eyedropperActive);
                          }}
                          className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px] font-bold transition-colors ${
                            eyedropperActive
                              ? 'border-slate-900 bg-[#55abff] text-slate-950'
                              : 'border-[#cfe2fb] bg-white text-slate-700 hover:border-[#55abff] hover:text-[#155ec2]'
                          }`}
                        >
                          <Pipette className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Pick</span>
                        </button>
                        <span className="tabular-nums ml-auto text-[11px] font-semibold uppercase text-slate-600">
                          {displayColor}
                        </span>
                      </div>
                    );

                    return (
                      <div className="space-y-2.5 rounded-xl bg-[#f5f9ff] p-3">
                        <div className="grid grid-cols-5 gap-1 rounded-lg border border-[#dcebfa] bg-white p-0.5">
                          {FILL_OPTIONS.map((opt) => {
                            const OptIcon = opt.Icon;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={opt.onClick}
                                className={`inline-flex min-h-[40px] min-w-0 flex-col items-center justify-center gap-0.5 whitespace-nowrap cursor-pointer rounded-lg px-0.5 py-1 text-[10px] font-bold transition-colors sm:min-h-[38px] ${
                                  opt.active
                                    ? 'bg-[#55abff] text-slate-950'
                                    : 'text-slate-600 hover:bg-[#f5f9ff]'
                                }`}
                              >
                                <OptIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>

                        {isColorTab && renderColorControls(displayMode)}

                        {displayMode === 'auto-bg' && (
                          <div className="space-y-1.5 rounded-lg bg-white/80 px-2.5 py-2 text-[11px] leading-snug text-slate-700">
                            <p className="font-semibold text-slate-900">Match background paper</p>
                            <p className="text-slate-600">
                              Samples the border outside each box and blends over the covered area as if erased.
                            </p>
                          </div>
                        )}

                        {displayMode === 'pixelate' && (
                          <div className="space-y-2">
                            <div className="grid grid-cols-3 gap-1">
                              {(
                                [
                                  { id: 'mosaic', label: 'Mosaic', Icon: LayoutGrid },
                                  { id: 'smooth', label: 'Smooth', Icon: Sparkles },
                                  { id: 'bars', label: 'Scanlines', Icon: Rows3 },
                                ] as const
                              ).map((bv) => {
                                const BvIcon = bv.Icon;
                                return (
                                  <button
                                    key={bv.id}
                                    type="button"
                                    onClick={() => {
                                      onBlurVariantChange(bv.id);
                                      onRedactionModeChange('pixelate');
                                      applyBoxPatch({
                                        mode: 'pixelate',
                                        blurVariant: bv.id,
                                        blurBlockSize: displayBlur,
                                      });
                                    }}
                                    className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border py-1 text-[11px] font-bold transition-colors ${
                                      displayBlurVariant === bv.id
                                        ? 'border-slate-900 bg-[#55abff] text-slate-950'
                                        : 'border-[#dcebfa] bg-white text-slate-600 hover:bg-[#eef5ff]'
                                    }`}
                                  >
                                    <BvIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span>{bv.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                            <div className="flex items-center justify-between text-xs">
                              <label htmlFor="blur-strength" className="font-semibold text-slate-800">
                                Blur strength
                              </label>
                              <span className="tabular-nums font-bold text-[#155ec2]">{displayBlur}px</span>
                            </div>
                            <input
                              id="blur-strength"
                              type="range"
                              min={8}
                              max={36}
                              step={2}
                              value={displayBlur}
                              onChange={(e) => {
                                const size = Number(e.target.value);
                                onBlurBlockSizeChange(size);
                                applyBoxPatch({
                                  mode: 'pixelate',
                                  blurBlockSize: size,
                                  blurVariant: displayBlurVariant,
                                });
                              }}
                              className="w-full cursor-pointer accent-[#155ec2]"
                            />
                            <div className="grid grid-cols-3 gap-1">
                              {(
                                [
                                  { label: 'Light', val: 10 },
                                  { label: 'Medium', val: 18 },
                                  { label: 'Heavy', val: 30 },
                                ] as const
                              ).map((preset) => (
                                <button
                                  key={preset.label}
                                  type="button"
                                  onClick={() => {
                                    onBlurBlockSizeChange(preset.val);
                                    onRedactionModeChange('pixelate');
                                    applyBoxPatch({
                                      mode: 'pixelate',
                                      blurBlockSize: preset.val,
                                      blurVariant: displayBlurVariant,
                                    });
                                  }}
                                  className={`cursor-pointer rounded-lg border py-1 text-[11px] font-bold transition-colors ${
                                    displayBlur === preset.val
                                      ? 'border-slate-900 bg-[#55abff] text-slate-950'
                                      : 'border-[#dcebfa] bg-white text-slate-600 hover:bg-[#eef5ff]'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>
                            <p className="text-[11px] leading-snug text-slate-600">
                              Use solid Color, Erase, or Pattern for ID numbers; reserve Blur for backgrounds.
                            </p>
                          </div>
                        )}

                        {displayMode === 'pattern' && (
                          <div className="space-y-2">
                            <div className="grid grid-cols-3 gap-1">
                              {(
                                [
                                  { id: 'hatch', label: 'Hatch', Icon: Slash },
                                  { id: 'grid', label: 'Grid', Icon: Grid2x2 },
                                  { id: 'noise', label: 'Grain', Icon: Grip },
                                ] as const
                              ).map((pv) => {
                                const PvIcon = pv.Icon;
                                return (
                                  <button
                                    key={pv.id}
                                    type="button"
                                    onClick={() => {
                                      onPatternVariantChange(pv.id);
                                      onRedactionModeChange('pattern');
                                      applyBoxPatch({
                                        mode: 'pattern',
                                        patternVariant: pv.id,
                                        color: displayColor,
                                      });
                                    }}
                                    className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border py-1 text-[11px] font-bold transition-colors ${
                                      displayPatternVariant === pv.id
                                        ? 'border-slate-900 bg-[#55abff] text-slate-950'
                                        : 'border-[#dcebfa] bg-white text-slate-600 hover:bg-[#eef5ff]'
                                    }`}
                                  >
                                    <PvIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span>{pv.label}</span>
                                  </button>
                                );
                              })}
                            </div>
                            {renderColorControls('pattern')}
                          </div>
                        )}

                        {displayMode === 'mask-stars' && (
                          <div className="space-y-2">
                            <div className="grid grid-cols-3 gap-1">
                              {(
                                [
                                  { ch: '*', label: '****' },
                                  { ch: 'X', label: 'XXXX' },
                                  { ch: '•', label: '••••' },
                                ] as const
                              ).map((mc) => (
                                <button
                                  key={mc.ch}
                                  type="button"
                                  onClick={() => {
                                    onMaskCharChange(mc.ch);
                                    onRedactionModeChange('mask-stars');
                                    applyBoxPatch(buildMaskStarsPatch(mc.ch));
                                  }}
                                  className={`cursor-pointer rounded-lg border py-1 text-[11px] font-bold transition-colors ${
                                    displayMaskChar === mc.ch
                                      ? 'border-slate-900 bg-[#55abff] text-slate-950'
                                      : 'border-[#dcebfa] bg-white text-slate-600 hover:bg-[#eef5ff]'
                                  }`}
                                >
                                  {mc.label}
                                </button>
                              ))}
                            </div>
                            <p className="text-[11px] leading-snug text-slate-600">
                              Erases original pixels to match paper color, then stamps flattened mask characters (0 text left).
                            </p>
                          </div>
                        )}

                        {selectedOnPage.length > 0 && (
                          <div className="space-y-2 border-t border-[#e2edfc] pt-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-slate-700">Shape</span>
                              <div className="inline-flex gap-1 rounded-lg border border-[#dcebfa] bg-white p-0.5">
                                {(
                                  [
                                    { id: 'rect', label: 'Square', Icon: Square },
                                    { id: 'rounded', label: 'Rounded', Icon: RectangleHorizontal },
                                    { id: 'oval', label: 'Oval', Icon: Circle },
                                  ] as const
                                ).map((sh) => {
                                  const ShIcon = sh.Icon;
                                  const uniformShape = getUniformSelectionAttr(
                                    selectedOnPage,
                                    (b) => b.shape ?? 'rect'
                                  );
                                  const active = uniformShape === sh.id;
                                  return (
                                    <button
                                      key={sh.id}
                                      type="button"
                                      onClick={() => applyBoxPatch({ shape: sh.id })}
                                      className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold transition-colors ${
                                        active
                                          ? 'bg-[#55abff] text-slate-950'
                                          : 'text-slate-600 hover:bg-[#eef5ff]'
                                      }`}
                                    >
                                      <ShIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                                      <span>{sh.label}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-slate-700">Border</span>
                              <div className="inline-flex gap-1 rounded-lg border border-[#dcebfa] bg-white p-0.5">
                                {(
                                  [
                                    { w: 0, label: 'None' },
                                    { w: 2, label: 'Thin' },
                                    { w: 5, label: 'Bold' },
                                  ] as const
                                ).map((bd) => {
                                  const uniformBorder = getUniformSelectionAttr(
                                    selectedOnPage,
                                    (b) => b.borderWidth ?? 0
                                  );
                                  const active = uniformBorder === bd.w;
                                  return (
                                    <button
                                      key={bd.label}
                                      type="button"
                                      onClick={() => applyBoxPatch({ borderWidth: bd.w })}
                                      className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-bold transition-colors ${
                                        active
                                          ? 'bg-[#55abff] text-slate-950'
                                          : 'text-slate-600 hover:bg-[#eef5ff]'
                                      }`}
                                    >
                                      {bd.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </ModuleCard>

                  {activePage && (() => {
                    const boxes = activePage.redactions;
                    const selSet = new Set(selectedRedactionIds);
                    const selectedBoxes = boxes.filter((b) => selSet.has(b.id));
                    const allSelected = boxes.length > 0 && selectedBoxes.length === boxes.length;
                    const badgeLabel =
                      selectedBoxes.length > 0
                        ? `${selectedBoxes.length}/${boxes.length} selected`
                        : `${boxes.length} on page`;

                    return (
                      <ModuleCard
                        title="Boxes"
                        badge={badgeLabel}
                        open={Boolean(openModules.boxes)}
                        onToggle={() => toggleModule('boxes')}
                      >
                        {boxes.length === 0 ? (
                          <div className="rounded-xl bg-[#f5f9ff] px-3 py-2.5 text-[11px] font-medium text-slate-600">
                            0 boxes on page. Drag on the document or click Hide above.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl bg-[#f5f9ff] px-2.5 py-2 text-[11px]">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSelectRedactions(allSelected ? [] : boxes.map((b) => b.id))
                                  }
                                  className="cursor-pointer font-bold text-[#155ec2] hover:underline"
                                >
                                  {allSelected ? 'None' : 'Select all'}
                                </button>
                                {selectedBoxes.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => onDeleteRedactions(selectedBoxes.map((b) => b.id))}
                                    className="cursor-pointer font-bold text-red-700 hover:underline"
                                  >
                                    Delete ({selectedBoxes.length})
                                  </button>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={onClearPageRedactions}
                                className="cursor-pointer font-semibold text-red-600 hover:underline"
                              >
                                Clear page
                              </button>
                            </div>

                            <ul className="sky-scrollbar space-y-1 pr-0.5 lg:max-h-44 lg:overflow-y-auto">
                              {boxes.map((box, idx) => {
                                const checked = selSet.has(box.id);
                                const boxLabel = box.label ?? `Box ${idx + 1}`;
                                const visual = getBoxListVisual(box);
                                const styleMeta = visual.metaLabel;

                                return (
                                  <li
                                    key={box.id}
                                    className={`flex items-center justify-between gap-1.5 rounded-xl border px-2 py-1.5 text-xs transition-colors ${
                                      checked
                                        ? 'border-[#155ec2] bg-[#eef6ff]'
                                        : 'border-[#dcebfa] bg-white hover:bg-[#f7faff]'
                                    }`}
                                  >
                                    <div className="flex min-w-0 flex-1 items-center gap-2">
                                      <input
                                        type="checkbox"
                                        aria-label={`Select ${boxLabel}`}
                                        checked={checked}
                                        onChange={(e) => {
                                          const isShift =
                                            'shiftKey' in e.nativeEvent &&
                                            Boolean((e.nativeEvent as MouseEvent).shiftKey);
                                          if (isShift && lastBoxAnchorIdxRef.current !== null) {
                                            const start = Math.min(lastBoxAnchorIdxRef.current, idx);
                                            const end = Math.max(lastBoxAnchorIdxRef.current, idx);
                                            const rangeIds = boxes.slice(start, end + 1).map((b) => b.id);
                                            onSelectRedactions(
                                              Array.from(new Set([...selectedRedactionIds, ...rangeIds]))
                                            );
                                          } else {
                                            const next = checked
                                              ? selectedRedactionIds.filter((id) => id !== box.id)
                                              : [...selectedRedactionIds, box.id];
                                            onSelectRedactions(next);
                                          }
                                          lastBoxAnchorIdxRef.current = idx;
                                          onToolModeChange('redact');
                                        }}
                                        className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded accent-[#155ec2]"
                                      />
                                      {visual.swatchKind === 'mask' ? (
                                        <span
                                          aria-hidden="true"
                                          className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border border-[#cfe2fb] bg-white text-[9px] font-bold leading-none text-slate-800"
                                        >
                                          {visual.maskChar}
                                        </span>
                                      ) : (
                                        <span
                                          aria-hidden="true"
                                          style={
                                            visual.swatchKind === 'blur'
                                              ? undefined
                                              : visual.swatchKind === 'pattern'
                                                ? {
                                                    backgroundColor: visual.fillColor,
                                                    backgroundImage:
                                                      'repeating-linear-gradient(135deg, rgba(255,255,255,0.38) 0 1.5px, transparent 1.5px 4px)',
                                                  }
                                                : { backgroundColor: visual.fillColor }
                                          }
                                          className={`h-3.5 w-3.5 shrink-0 rounded ${
                                            visual.swatchKind === 'blur'
                                              ? 'border border-[#155ec2] bg-[conic-gradient(#cbd5e1_90deg,#f8fafc_90deg_180deg,#cbd5e1_180deg_270deg,#f8fafc_270deg)]'
                                              : visual.swatchKind === 'erase'
                                                ? 'border border-dashed border-slate-400 bg-white'
                                                : 'border border-slate-300'
                                          }`}
                                        />
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          lastBoxAnchorIdxRef.current = idx;
                                          onSelectRedactions([box.id]);
                                          onToolModeChange('redact');
                                        }}
                                        className="min-w-0 flex-1 cursor-pointer text-left"
                                      >
                                        <span className="block break-words font-semibold text-slate-900 sm:truncate">
                                          {boxLabel}
                                        </span>
                                        <span className="tabular-nums block break-words text-[11px] text-slate-500 sm:truncate">
                                          {styleMeta}
                                        </span>
                                      </button>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => onDeleteRedactions([box.id])}
                                      aria-label={`Delete ${boxLabel}`}
                                      className="inline-flex min-h-[36px] min-w-[36px] shrink-0 cursor-pointer items-center justify-center rounded-lg p-1 text-slate-500 hover:bg-red-50 hover:text-red-600 lg:min-h-0 lg:min-w-0"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}
                      </ModuleCard>
                    );
                  })()}
              </>
            )}
          </div>
        )}

        {activeTab === 'export' && (
          // Locked while a file is being made, so what is on screen is what ends up in it.
          <fieldset
            disabled={exporting}
            aria-label="Export settings"
            className="min-w-0 space-y-3 transition-opacity disabled:pointer-events-none disabled:opacity-60"
          >
            <ModuleCard
              title="File Name"
              icon={FileText}
              topBorder={false}
              badge={!openModules.fileName ? outputFilenamePreview : undefined}
              open={openModules.fileName}
              onToggle={() => toggleModule('fileName')}
            >
              <input
                id="export-name"
                dir="auto"
                type="text"
                aria-label="File name"
                autoComplete="off"
                spellCheck={false}
                value={baseFilename}
                onChange={(e) => onBaseFilenameChange(e.target.value)}
                placeholder="document-readydoc"
                className="w-full rounded-xl border border-[#cfe2fb] bg-white px-2.5 py-2 text-sm font-medium text-slate-900"
              />
              <p dir="auto" className="truncate text-[11px] font-medium text-slate-500">
                Output: <span className="font-semibold text-slate-700">{outputFilenamePreview}</span>
              </p>
            </ModuleCard>

            <ModuleCard
              title="Format"
              icon={FileImage}
              badge={
                exportFormat.toUpperCase() +
                (pdfPasswordEnabled && exportFormat === 'pdf' ? ' · Locked' : '')
              }
              open={openModules.format}
              onToggle={() => toggleModule('format')}
            >
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'pdf', label: 'PDF', icon: FileText },
                    { id: 'jpg', label: 'JPG', icon: Image },
                    { id: 'png', label: 'PNG', icon: FileImage },
                  ] as const
                ).map((fmt) => {
                  const Icon = fmt.icon;
                  const active = exportFormat === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => onExportFormatChange(fmt.id)}
                      className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border py-2.5 text-center transition-[border-color,background-color,box-shadow] ${
                        active
                          ? 'border-slate-900 bg-[#55abff] text-slate-950 shadow-[0_2px_0_#0f172a]'
                          : 'border-[#dcebfa] bg-white text-slate-700 hover:border-[#55abff] hover:bg-[#f7faff]'
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span className="font-display text-xs font-bold">{fmt.label}</span>
                    </button>
                  );
                })}
              </div>

              {uniqueSourceCount > 1 && onExportModeChange && (
                <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-[#f5f9ff] p-2.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Layers className="h-3.5 w-3.5 text-[#155ec2]" aria-hidden="true" />
                    Output
                  </span>
                  <div className="inline-flex gap-1 rounded-lg border border-[#dcebfa] bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => onExportModeChange('combined')}
                      className={`cursor-pointer rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                        exportMode === 'combined' ? 'bg-[#55abff] text-slate-950' : 'text-slate-600'
                      }`}
                    >
                      Combined
                    </button>
                    <button
                      type="button"
                      onClick={() => onExportModeChange('per-document')}
                      className={`cursor-pointer rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                        exportMode === 'per-document' ? 'bg-[#55abff] text-slate-950' : 'text-slate-600'
                      }`}
                    >
                      Per document
                    </button>
                  </div>
                </div>
              )}

              {exportMode === 'combined' && (exportFormat === 'jpg' || exportFormat === 'png') && pageCount > 1 && (
                <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-[#f5f9ff] p-2.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <FolderArchive className="h-3.5 w-3.5 text-[#155ec2]" aria-hidden="true" />
                    Download
                  </span>
                  <div className="inline-flex gap-1 rounded-lg border border-[#dcebfa] bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => onBundleZipChange(false)}
                      className={`cursor-pointer rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                        !bundleZip ? 'bg-[#55abff] text-slate-950' : 'text-slate-600'
                      }`}
                    >
                      Individually
                    </button>
                    <button
                      type="button"
                      onClick={() => onBundleZipChange(true)}
                      className={`cursor-pointer rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                        bundleZip ? 'bg-[#55abff] text-slate-950' : 'text-slate-600'
                      }`}
                    >
                      Together (ZIP)
                    </button>
                  </div>
                </div>
              )}

              {onPdfPasswordEnabledChange && onPdfPasswordChange && (exportFormat === 'pdf' || pdfPasswordEnabled) && (
                <div className="mt-2.5 space-y-2 rounded-xl bg-[#f5f9ff] p-2.5">
                  {exportFormat === 'pdf' ? (
                    <>
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
                        <input
                          type="checkbox"
                          checked={pdfPasswordEnabled}
                          onChange={(e) => onPdfPasswordEnabledChange(e.target.checked)}
                          className="h-4 w-4 cursor-pointer rounded border-[#cfe2fb] accent-[#155ec2]"
                        />
                        <Lock className="h-3.5 w-3.5 text-[#155ec2]" aria-hidden="true" />
                        <span>Protect PDF with password</span>
                      </label>

                      {pdfPasswordEnabled && (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5">
                            <input
                              type={showExportPassword ? 'text' : 'password'}
                              aria-label="PDF export password"
                              autoComplete="new-password"
                              value={pdfPassword}
                              onChange={(e) => onPdfPasswordChange(e.target.value)}
                              placeholder="Enter open password"
                              className="min-w-0 flex-1 rounded-xl border border-[#cfe2fb] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() => setShowExportPassword((s) => !s)}
                              aria-label={showExportPassword ? 'Hide password' : 'Show password'}
                              className="inline-flex min-h-[32px] min-w-[32px] cursor-pointer items-center justify-center rounded-xl border border-[#cfe2fb] bg-white text-slate-600 hover:bg-[#eef5ff]"
                            >
                              {showExportPassword ? (
                                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                          {pdfPassword.length === 0 ? (
                            <p className="text-[11px] font-semibold text-amber-900">
                              Enter a password or uncheck Protect PDF with password.
                            </p>
                          ) : (
                            <p className="text-[11px] leading-snug text-slate-600">
                              AES-256 open password encrypted locally in RAM and verified against bypass before download.
                            </p>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    pdfPasswordEnabled && (
                      <p className="flex items-start gap-1.5 text-[11px] font-semibold text-amber-900">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                        <span>
                          Password protection applies to PDF exports only — {exportFormat.toUpperCase()} files export unencrypted.
                        </span>
                      </p>
                    )
                  )}
                </div>
              )}
            </ModuleCard>

            <ModuleCard
              title="File Size"
              icon={HardDrive}
              badge={targetBytes === null ? 'Original' : `${currentLimitKb} KB`}
              open={openModules.fileSize}
              onToggle={() => toggleModule('fileSize')}
            >
              <div className="space-y-2.5 rounded-xl bg-[#f5f9ff] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[#155ec2]" aria-hidden="true" />
                    Limit
                  </span>
                  <div className="inline-flex gap-1 rounded-lg border border-[#dcebfa] bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => onTargetBytesChange(null)}
                      className={`min-h-[34px] cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold sm:min-h-0 sm:px-2 sm:py-0.5 ${
                        targetBytes === null ? 'bg-[#55abff] text-slate-950' : 'text-slate-600'
                      }`}
                    >
                      Original
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (targetBytes === null) onTargetBytesChange(1_000_000);
                      }}
                      className={`min-h-[34px] cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold sm:min-h-0 sm:px-2 sm:py-0.5 ${
                        targetBytes !== null ? 'bg-[#55abff] text-slate-950' : 'text-slate-600'
                      }`}
                    >
                      Cap size
                    </button>
                  </div>
                </div>

                {targetBytes !== null && (
                  <>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        aria-label="Target size slider"
                        min={100}
                        max={5000}
                        step={50}
                        value={Math.min(5000, Math.max(100, currentLimitKb))}
                        onChange={(e) => onTargetBytesChange(Number(e.target.value) * 1000)}
                        className="min-h-[32px] flex-1 cursor-pointer accent-[#155ec2] sm:min-h-0"
                      />
                      <div className="flex min-h-[34px] items-center gap-1 rounded-lg border border-[#cfe2fb] bg-white px-2 py-1 focus-within:border-[#155ec2] focus-within:ring-2 focus-within:ring-[#55abff] sm:min-h-0">
                        <input
                          id="custom-kb"
                          type="number"
                          inputMode="numeric"
                          aria-label="Target size in KB"
                          min={10}
                          max={50000}
                          value={editingCustomKb ? customKbText : String(currentLimitKb)}
                          onFocus={() => setEditingCustomKb(true)}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setCustomKbText(raw);
                            const kb = Number(raw);
                            if (raw.trim() !== '' && Number.isFinite(kb) && kb >= 10 && kb <= 50000) {
                              onTargetBytesChange(Math.round(kb) * 1000);
                            }
                          }}
                          onBlur={() => {
                            setEditingCustomKb(false);
                            const parsed = Number(customKbText);
                            const clamped =
                              customKbText.trim() !== '' && Number.isFinite(parsed)
                                ? Math.min(50000, Math.max(10, Math.round(parsed)))
                                : currentLimitKb;
                            setCustomKbText(String(clamped));
                            onTargetBytesChange(clamped * 1000);
                          }}
                          className="tabular-nums min-h-[28px] w-14 text-right text-xs font-bold text-slate-900 focus:outline-none lg:min-h-0"
                        />
                        <span className="text-[11px] font-semibold text-slate-500">KB</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-1">
                      {QUICK_KB_STEPS.map((step) => {
                        const active = Math.abs(targetBytes - step.bytes) < 50_000;
                        return (
                          <button
                            key={step.label}
                            type="button"
                            onClick={() => onTargetBytesChange(step.bytes)}
                            className={`tabular-nums min-h-[34px] cursor-pointer rounded-lg border py-1 text-[11px] font-bold transition-colors sm:min-h-0 ${
                              active
                                ? 'border-slate-900 bg-[#55abff] text-slate-950'
                                : 'border-[#dcebfa] bg-white text-slate-600 hover:bg-[#eef5ff]'
                            }`}
                          >
                            {step.label}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </ModuleCard>
          </fieldset>
        )}
      </div>

      {/* Bottom Sticky Navigation / Proximity Feedback / Download Action */}
      <div
        className={
          activeTab === 'export'
            ? 'space-y-2 border-t border-[#dcebfa] bg-[#f7faff] p-3'
            : 'hidden space-y-2 border-t border-[#dcebfa] bg-[#f7faff] p-3 lg:block'
        }
      >
        {activeTab === 'export' && preExportCheck && <PreExportCheckPanel controls={preExportCheck} />}

        {activeTab === 'export' && (exportProgress || pendingBlockedExport || receipt) && (
          <div aria-live="polite" className="sky-scrollbar space-y-2 lg:max-h-52 lg:overflow-y-auto">
            {exportProgress && (
              <div className="space-y-1.5 rounded-xl border border-[#93c5fd] bg-[#eef6ff] px-3 py-2 text-xs font-semibold text-[#155ec2]">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">{exportProgress}</span>
                  {exportStep && exportStep.total > 0 && (
                    <span className="tabular-nums shrink-0">
                      {Math.min(100, Math.round((exportStep.current / exportStep.total) * 100))}%
                    </span>
                  )}
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#cfe2fb]">
                  <div
                    className="h-full rounded-full bg-[#55abff] transition-[width] duration-150"
                    style={{
                      width:
                        exportStep && exportStep.total > 0
                          ? `${Math.min(100, Math.max(8, Math.round((exportStep.current / exportStep.total) * 100)))}%`
                          : '35%',
                    }}
                  />
                </div>
              </div>
            )}

            {pendingBlockedExport && onDownloadAnyway && (
              <div
                role="alert"
                className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950"
              >
                <div className="flex items-start gap-1.5 font-bold">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                  <span>Safety check paused download</span>
                </div>
                <p className="text-[11px] leading-relaxed text-amber-900">
                  {pendingBlockedExport.reason}
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onDownloadAnyway}
                    className="pop-pill-btn cursor-pointer rounded-lg bg-[#55abff] px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-[#70b9ff]"
                  >
                    Download anyway
                  </button>
                  {onDismissBlockedExport && (
                    <button
                      type="button"
                      onClick={onDismissBlockedExport}
                      className="cursor-pointer rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      Dismiss
                    </button>
                  )}
                </div>
              </div>
            )}

            {receipt && (
              <div
                className={`rd-receipt-in rounded-xl border px-3 py-2.5 text-xs ${
                  receipt.outdated
                    ? 'border-slate-200 bg-white text-slate-700'
                    : receipt.unverifiedOverride || receipt.readableSecrets !== undefined
                      ? 'border-amber-300 bg-amber-50 text-amber-950'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-950'
                }`}
              >
                <div dir="auto" className="break-all font-bold">
                  {receipt.outdated ? 'Earlier version' : 'Done'} ·{' '}
                  {receipt.fileCount > 1 ? `${receipt.fileCount} files` : receipt.filename}
                </div>
                <div className="tabular-nums mt-0.5 text-[11px]">
                  {formatBytes(receipt.totalBytes)}
                  {receipt.outdated && ' · Made before your last change'}
                </div>

                {receipt.targetBytes !== null &&
                  receipt.totalBytes > receipt.targetBytes && (
                    <p className="mt-1.5 rounded-lg border border-amber-300/80 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900">
                      Smallest readable export exceeded the {formatBytes(receipt.targetBytes)} target. Crop tighter or split pages to shrink further.
                    </p>
                  )}

                {receipt.lowRes && (
                  <p className="mt-1.5 rounded-lg border border-amber-300/80 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900">
                    Pages scaled below 900 px to fit — check small text before uploading.
                  </p>
                )}

                {receipt.readableSecrets !== undefined && (
                  <div className="mt-1.5 flex items-start gap-1.5 border-t border-amber-300/70 pt-1.5 text-[11px] font-semibold text-amber-900">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">{PRE_EXPORT_COPY.exportedAnyway(receipt.readableSecrets)}</span>
                  </div>
                )}
                {receipt.unverifiedOverride ? (
                  <div className="mt-1.5 flex items-start gap-1.5 border-t border-amber-300/70 pt-1.5 text-[11px] font-semibold text-amber-900">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Downloaded with safety override ({receipt.verification?.summaryText ?? 'unverified'}).
                    </span>
                  </div>
                ) : (
                  !receipt.outdated &&
                  receipt.verification?.passed && (
                    <div className="mt-1.5 flex items-start gap-1.5 border-t border-current/20 pt-1.5 text-[11px] font-semibold">
                      {/* A shield would read as an all-clear next to secrets that are still on the page. */}
                      {receipt.readableSecrets === undefined ? (
                        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span className="tabular-nums">
                        {PRE_EXPORT_COPY.fileCheckPassed} · {receipt.verification.summaryText}
                      </span>
                    </div>
                  )
                )}

                {receipt.files.length > 1 && onDownloadExportFile && (
                  <div className="mt-2 space-y-1.5 border-t border-slate-200 pt-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                      <span>Files ready ({receipt.files.length}):</span>
                      {onSaveExportAsZip && (
                        <button
                          type="button"
                          onClick={onSaveExportAsZip}
                          className="cursor-pointer rounded-md border border-[#cfe2fb] bg-white px-2 py-0.5 font-bold text-[#155ec2] hover:bg-[#eef5ff]"
                        >
                          Download all (.zip)
                        </button>
                      )}
                    </div>
                    <ul className="space-y-1">
                      {receipt.files.map((f, idx) => {
                        const meta = receipt.perFileSummaries?.[idx];
                        const hasIssue = Boolean(meta && (!meta.verificationPassed || meta.overBudget));
                        return (
                          <li
                            key={f.filename}
                            className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1 text-[11px] ${
                              hasIssue
                                ? 'border-amber-300 bg-amber-50/80 text-amber-950'
                                : 'border-slate-200 bg-white text-slate-800'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div dir="auto" className="truncate font-semibold">
                                {f.filename}
                              </div>
                              <div className="tabular-nums text-[10px] text-slate-600">
                                {formatBytes(meta?.bytes ?? f.blob.size)}
                                {meta?.overBudget ? ' · over limit' : ''}
                                {meta && !meta.verificationPassed ? ' · flagged' : ''}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onDownloadExportFile(f)}
                              className="shrink-0 cursor-pointer rounded-md border border-[#cfe2fb] bg-[#f5f9ff] px-2 py-0.5 font-bold text-[#155ec2] hover:bg-[#e4efff]"
                            >
                              Download
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {!receipt.outdated && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-current/15 pt-2.5">
                    <a
                      href="/check-pdf-redaction/"
                      target="_blank"
                      rel="noopener"
                      className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#cfe2fb] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#155ec2] transition-colors hover:border-[#55abff] hover:bg-[#eef5ff]"
                    >
                      <ScanSearch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Verify in Leak Checker
                    </a>
                    {onPrepareAnotherCopy && (
                      <button
                        type="button"
                        onClick={onPrepareAnotherCopy}
                        className="inline-flex min-h-[36px] flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-800 transition-colors hover:bg-slate-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        Prepare another copy
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
        {toolMode !== 'crop' && activeTab === 'watermark' && (
          <button
            type="button"
            onClick={() => {
              onTabChange('redact');
              onToolModeChange('redact');
            }}
            className="pop-pill-btn hidden w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#55abff] px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-[#70b9ff] lg:flex"
          >
            Next: Hide & Crop
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        {toolMode !== 'crop' && activeTab === 'redact' && (
          <button
            type="button"
            onClick={() => {
              onTabChange('export');
              onToolModeChange('inspect');
            }}
            className="pop-pill-btn hidden w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#55abff] px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-[#70b9ff] lg:flex"
          >
            Next: Export
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        {activeTab === 'export' && !isPaused && (
          <button
            ref={downloadButtonRef}
            type="button"
            disabled={exporting}
            onClick={onExport}
            title="Download exported file (Ctrl+S)"
            className="pop-pill-btn flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#55abff] px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-[#70b9ff] disabled:opacity-60"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {exportButtonLabel}
          </button>
        )}
      </div>
    </aside>
  );
}
