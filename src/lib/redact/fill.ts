import type { MaskChar, RedactionBox, RedactionMode } from '../types';

export interface BoxListVisual {
  swatchKind: 'color' | 'blur' | 'erase' | 'pattern' | 'mask';
  fillColor: string;
  maskChar: MaskChar;
  metaLabel: string;
}

/**
 * Modes that store and render an explicit foreground color swatch.
 */
export function isColorFillMode(mode: RedactionMode): boolean {
  return mode === 'solid-black' || mode === 'solid-white' || mode === 'pattern';
}

/**
 * Modes represented by the solid-color swatch strip (excluding Pattern/Erase/Blur/Mask).
 */
export function isSolidColorMode(mode: RedactionMode): boolean {
  return mode === 'solid-black' || mode === 'solid-white';
}

/**
 * Resolves the underlying solid redaction mode matching a hex color string.
 */
export function resolveSolidColorMode(hex: string): 'solid-black' | 'solid-white' {
  return hex.trim().toLowerCase() === '#ffffff' ? 'solid-white' : 'solid-black';
}

/**
 * Builds a fill patch when picking a color swatch or sampling via Eyedropper,
 * preserving Pattern mode on Pattern boxes instead of flattening to a solid color.
 */
export function resolveColorSelectionPatch(
  hex: string,
  currentMode: RedactionMode
): Pick<RedactionBox, 'mode' | 'color'> {
  const normalized = hex.trim().toLowerCase();
  return {
    mode: currentMode === 'pattern' ? 'pattern' : resolveSolidColorMode(normalized),
    color: normalized,
  };
}

/**
 * Builds a normalized * Mask fill patch, explicitly clearing solid carry-over colors
 * so paper-background sampling activates uniformly across Inspector and Mini-Bar.
 */
export function buildMaskStarsPatch(maskChar: MaskChar): Partial<RedactionBox> {
  return {
    mode: 'mask-stars',
    maskChar,
    color: undefined,
  };
}

/**
 * Returns the shared RedactionMode when all selected boxes share one mode, or null if mixed/empty.
 */
export function getUniformSelectionMode(boxes: readonly RedactionBox[]): RedactionMode | null {
  if (boxes.length === 0) return null;
  const first = boxes[0].mode;
  return boxes.every((b) => b.mode === first) ? first : null;
}

/**
 * Returns a shared attribute across selected boxes when uniform, or undefined when empty/mixed.
 */
export function getUniformSelectionAttr<T>(
  boxes: readonly RedactionBox[],
  getter: (box: RedactionBox) => T
): T | undefined {
  if (boxes.length === 0) return undefined;
  const first = getter(boxes[0]);
  return boxes.every((b) => getter(b) === first) ? first : undefined;
}

/**
 * Derives preview swatch style and human-readable metadata for a box entry in the Boxes list.
 */
export function getBoxListVisual(box: RedactionBox): BoxListVisual {
  const maskChar: MaskChar = box.maskChar ?? '*';
  const shapeSuffix =
    box.shape === 'oval' ? ' · Oval' : box.shape === 'rounded' ? ' · Rounded' : '';
  const borderSuffix = box.borderWidth && box.borderWidth > 0 ? ' · Border' : '';
  const suffix = `${shapeSuffix}${borderSuffix}`;

  if (box.mode === 'pixelate') {
    return {
      swatchKind: 'blur',
      fillColor: '#cbd5e1',
      maskChar,
      metaLabel: `Blur (${box.blurVariant ?? 'mosaic'}) · ${box.blurBlockSize ?? 18}px${suffix}`,
    };
  }

  if (box.mode === 'auto-bg') {
    return {
      swatchKind: 'erase',
      fillColor: '#ffffff',
      maskChar,
      metaLabel: `Erase · Match paper${suffix}`,
    };
  }

  if (box.mode === 'pattern') {
    const fillColor = box.color ?? '#0f172a';
    return {
      swatchKind: 'pattern',
      fillColor,
      maskChar,
      metaLabel: `Pattern (${box.patternVariant ?? 'hatch'}) · ${fillColor.toUpperCase()}${suffix}`,
    };
  }

  if (box.mode === 'mask-stars') {
    const fillColor = box.color ?? '#ffffff';
    return {
      swatchKind: 'mask',
      fillColor,
      maskChar,
      metaLabel: `Mask · ${maskChar.repeat(4)}${suffix}`,
    };
  }

  const fillColor = box.color ?? (box.mode === 'solid-white' ? '#ffffff' : '#000000');
  return {
    swatchKind: 'color',
    fillColor,
    maskChar,
    metaLabel: `${fillColor.toUpperCase()}${suffix}`,
  };
}
