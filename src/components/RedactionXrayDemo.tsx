import { useId, useRef, useState } from 'react';
import { ArrowRight, MoveHorizontal, ScanSearch } from 'lucide-react';
import { LEAK_CHECKER_COPY } from '../copy/leakChecker';

interface RedactionXrayDemoProps {
  onTrySample?: () => void;
}

function renderLayer(xray: boolean) {
  return (
    <div
      className={`relative flex h-full w-full flex-col justify-between overflow-hidden rounded-xl border p-3.5 shadow-sm sm:p-4 ${
        xray
          ? 'border-[#155ec2] bg-[#f4f8ff] text-slate-900'
          : 'border-slate-300 bg-white text-slate-900'
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <div className="min-w-0">
          <div className="font-display truncate text-[11px] font-bold tracking-wide text-slate-900">
            METRO TRUST
          </div>
          <div className="truncate text-[10px] font-medium text-slate-600">
            Monthly Statement · Synthetic
          </div>
        </div>
        <span
          className={`shrink-0 whitespace-nowrap rounded-lg px-2 py-0.5 text-[10px] font-bold ${
            xray ? 'bg-red-100 text-red-900' : 'bg-slate-100 text-slate-700'
          }`}
        >
          {xray ? '2 leaks exposed' : 'Black box drawn'}
        </span>
      </div>

      <div className="my-2 space-y-2 text-[11px] sm:text-xs">
        <div className="grid min-h-[30px] grid-cols-[50px_minmax(0,1fr)] items-center gap-1.5 rounded-lg bg-slate-50 px-2 py-1.5 sm:grid-cols-[66px_minmax(0,1fr)] sm:gap-2 sm:px-2.5">
          <span className="shrink-0 font-medium text-slate-600">Account</span>
          {xray ? (
            <span className="tabular-nums inline-block w-fit whitespace-nowrap rounded bg-[#bfdbfe] px-1.5 text-[10px] font-bold text-[#0f172a] ring-1 ring-[#155ec2]/40 sm:text-xs">
              4829-7710-9012
            </span>
          ) : (
            <span
              aria-hidden="true"
              className="inline-block h-4 w-[108px] rounded-[2px] bg-[#0f172a] sm:w-[132px]"
            />
          )}
        </div>

        <div className="grid min-h-[30px] grid-cols-[50px_minmax(0,1fr)] items-center gap-1.5 rounded-lg bg-slate-50 px-2 py-1.5 sm:grid-cols-[66px_minmax(0,1fr)] sm:gap-2 sm:px-2.5">
          <span className="shrink-0 font-medium text-slate-600">Routing</span>
          {xray ? (
            <span className="tabular-nums inline-block w-fit whitespace-nowrap rounded bg-[#bfdbfe] px-1.5 text-[10px] font-bold text-[#0f172a] ring-1 ring-[#155ec2]/40 sm:text-xs">
              0210-000-21
            </span>
          ) : (
            <span
              aria-hidden="true"
              className="inline-block h-4 w-[86px] rounded-[2px] bg-[#0f172a] sm:w-[106px]"
            />
          )}
        </div>

        <div className="flex min-h-[24px] items-center justify-between gap-2 px-2 py-0.5 sm:px-2.5">
          <span className="shrink-0 font-medium text-slate-600">Balance</span>
          <span className="tabular-nums whitespace-nowrap font-bold text-slate-900">$14,820.50</span>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-2 text-[10px] font-medium text-slate-600 min-[360px]:justify-between">
        <span className="hidden truncate min-[360px]:inline">{xray ? 'Selectable text' : 'Hidden visually'}</span>
        <span className="shrink-0 whitespace-nowrap">{xray ? 'Text layer intact' : 'Overlay only'}</span>
      </div>
    </div>
  );
}

/**
 * Zero-network interactive demo showing why drawing a black rectangle in a basic
 * PDF viewer leaves selectable digits underneath. Rendered synchronously during
 * SSR with fixed height to keep CLS at 0.
 */
export function RedactionXrayDemo({ onTrySample }: RedactionXrayDemoProps = {}) {
  const [splitPct, setSplitPct] = useState(40);
  const [rangeFocusVisible, setRangeFocusVisible] = useState(false);
  const sliderId = useId();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const scrubModeRef = useRef<'none' | 'mouse' | 'handle'>('none');

  const updateSplitFromClientX = (clientX: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.round(Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100)));
    setSplitPct(pct);
  };

  return (
    <div className="mt-5 rounded-2xl border border-[#cfe2fb] bg-[#e8f2ff] bg-[radial-gradient(#b6d4fb_1px,transparent_1px)] [background-size:14px_14px] p-3.5 sm:p-5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#bdd8fc] bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#155ec2]">
          <ScanSearch className="h-3.5 w-3.5" aria-hidden="true" />
          {LEAK_CHECKER_COPY.demo.title}
        </span>
        <span className="text-[11px] font-semibold text-slate-700">
          {LEAK_CHECKER_COPY.demo.help}
        </span>
      </div>

      <div className="mx-auto w-full max-w-[420px]">
      <div className="mb-1.5 flex items-center justify-between px-2 text-[10px] font-bold sm:px-3.5">
        <span
          className={`rounded-lg border border-[#0f172a] bg-[#0f172a] px-2 py-0.5 text-white transition-opacity ${
            splitPct <= 5 ? 'opacity-40' : 'opacity-100'
          }`}
        >
          {LEAK_CHECKER_COPY.demo.cover}
        </span>
        <span
          className={`rounded-lg border border-[#155ec2] bg-white px-2 py-0.5 text-[#155ec2] transition-opacity ${
            splitPct >= 95 ? 'opacity-40' : 'opacity-100'
          }`}
        >
          {LEAK_CHECKER_COPY.demo.search}
        </span>
      </div>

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
          <div className="relative h-[212px] w-full sm:h-[224px]">
            {/* Base layer (right): X-Ray revealing selectable hidden text */}
            <div className="absolute inset-0">{renderLayer(true)}</div>
            {/* Clipped overlay (left): fake black rectangle covering the same text */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
            >
              {renderLayer(false)}
            </div>
          </div>

          <label htmlFor={sliderId} className="sr-only">
            {LEAK_CHECKER_COPY.demo.slider}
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
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-medium text-slate-700">
          {LEAK_CHECKER_COPY.demo.note}
        </p>
        {onTrySample && (
          <button
            type="button"
            onClick={onTrySample}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-900 bg-white px-3 py-1.5 text-xs font-bold text-slate-950 shadow-[0_2px_0_#0f172a] transition-colors hover:bg-[#ffde59]"
          >
            {LEAK_CHECKER_COPY.demo.trySample}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
