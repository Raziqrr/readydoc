import type { RedactionMode, WatermarkStyle } from '../lib/types';

export type PresetThumbKind =
  | WatermarkStyle
  | 'solid-black'
  | 'solid-white'
  | 'slate'
  | RedactionMode
  | 'size-500kb'
  | 'size-1mb'
  | 'size-2mb'
  | 'size-5mb';

interface PresetThumbProps {
  kind: PresetThumbKind;
  active?: boolean;
}

const SIZE_FILL: Record<'size-500kb' | 'size-1mb' | 'size-2mb' | 'size-5mb', number> = {
  'size-500kb': 8,
  'size-1mb': 14,
  'size-2mb': 21,
  'size-5mb': 28,
};

export function PresetThumb({ kind, active = false }: PresetThumbProps) {
  const frameStroke = active ? '#0f172a' : '#93c5fd';
  const frameFill = active ? '#ffffff' : '#f8fbff';
  const inkStroke = active ? '#155ec2' : '#3b82f6';

  return (
    <svg
      viewBox="0 0 42 28"
      width={42}
      height={28}
      aria-hidden="true"
      className="shrink-0 rounded-[5px]"
    >
      <rect x="0.75" y="0.75" width="40.5" height="26.5" rx="4" fill={frameFill} stroke={frameStroke} strokeWidth="1.5" />

      {/* Base mini ID/doc skeleton */}
      {(kind === 'palang' || kind === 'tiled' || kind === 'diagonal' || kind === 'stamp') && (
        <>
          <rect x="4" y="6" width="9" height="11" rx="1.5" fill="#dbeafe" />
          <rect x="16" y="7" width="19" height="2.5" rx="1" fill="#bfdbfe" />
          <rect x="16" y="12" width="14" height="2.5" rx="1" fill="#dbeafe" />
          <rect x="4" y="21" width="32" height="2" rx="1" fill="#e2e8f0" />
        </>
      )}

      {kind === 'palang' && (
        <>
          <line x1="1" y1="13" x2="17" y2="1" stroke={inkStroke} strokeWidth="1.6" />
          <line x1="1" y1="19" x2="25" y2="1" stroke={inkStroke} strokeWidth="1.6" />
        </>
      )}

      {kind === 'tiled' && (
        <g stroke={inkStroke} strokeWidth="1.2" opacity="0.85">
          <line x1="5" y1="10" x2="13" y2="5" />
          <line x1="20" y1="10" x2="28" y2="5" />
          <line x1="11" y1="21" x2="19" y2="16" />
          <line x1="26" y1="21" x2="34" y2="16" />
        </g>
      )}

      {kind === 'diagonal' && (
        <line x1="5" y1="24" x2="37" y2="4" stroke={inkStroke} strokeWidth="2.4" strokeLinecap="round" />
      )}

      {kind === 'stamp' && (
        <g>
          <rect x="21" y="15" width="16" height="8" rx="1.5" fill="#eff6ff" stroke={inkStroke} strokeWidth="1.3" />
          <line x1="24" y1="19" x2="34" y2="19" stroke={inkStroke} strokeWidth="1.5" strokeLinecap="round" />
        </g>
      )}

      {(kind === 'solid-black' || kind === 'solid-white' || kind === 'auto-bg' || kind === 'slate' || kind === 'pixelate') && (
        <>
          <rect x="4" y="5" width="22" height="2.2" rx="1" fill="#cbd5e1" />
          <rect x="4" y="10" width="14" height="2.2" rx="1" fill="#e2e8f0" />
          <rect x="4" y="21" width="28" height="2" rx="1" fill="#e2e8f0" />
          {kind === 'pixelate' ? (
            <g>
              <rect x="14" y="13" width="4" height="4" fill="#64748b" />
              <rect x="18" y="13" width="4" height="4" fill="#cbd5e1" />
              <rect x="22" y="13" width="4" height="4" fill="#334155" />
              <rect x="26" y="13" width="4" height="4" fill="#94a3b8" />
              <rect x="30" y="13" width="4" height="4" fill="#475569" />
            </g>
          ) : kind === 'auto-bg' ? (
            <g>
              <rect
                x="14"
                y="13"
                width="21"
                height="5"
                rx="1.5"
                fill="#e0f2fe"
                stroke="#0284c7"
                strokeWidth="1"
                strokeDasharray="2.5 1.5"
              />
              <line x1="17" y1="15.5" x2="22" y2="15.5" stroke="#0369a1" strokeWidth="1" strokeLinecap="round" opacity="0.7" />
              <line x1="25" y1="15.5" x2="32" y2="15.5" stroke="#0369a1" strokeWidth="1" strokeLinecap="round" opacity="0.45" />
            </g>
          ) : (
            <rect
              x="14"
              y="13"
              width="21"
              height="5"
              rx="1"
              fill={kind === 'solid-white' ? '#ffffff' : kind === 'slate' ? '#0f172a' : '#000000'}
              stroke={kind === 'solid-white' ? '#64748b' : 'none'}
              strokeWidth="1"
            />
          )}
        </>
      )}

      {(kind === 'size-500kb' || kind === 'size-1mb' || kind === 'size-2mb' || kind === 'size-5mb') && (
        <>
          <rect x="5" y="5" width="20" height="2.5" rx="1" fill="#cbd5e1" />
          <rect x="5" y="10" width="32" height="2" rx="1" fill="#e2e8f0" />
          <rect x="5" y="17.5" width="32" height="5" rx="2.5" fill="#e2e8f0" />
          <rect x="5" y="17.5" width={SIZE_FILL[kind]} height="5" rx="2.5" fill={inkStroke} />
        </>
      )}
    </svg>
  );
}
