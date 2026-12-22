import { browserCanvasFactory } from '../canvasLifecycle';
import type { CanvasFactory, Canvas2DLike } from '../types';

/**
 * Measures how wide a piece of text renders in a font. Only ratios matter to the scanner
 * (where inside a run does a match start and end), so any consistent unit works.
 */
export interface TextWidthMeasurer {
  measure(text: string, fontCss: string): number;
}

/** Reference size used when building a CSS font shorthand for measuring ratios. */
export const PII_MEASURE_FONT_PX = 100;

/** Equal-width estimate: every character is as wide as every other. Used when no font is known. */
export const charCountMeasurer: TextWidthMeasurer = {
  measure: (text) => text.length,
};

/**
 * Measurer backed by a 2D canvas context, so proportional fonts (an "i" is narrower than
 * an "m") place match boundaries where the glyphs actually are.
 */
export function createCanvasTextMeasurer(factory: CanvasFactory = browserCanvasFactory): TextWidthMeasurer {
  let ctx: Canvas2DLike | null | undefined;

  const getContext = (): Canvas2DLike | null => {
    if (ctx !== undefined) return ctx;
    try {
      ctx = factory.create(1, 1).getContext('2d');
    } catch {
      ctx = null;
    }
    return ctx;
  };

  return {
    measure(text, fontCss) {
      const context = getContext();
      if (!context || !fontCss) return text.length;
      context.font = fontCss;
      const width = context.measureText(text).width;
      return Number.isFinite(width) && width > 0 ? width : text.length;
    },
  };
}

/** Canvas measurer when the environment can draw, otherwise the equal-width estimate. */
export function getDefaultTextMeasurer(): TextWidthMeasurer {
  const canDraw = typeof document !== 'undefined' || typeof OffscreenCanvas !== 'undefined';
  return canDraw ? createCanvasTextMeasurer() : charCountMeasurer;
}

/** Builds the CSS font shorthand used for ratio measuring from a pdf.js font family. */
export function buildMeasureFontCss(fontFamily: string | undefined): string | undefined {
  return fontFamily ? `${PII_MEASURE_FONT_PX}px ${fontFamily}` : undefined;
}
