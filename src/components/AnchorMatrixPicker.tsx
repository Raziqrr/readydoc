import { useRef } from 'react';
import type { WatermarkAnchor } from '../lib/types';
import { INSPECTOR_COPY } from '../copy/inspector';

interface AnchorPoint {
  key: string;
  label: string;
  anchor?: WatermarkAnchor;
  x: number;
  y: number;
}

const GRID_ANCHORS: AnchorPoint[] = [
  { key: 'tl', label: INSPECTOR_COPY.anchor.topLeft, anchor: 'tl', x: 0.32, y: 0.3 },
  { key: 'tc', label: INSPECTOR_COPY.anchor.topCenter, x: 0.5, y: 0.22 },
  { key: 'tr', label: INSPECTOR_COPY.anchor.topRight, anchor: 'tr', x: 0.68, y: 0.3 },
  { key: 'ml', label: INSPECTOR_COPY.anchor.middleLeft, x: 0.22, y: 0.5 },
  { key: 'center', label: INSPECTOR_COPY.anchor.center, anchor: 'center', x: 0.5, y: 0.5 },
  { key: 'mr', label: INSPECTOR_COPY.anchor.middleRight, x: 0.78, y: 0.5 },
  { key: 'bl', label: INSPECTOR_COPY.anchor.bottomLeft, anchor: 'bl', x: 0.32, y: 0.7 },
  { key: 'bc', label: INSPECTOR_COPY.anchor.bottomCenter, x: 0.5, y: 0.78 },
  { key: 'br', label: INSPECTOR_COPY.anchor.bottomRight, anchor: 'br', x: 0.68, y: 0.7 },
];

interface AnchorMatrixPickerProps {
  activeCornerAnchor?: WatermarkAnchor;
  defaultCornerAnchor: WatermarkAnchor;
  posX: number;
  posY: number;
  hasCustomPos: boolean;
  onSelectPresetAnchor: (anchor: WatermarkAnchor) => void;
  onChangeCustomPos: (x: number, y: number) => void;
}

export function AnchorMatrixPicker({
  activeCornerAnchor,
  defaultCornerAnchor,
  posX,
  posY,
  hasCustomPos,
  onSelectPresetAnchor,
  onChangeCustomPos,
}: AnchorMatrixPickerProps) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const resolvedAnchor = activeCornerAnchor ?? defaultCornerAnchor;

  function updateFromPointer(clientX: number, clientY: number) {
    const el = frameRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.min(0.95, Math.max(0.05, (clientX - rect.left) / rect.width));
    const ny = Math.min(0.95, Math.max(0.05, (clientY - rect.top) / rect.height));
    onChangeCustomPos(Number(nx.toFixed(2)), Number(ny.toFixed(2)));
  }

  function releasePointer(target: HTMLDivElement, pointerId: number) {
    if (activePointerIdRef.current === pointerId) {
      activePointerIdRef.current = null;
    }
    if (target.hasPointerCapture(pointerId)) {
      target.releasePointerCapture(pointerId);
    }
  }

  return (
    <div
      ref={frameRef}
      role="group"
      aria-label={INSPECTOR_COPY.anchor.grid}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        activePointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromPointer(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (activePointerIdRef.current !== e.pointerId) return;
        updateFromPointer(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        releasePointer(e.currentTarget, e.pointerId);
      }}
      onPointerCancel={(e) => {
        releasePointer(e.currentTarget, e.pointerId);
      }}
      className="relative h-[104px] w-[108px] shrink-0 touch-none cursor-crosshair select-none rounded-xl border border-slate-300 bg-[#f5f9ff] p-2 shadow-inner sm:h-[84px] sm:w-[96px] sm:p-1.5"
    >
      {/* Blueprint alignment crosshairs */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-2 sm:inset-1.5">
        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-[#cfe2fb]" />
        <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-[#cfe2fb]" />
        <div className="h-full w-full rounded border border-dashed border-[#bdd8fc]" />
      </div>

      {/* 3x3 Snap Nodes */}
      <div className="relative z-10 grid h-full w-full grid-cols-3 grid-rows-3 place-items-center">
        {GRID_ANCHORS.map((pt) => {
          const isMatchedAnchor = !hasCustomPos && pt.anchor === resolvedAnchor;
          const isMatchedCustom =
            hasCustomPos && Math.abs(posX - pt.x) <= 0.03 && Math.abs(posY - pt.y) <= 0.03;
          const active = isMatchedAnchor || isMatchedCustom;

          return (
            <button
              key={pt.key}
              type="button"
              title={pt.label}
              aria-label={INSPECTOR_COPY.anchor.snapTo(pt.label)}
              aria-pressed={active}
              onClick={() => {
                if (pt.anchor) {
                  onSelectPresetAnchor(pt.anchor);
                } else {
                  onChangeCustomPos(pt.x, pt.y);
                }
              }}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm focus-visible:ring-2 focus-visible:ring-[#155ec2] sm:h-6 sm:w-6"
            >
              <span
                className={`block rounded-full transition-[width,height,background-color,transform] duration-150 ${
                  active
                    ? 'h-2.5 w-2.5 border border-slate-900 bg-[#55abff] shadow-[0_1px_0_#0f172a]'
                    : 'h-1.5 w-1.5 bg-slate-500 hover:scale-125 hover:bg-[#155ec2]'
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Live XY Position Reticle when freely dragged away from snap points */}
      {hasCustomPos && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute z-20 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-slate-900 bg-[#ffde59] shadow-xs"
          style={{ left: `${posX * 100}%`, top: `${posY * 100}%` }}
        />
      )}
    </div>
  );
}
