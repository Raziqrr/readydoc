import { useId, useRef, useState } from 'react';
import { ArrowRight, MoveHorizontal, ShieldCheck } from 'lucide-react';
import { SPECIMEN_ID } from '../lib/specimenData';
import type { RedactionMode, WatermarkStyle } from '../lib/types';
import type { InspectorTab } from './InspectorPanel';
import { COMMON_COPY } from '../copy/common';

interface IntakeSpecimenPreviewProps {
  activeTab: InspectorTab;
  watermarkStyle: WatermarkStyle;
  redactionMode: RedactionMode;
  redactionColor: string;
  targetBytes: number | null;
  ingesting: boolean;
  ingestMessage?: string | null;
  onTrySample: () => void;
}

const SIZE_METRICS: Record<number, { cap: string; out: string; ratio: number; reduction: string; pages: [string, string, string] }> = {
  500_000: { cap: COMMON_COPY.sizes.under500kb, out: '430 KB', ratio: 14, reduction: '-95%', pages: ['160 KB', '145 KB', '125 KB'] },
  1_000_000: { cap: COMMON_COPY.sizes.under1mb, out: '840 KB', ratio: 22, reduction: '-90%', pages: ['310 KB', '290 KB', '240 KB'] },
  2_000_000: { cap: COMMON_COPY.sizes.under2mb, out: '1.6 MB', ratio: 38, reduction: '-81%', pages: ['580 KB', '540 KB', '480 KB'] },
  5_000_000: { cap: COMMON_COPY.sizes.under5mb, out: '3.1 MB', ratio: 62, reduction: '-63%', pages: ['1.2 MB', '1.0 MB', '900 KB'] },
};

function renderSpecimenCardContent(portraitUrl: string) {
  return (
    <div className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-xl border border-slate-300 bg-[#f9fbfe] p-3.5 text-slate-900 shadow-sm sm:p-4">
      {/* Subtle guilloche background lines */}
      <svg
        viewBox="0 0 320 200"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.14]"
        preserveAspectRatio="none"
      >
        <path d="M-20 45 Q 80 10 180 55 T 350 40" fill="none" stroke="#155ec2" strokeWidth="1" />
        <path d="M-20 70 Q 90 35 190 80 T 350 65" fill="none" stroke="#155ec2" strokeWidth="0.9" />
        <path d="M-20 140 Q 100 105 210 148 T 350 130" fill="none" stroke="#155ec2" strokeWidth="0.8" />
        <circle cx="268" cy="64" r="34" fill="none" stroke="#55abff" strokeWidth="0.8" />
        <circle cx="268" cy="64" r="24" fill="none" stroke="#55abff" strokeWidth="0.8" />
      </svg>

      {/* Top official header bar */}
      <div className="relative flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <div className="flex min-w-0 items-center gap-2">
          <div className="h-3.5 w-3.5 shrink-0 rounded-sm bg-[#155ec2]" />
          <span className="font-display truncate text-[11px] font-bold tracking-[0.06em] text-[#155ec2]">
            <span className="sm:hidden">{SPECIMEN_ID.shortHeader}</span>
            <span className="hidden sm:inline">{SPECIMEN_ID.fullHeader}</span>
          </span>
        </div>
        <span className="shrink-0 whitespace-nowrap text-[10px] font-semibold text-slate-600">
          {SPECIMEN_ID.badge}
        </span>
      </div>

      {/* Middle body: real portrait + EMV chip + card fields */}
      <div className="relative my-2 flex items-center gap-3 sm:gap-3.5">
        <div className="relative h-[86px] w-[68px] shrink-0 overflow-hidden rounded-lg border border-slate-300 bg-[#dce6f2] sm:h-[98px] sm:w-[76px]">
          <img
            src={portraitUrl}
            alt="Synthetic portrait specimen"
            width={76}
            height={98}
            className="h-full w-full object-cover object-top"
          />
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-semibold tracking-wide text-slate-600">CARD NUMBER</div>
              <div className="tabular-nums text-xs font-bold tracking-tight text-slate-900 sm:text-sm">
                {SPECIMEN_ID.cardNumber}
              </div>
            </div>
            {/* Metallic EMV contact chip */}
            <svg viewBox="0 0 28 20" width={26} height={18} aria-hidden="true" className="shrink-0">
              <rect x="0.5" y="0.5" width="27" height="19" rx="3" fill="#fde68a" stroke="#b45309" strokeWidth="1" />
              <line x1="9" y1="1" x2="9" y2="19" stroke="#b45309" strokeWidth="0.7" />
              <line x1="19" y1="1" x2="19" y2="19" stroke="#b45309" strokeWidth="0.7" />
              <line x1="1" y1="10" x2="27" y2="10" stroke="#b45309" strokeWidth="0.7" />
            </svg>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="text-[10px] font-semibold tracking-wide text-slate-600">HOLDER NAME</div>
              <div className="truncate text-[11px] font-bold text-slate-800 sm:text-xs">{SPECIMEN_ID.holderName}</div>
            </div>
            <div>
              <div className="text-[10px] font-semibold tracking-wide text-slate-600">VALID THRU</div>
              <div className="tabular-nums text-[11px] font-semibold text-slate-700">{SPECIMEN_ID.validThru}</div>
            </div>
          </div>

          <div>
            <div className="text-[10px] font-semibold tracking-wide text-slate-600">ADDRESS</div>
            <div className="truncate text-[11px] font-medium text-slate-600">{SPECIMEN_ID.address}</div>
          </div>
        </div>
      </div>

      {/* Bottom OCR-B Machine-Readable Strip */}
      <div className="tabular-nums relative truncate rounded border border-slate-200 bg-slate-100/80 px-2 py-1 text-[10px] font-semibold tracking-[0.12em] text-slate-600">
        {SPECIMEN_ID.mrz}
      </div>
    </div>
  );
}

function renderStatementContent(redactBarStyle: 'none' | 'solid' | 'pixelate' | 'auto-bg', redactionColor: string) {
  const showMask = redactBarStyle !== 'none';
  const fillColor = redactionColor.toLowerCase() === '#ffffff' ? '#ffffff' : redactionColor;
  const barBorder = redactionColor.toLowerCase() === '#ffffff' ? '1px solid #64748b' : 'none';

  const maskBox = (widthClass: string) =>
    redactBarStyle === 'pixelate' ? (
      <span
        aria-hidden="true"
        className={`inline-block h-3.5 ${widthClass} rounded-[2px] align-middle`}
        style={{
          backgroundImage:
            'repeating-conic-gradient(#334155 0% 25%, #94a3b8 0% 50%, #475569 50% 75%, #cbd5e1 75%)',
          backgroundSize: '6px 6px',
        }}
      />
    ) : redactBarStyle === 'auto-bg' ? (
      <span
        aria-hidden="true"
        className={`inline-block h-3.5 ${widthClass} rounded-[2px] border border-dashed border-sky-400 bg-slate-50 align-middle`}
      />
    ) : (
      <span
        aria-hidden="true"
        className={`inline-block h-3.5 ${widthClass} rounded-[2px] align-middle`}
        style={{ backgroundColor: fillColor, border: barBorder }}
      />
    );

  return (
    <div className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-xl border border-slate-300 bg-white p-3.5 text-slate-900 shadow-sm sm:p-4">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <div className="min-w-0">
          <div className="font-display truncate text-[11px] font-bold tracking-wide text-slate-900">
            METRO TRUST
          </div>
          <div className="truncate text-[10px] font-medium text-slate-600">
            Monthly Summary · Specimen
          </div>
        </div>
        <span
          className={`w-[92px] shrink-0 whitespace-nowrap rounded-lg px-2 py-0.5 text-center text-[10px] font-bold ${
            showMask ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'
          }`}
        >
          {showMask ? 'Pixels only' : 'Selectable'}
        </span>
      </div>

      <div className="my-2.5 space-y-2 text-[11px] sm:text-xs">
        <div className="grid min-h-[28px] grid-cols-[56px_minmax(0,1fr)] items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 sm:grid-cols-[64px_minmax(0,1fr)]">
          <span className="shrink-0 font-medium text-slate-600">Account</span>
          {showMask ? maskBox('w-full max-w-[144px]') : <span className="tabular-nums whitespace-nowrap font-bold text-slate-900">4829-7710-9012</span>}
        </div>
        <div className="grid min-h-[28px] grid-cols-[56px_minmax(0,1fr)] items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 sm:grid-cols-[64px_minmax(0,1fr)]">
          <span className="shrink-0 font-medium text-slate-600">Routing</span>
          {showMask ? maskBox('w-full max-w-[120px]') : <span className="tabular-nums whitespace-nowrap font-semibold text-slate-900">0210-000-21</span>}
        </div>
        <div className="flex min-h-[26px] items-center justify-between gap-2 px-2.5 py-0.5">
          <span className="shrink-0 font-medium text-slate-600">Balance</span>
          <span className="tabular-nums whitespace-nowrap font-bold text-slate-900">$14,820.50</span>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-[10px] font-medium text-slate-600">
        <span>Page 1 of 1</span>
        <span>{showMask ? '0 text layer' : 'Raw PDF'}</span>
      </div>
    </div>
  );
}

function renderCompressPackContent(
  variant: 'raw' | 'compressed',
  metrics: { cap: string; out: string; ratio: number; reduction: string; pages: [string, string, string] }
) {
  const isCompressed = variant === 'compressed';
  const rows = [
    { name: '1. Identity Card', rawSize: '3.6 MB', optSize: metrics.pages[0], rawPct: 92 },
    { name: '2. Utility Bill', rawSize: '2.7 MB', optSize: metrics.pages[1], rawPct: 72 },
    { name: '3. Bank Statement', rawSize: '2.1 MB', optSize: metrics.pages[2], rawPct: 58 },
  ];

  return (
    <div className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-xl border border-slate-300 bg-white p-3 text-slate-900 shadow-sm sm:p-3.5">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
        <div className="min-w-0">
          <div className="font-display truncate text-[11px] font-bold tracking-wide text-slate-900">
            PORTAL PDF PACK
          </div>
          <div className="tabular-nums truncate text-[10px] font-medium text-slate-600">
            {isCompressed ? `${metrics.cap} · ${metrics.reduction}` : '300 DPI Camera Scans'}
          </div>
        </div>
        <span
          className={`w-[96px] shrink-0 whitespace-nowrap rounded-lg px-2 py-0.5 text-center text-[10px] font-bold ${
            isCompressed ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'
          }`}
        >
          {isCompressed ? `${metrics.out} · OK` : '8.4 MB · Cap'}
        </span>
      </div>

      <div className="my-1.5 space-y-1.5 text-[11px]">
        {rows.map((r) => (
          <div key={r.name} className="rounded-lg bg-slate-50 px-2 py-1">
            <div className="flex items-center justify-between gap-2 font-medium">
              <span className="truncate text-slate-700">{r.name}</span>
              <span className={`tabular-nums shrink-0 font-bold ${isCompressed ? 'text-[#155ec2]' : 'text-red-700'}`}>
                {isCompressed ? r.optSize : r.rawSize}
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full rounded-full transition-[width,background-color] duration-200 ${
                  isCompressed ? 'bg-[#155ec2]' : 'bg-red-400'
                }`}
                style={{ width: `${isCompressed ? metrics.ratio : r.rawPct}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between border-t border-slate-200 pt-1.5 text-[10px] font-medium text-slate-600">
        <span>3 pages merged</span>
        <span>{isCompressed ? 'EXIF stripped · Crisp' : 'GPS EXIF + Raw RGB'}</span>
      </div>
    </div>
  );
}

export function IntakeSpecimenPreview({
  activeTab,
  watermarkStyle,
  redactionMode,
  redactionColor,
  targetBytes,
  ingesting,
  ingestMessage = null,
  onTrySample,
}: IntakeSpecimenPreviewProps) {
  const defaultSplit = (tab: InspectorTab, style: WatermarkStyle) => {
    if (tab === 'redact' || tab === 'export') return 54;
    if (style === 'diagonal') return 82;
    if (style === 'stamp') return 100;
    return 58;
  };
  const viewKey = activeTab === 'watermark' ? `watermark:${watermarkStyle}` : activeTab;
  const [splitPct, setSplitPct] = useState<number>(() => defaultSplit(activeTab, watermarkStyle));
  const [prevViewKey, setPrevViewKey] = useState<string>(viewKey);
  if (prevViewKey !== viewKey) {
    setPrevViewKey(viewKey);
    setSplitPct(defaultSplit(activeTab, watermarkStyle));
  }
  const sliderId = useId();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const scrubModeRef = useRef<'none' | 'mouse' | 'handle'>('none');
  const [rangeFocusVisible, setRangeFocusVisible] = useState(false);

  const updateSplitFromClientX = (clientX: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.round(Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100)));
    setSplitPct(pct);
  };

  // Default Compress intake demo to 1 MB when `/` starts on Original (null) so savings stay visible.
  const resolvedSize = SIZE_METRICS[targetBytes ?? 1_000_000] ?? SIZE_METRICS[1_000_000];
  const redactMode: 'solid' | 'pixelate' | 'auto-bg' =
    redactionMode === 'pixelate'
      ? 'pixelate'
      : redactionMode === 'auto-bg'
        ? 'auto-bg'
        : 'solid';

  const statusLine =
    activeTab === 'redact'
      ? `${
          redactMode === 'pixelate'
            ? COMMON_COPY.cover.blockBlur
            : redactMode === 'auto-bg'
              ? 'Match Paper Erase'
              : 'Flattened Redact'
        } · 0 digits left`
      : activeTab === 'export'
        ? `8.4 MB → ${resolvedSize.out} (${resolvedSize.reduction})`
        : watermarkStyle === 'palang'
          ? 'Cross-line corner rails'
          : watermarkStyle === 'tiled'
            ? 'Full tiled grid'
            : watermarkStyle === 'diagonal'
              ? 'Center diagonal sash'
              : 'Verified corner stamp';

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-[#cfe2fb] bg-[#e8f2ff] bg-[radial-gradient(#b6d4fb_1px,transparent_1px)] [background-size:14px_14px] p-3.5 sm:p-4">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-300 bg-white/95 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
          0 bytes uploaded
        </span>
        <span className="whitespace-nowrap text-[11px] font-semibold text-[#155ec2]">
          <span className="sm:hidden">Drag to compare</span>
          <span className="hidden sm:inline">Drag line to compare</span>
        </span>
      </div>

      {/* Label strip outside clip container so pills never truncate */}
      <div className="mb-1.5 flex items-center justify-between px-2 text-[10px] font-bold sm:px-3.5">
        <span
          className={`rounded-lg border border-[#0f172a] bg-[#0f172a] px-2 py-0.5 text-white shadow-xs transition-opacity ${
            splitPct <= 5 ? 'opacity-40' : 'opacity-100'
          }`}
        >
          After
        </span>
        <span
          className={`rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-slate-700 shadow-xs transition-opacity ${
            splitPct >= 95 ? 'opacity-40' : 'opacity-100'
          }`}
        >
          Original
        </span>
      </div>

      {/* Interactive Before / After Proof Card Stage — divider & clip share identical box */}
      <div className="px-2 sm:px-3.5">
      <div
        ref={stageRef}
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse') return;
          scrubModeRef.current = 'mouse';
          e.currentTarget.setPointerCapture(e.pointerId);
          updateSplitFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (scrubModeRef.current !== 'mouse') return;
          updateSplitFromClientX(e.clientX);
        }}
        onPointerUp={(e) => {
          scrubModeRef.current = 'none';
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onPointerCancel={(e) => {
          scrubModeRef.current = 'none';
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        className="relative touch-pan-y select-none"
      >
        <div className="relative h-[252px] w-full sm:aspect-[16/10] sm:h-auto sm:min-h-[228px]">
          {/* Layer 1 (Base): Original Unprotected Specimen (right side) */}
          <div className="absolute inset-0">
            {activeTab === 'redact'
              ? renderStatementContent('none', '#000000')
              : activeTab === 'export'
                ? renderCompressPackContent('raw', resolvedSize)
                : renderSpecimenCardContent(SPECIMEN_ID.portraitUrl)}
          </div>

          {/* Layer 2 (Clipped Top): Protected / Processed Output (After, left side) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
          >
            {activeTab === 'redact'
              ? renderStatementContent(redactMode, redactionColor)
              : activeTab === 'export'
                ? renderCompressPackContent('compressed', resolvedSize)
                : renderSpecimenCardContent(SPECIMEN_ID.portraitUrl)}

            {/* Dynamic Watermark Overlays (clipped to the rounded card so lines reach edges cleanly) */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
              {activeTab === 'watermark' && watermarkStyle === 'palang' && (
                <svg
                  viewBox="0 0 320 200"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
                >
                  {/* Parallel rails extend past card bounds at exact -0.7 slope (36px gap) through (78, 31.8) / (78, 67.8). */}
                  <line x1="-120" y1="170.4" x2="220" y2="-67.6" stroke="#155ec2" strokeWidth="2.6" strokeOpacity="0.88" />
                  <line x1="-120" y1="206.4" x2="260" y2="-59.6" stroke="#155ec2" strokeWidth="2.6" strokeOpacity="0.88" />
                  <text
                    x="78"
                    y="49"
                    transform="rotate(-35 78 49)"
                    fontSize="10.5"
                    fontWeight="800"
                    fill="#155ec2"
                    textAnchor="middle"
                    letterSpacing="1.2"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    BANK KYC ONLY
                  </text>
                </svg>
              )}

              {activeTab === 'watermark' && watermarkStyle === 'tiled' && (
                <svg
                  viewBox="0 0 320 200"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
                >
                  {[
                    [65, 48],
                    [175, 48],
                    [270, 48],
                    [45, 118],
                    [155, 118],
                    [255, 118],
                    [95, 174],
                    [215, 174],
                  ].map(([x, y], idx) => (
                    <text
                      key={idx}
                      x={x}
                      y={y}
                      transform={`rotate(-26 ${x} ${y})`}
                      fontSize="9.5"
                      fontWeight="800"
                      fill="#155ec2"
                      fillOpacity="0.46"
                      textAnchor="middle"
                      letterSpacing="0.9"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      BANK KYC · 18 DEC
                    </text>
                  ))}
                </svg>
              )}

              {activeTab === 'watermark' && watermarkStyle === 'diagonal' && (
                <svg
                  viewBox="0 0 320 200"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
                >
                  <g transform="rotate(-31 160 100)">
                    <rect x="-40" y="84" width="400" height="32" fill="#155ec2" fillOpacity="0.16" />
                    <text
                      x="160"
                      y="104"
                      fontSize="13"
                      fontWeight="800"
                      fill="#155ec2"
                      fillOpacity="0.86"
                      textAnchor="middle"
                      letterSpacing="1.8"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      FOR VERIFICATION ONLY
                    </text>
                  </g>
                </svg>
              )}

              {activeTab === 'watermark' && watermarkStyle === 'stamp' && (
                <div className="pointer-events-none absolute right-3 bottom-8 rotate-[-4deg] rounded-lg border-2 border-[#155ec2] bg-white/90 px-2.5 py-1 text-center shadow-xs">
                  <div className="font-display text-[10px] font-bold tracking-wide text-[#155ec2]">
                    VERIFIED · BANK KYC
                  </div>
                  <div className="tabular-nums text-[10px] font-semibold text-slate-600">{SPECIMEN_ID.stampDate}</div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Accessible Full End-to-End Scrub Slider (0–100); touch swipes pass through */}
        <label htmlFor={sliderId} className="sr-only">
          Compare ReadyDoc protected output (left) with original specimen (right)
        </label>
        <input
          id={sliderId}
          type="range"
          min={0}
          max={100}
          value={splitPct}
          onChange={(e) => setSplitPct(Number(e.target.value))}
          onFocus={(e) => setRangeFocusVisible(e.currentTarget.matches(':focus-visible'))}
          onBlur={() => setRangeFocusVisible(false)}
          className="pointer-events-none absolute top-1/2 left-0 h-11 w-full -translate-y-1/2 opacity-0"
        />

        {/* Full-width Divider hairline + 44x44 touch-none handle (travels past both card edges: 0% to 100%) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-[#0f172a]"
          style={{ left: `${splitPct}%` }}
        >
          <div
            role="presentation"
            onPointerDown={(e) => {
              e.stopPropagation();
              scrubModeRef.current = 'handle';
              e.currentTarget.setPointerCapture(e.pointerId);
              updateSplitFromClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (scrubModeRef.current !== 'handle') return;
              updateSplitFromClientX(e.clientX);
            }}
            onPointerUp={(e) => {
              scrubModeRef.current = 'none';
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            }}
            onPointerCancel={(e) => {
              scrubModeRef.current = 'none';
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            }}
            className="pointer-events-auto absolute top-1/2 left-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 touch-none cursor-ew-resize items-center justify-center"
          >
            <div
              className={`flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#0f172a] bg-[#ffde59] text-slate-950 shadow-sm ${
                rangeFocusVisible ? 'ring-2 ring-[#155ec2] ring-offset-2' : ''
              }`}
            >
              <MoveHorizontal className="h-3.5 w-3.5" />
            </div>
          </div>
        </div>
      </div>
      </div>

      {/* Interactive status + 1-click editor launcher */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-semibold text-slate-700">{statusLine}</p>
        <button
          type="button"
          data-rd-sample-trigger="specimen"
          disabled={ingesting}
          onClick={onTrySample}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-900 bg-white px-3 py-1.5 text-xs font-bold text-slate-950 shadow-[0_2px_0_#0f172a] transition-colors hover:bg-[#ffde59] disabled:opacity-60"
        >
          {ingesting
            ? ingestMessage ?? 'Opening sample…'
            : activeTab === 'redact'
              ? 'Edit sample statement'
              : activeTab === 'export'
                ? 'Compress sample'
                : 'Edit sample ID'}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
