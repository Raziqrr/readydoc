import type { CompressionTarget, WatermarkAnchor, WatermarkLayer, WatermarkStyle } from './types';

export const WATERMARK_ANCHOR_POSITIONS: Record<WatermarkAnchor, { x: number; y: number }> = {
  tl: { x: 0.32, y: 0.3 },
  tr: { x: 0.68, y: 0.3 },
  center: { x: 0.5, y: 0.5 },
  bl: { x: 0.32, y: 0.7 },
  br: { x: 0.68, y: 0.7 },
};

/**
 * Resolves the canonical normalized position (0..1) of a watermark layer,
 * falling back to style/corner defaults when custom posX/posY have not been dragged.
 */
export function getDefaultWatermarkPos(layer: WatermarkLayer): { x: number; y: number } {
  if (layer.posX !== undefined && layer.posY !== undefined) {
    return { x: layer.posX, y: layer.posY };
  }
  if (layer.style === 'diagonal' || layer.style === 'tiled' || layer.palangSpan === 'full') {
    return { x: 0.5, y: 0.5 };
  }
  const anchor = layer.cornerAnchor ?? (layer.style === 'stamp' ? 'br' : 'tl');
  return WATERMARK_ANCHOR_POSITIONS[anchor];
}

export interface WatermarkTypeOption {
  style: WatermarkStyle;
  label: string;
  hint: string;
}

export const WATERMARK_TYPES: WatermarkTypeOption[] = [
  { style: 'palang', label: 'Cross-line', hint: 'Parallel rails' },
  { style: 'tiled', label: 'Tiled grid', hint: 'Repeat across page' },
  { style: 'diagonal', label: 'Diagonal banner', hint: 'Single center slash' },
  { style: 'stamp', label: 'Corner seal', hint: 'Boxed stamp' },
];

/** Watermark layers a new document starts with: none, unless the page is a watermark tool. */
export function startingLayers(style: WatermarkStyle, enabled: boolean, dateText: string): WatermarkLayer[] {
  return enabled ? [buildLayerForStyle(style, dateText)] : [];
}

/** Layers left once a page is deleted: one made for that page alone goes with it. */
export function layersWithoutPage(layers: readonly WatermarkLayer[], pageId: string): WatermarkLayer[] {
  return layers.filter(({ pageScope, pageRange, pageIds = [] }) => {
    const isPinned = pageScope === 'selected' && !pageRange?.trim() && pageIds.length > 0;
    return !isPinned || pageIds.some((id) => id !== pageId);
  });
}

export function buildLayerForStyle(style: WatermarkStyle, dateText: string): WatermarkLayer {
  if (style === 'tiled') {
    return {
      id: createLayerId('tiled'),
      name: 'Tiled grid',
      enabled: true,
      style: 'tiled',
      text: 'FOR VERIFICATION ONLY',
      recipient: '',
      dateText,
      includeDate: true,
      fontSize: 18,
      color: '#0f172a',
      opacity: 0.18,
      angle: -32,
      spacing: 2.2,
      lineWidth: 2,
      bandGap: 60,
      palangSpan: 'corner',
      fontWeight: 'bold',
      pageScope: 'all',
      pageIds: [],
    };
  }
  if (style === 'diagonal') {
    return {
      id: createLayerId('diag'),
      name: 'Diagonal banner',
      enabled: true,
      style: 'diagonal',
      text: 'CONFIDENTIAL COPY',
      recipient: '',
      dateText,
      includeDate: true,
      fontSize: 30,
      color: '#2b84f6',
      opacity: 0.34,
      angle: -35,
      spacing: 2.2,
      lineWidth: 3,
      bandGap: 70,
      palangSpan: 'full',
      fontWeight: 'heavy',
      pageScope: 'all',
      pageIds: [],
    };
  }
  if (style === 'stamp') {
    return {
      id: createLayerId('stamp'),
      name: 'Corner seal',
      enabled: true,
      style: 'stamp',
      text: 'DO NOT REDISTRIBUTE',
      recipient: '',
      dateText,
      includeDate: true,
      fontSize: 16,
      color: '#0f172a',
      opacity: 0.72,
      angle: 0,
      spacing: 2.0,
      lineWidth: 2,
      bandGap: 48,
      palangSpan: 'corner',
      cornerAnchor: 'br',
      showRails: true,
      pageScope: 'all',
      pageIds: [],
    };
  }
  return {
    id: createLayerId('cross'),
    name: 'Cross-line',
    enabled: true,
    style: 'palang',
    text: 'FOR VERIFICATION ONLY',
    recipient: '',
    dateText,
    includeDate: true,
    fontSize: 22,
    color: '#1d4ed8',
    opacity: 0.56,
    angle: -38,
    spacing: 2.0,
    lineWidth: 3,
    bandGap: 58,
    palangSpan: 'corner',
    cornerAnchor: 'tl',
    fontWeight: 'bold',
    showRails: true,
    pageScope: 'all',
    pageIds: [],
  };
}

export function formatDefaultDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function createLayerId(prefix = 'layer'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export const WATERMARK_COLORS = [
  { label: 'Cobalt', value: '#1d4ed8' },
  { label: 'Slate Ink', value: '#0f172a' },
  { label: 'Crimson', value: '#b91c1c' },
  { label: 'Emerald', value: '#047857' },
  { label: 'Amber', value: '#b45309' },
  { label: 'White', value: '#ffffff' },
] as const;

export const SIZE_TARGETS: CompressionTarget[] = [
  { label: 'Original', maxBytes: null },
  { label: '< 5 MB', maxBytes: 5_000_000 },
  { label: '< 2 MB', maxBytes: 2_000_000 },
  { label: '< 1 MB', maxBytes: 1_000_000 },
  { label: '< 500 KB', maxBytes: 500_000 },
];

export interface WatermarkPreset {
  id: string;
  name: string;
  description: string;
  badge: string;
  buildLayers: (dateText: string) => WatermarkLayer[];
}

export const WATERMARK_PRESETS: WatermarkPreset[] = [
  {
    id: 'kyc-dual',
    name: 'KYC Anti-Crop Combo',
    description: 'Subtle full-page tiled grid plus a crisp corner Palang // band.',
    badge: 'Recommended',
    buildLayers: (dateText) => [
      {
        id: createLayerId('tiled'),
        name: 'Anti-Crop Grid',
        enabled: true,
        style: 'tiled',
        text: 'FOR VERIFICATION ONLY',
        recipient: '',
        dateText,
        includeDate: true,
        fontSize: 18,
        color: '#0f172a',
        opacity: 0.16,
        angle: -32,
        spacing: 2.2,
        lineWidth: 2,
        bandGap: 60,
        palangSpan: 'corner',
      },
      {
        id: createLayerId('palang'),
        name: 'Corner Palang //',
        enabled: true,
        style: 'palang',
        text: 'FOR KYC VERIFICATION ONLY',
        recipient: '',
        dateText,
        includeDate: true,
        fontSize: 22,
        color: '#b91c1c',
        opacity: 0.55,
        angle: -38,
        spacing: 2.0,
        lineWidth: 3,
        bandGap: 58,
        palangSpan: 'corner',
      },
    ],
  },
  {
    id: 'palang-classic',
    name: 'Classic Palang //',
    description: 'Two parallel diagonal lines with purpose text between rails.',
    badge: 'Personal ID',
    buildLayers: (dateText) => [
      {
        id: createLayerId('palang'),
        name: 'Classic Palang //',
        enabled: true,
        style: 'palang',
        text: 'FOR TENANCY / OFFICIAL USE ONLY',
        recipient: '',
        dateText,
        includeDate: true,
        fontSize: 22,
        color: '#b91c1c',
        opacity: 0.58,
        angle: -40,
        spacing: 2.0,
        lineWidth: 3.5,
        bandGap: 64,
        palangSpan: 'corner',
      },
    ],
  },
  {
    id: 'rental-pack',
    name: 'Rental / Tenancy Pack',
    description: 'Full-page diagonal grid plus recipient stamp for landlord packs.',
    badge: 'Global',
    buildLayers: (dateText) => [
      {
        id: createLayerId('tiled'),
        name: 'Tenancy Grid',
        enabled: true,
        style: 'tiled',
        text: 'FOR RENTAL APPLICATION ONLY',
        recipient: 'Property Agent',
        dateText,
        includeDate: true,
        fontSize: 20,
        color: '#1d4ed8',
        opacity: 0.24,
        angle: -30,
        spacing: 2.1,
        lineWidth: 2,
        bandGap: 60,
        palangSpan: 'full',
      },
      {
        id: createLayerId('stamp'),
        name: 'Footer Stamp',
        enabled: true,
        style: 'stamp',
        text: 'DO NOT REUSE OR REDISTRIBUTE',
        recipient: 'Property Agent',
        dateText,
        includeDate: true,
        fontSize: 15,
        color: '#0f172a',
        opacity: 0.72,
        angle: 0,
        spacing: 2.0,
        lineWidth: 2,
        bandGap: 48,
        palangSpan: 'corner',
      },
    ],
  },
  {
    id: 'bank-loan',
    name: 'Bank / Loan Submission',
    description: 'Balanced diagonal banner across statements and payslips.',
    badge: 'Finance',
    buildLayers: (dateText) => [
      {
        id: createLayerId('diag'),
        name: 'Diagonal Banner',
        enabled: true,
        style: 'diagonal',
        text: 'FOR LOAN APPLICATION ONLY',
        recipient: 'Bank Underwriting',
        dateText,
        includeDate: true,
        fontSize: 32,
        color: '#0f172a',
        opacity: 0.28,
        angle: -35,
        spacing: 2.2,
        lineWidth: 3,
        bandGap: 72,
        palangSpan: 'full',
      },
    ],
  },
];

const COALESCEABLE_SINGLE_LAYER_KEYS: ReadonlySet<keyof WatermarkLayer> = new Set<
  keyof WatermarkLayer
>([
  'text',
  'recipient',
  'dateText',
  'opacity',
  'fontSize',
  'angle',
  'spacing',
  'lineWidth',
  'bandGap',
  'posX',
  'posY',
  'color',
]);

/**
 * Returns true when a watermark layer patch represents continuous editing
 * (text input, slider/color scrub, or 2D anchor drag) whose undo steps
 * should coalesce into a single history entry.
 */
export function shouldCoalesceLayerPatch(patch: Partial<WatermarkLayer>): boolean {
  const rawKeys = Object.keys(patch);
  if (rawKeys.length === 1) {
    return COALESCEABLE_SINGLE_LAYER_KEYS.has(rawKeys[0] as keyof WatermarkLayer);
  }
  const keySig = rawKeys.sort().join(',');
  if (keySig === 'posX,posY' || keySig === 'palangSpan,posX,posY') {
    return (
      typeof patch.posX === 'number' &&
      Number.isFinite(patch.posX) &&
      typeof patch.posY === 'number' &&
      Number.isFinite(patch.posY)
    );
  }
  return false;
}
