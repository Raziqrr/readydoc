import type { WatermarkLayerRenderer, WatermarkStyle } from '../types';
import { diagonalRenderer } from './diagonal';
import { palangRenderer } from './palang';
import { stampRenderer } from './stamp';
import { tiledRenderer } from './tiled';

export const WATERMARK_RENDERERS: Record<WatermarkStyle, WatermarkLayerRenderer> = {
  palang: palangRenderer,
  tiled: tiledRenderer,
  diagonal: diagonalRenderer,
  stamp: stampRenderer,
};
