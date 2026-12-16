import type { NormalizedRect } from '../types';

export type PiiCategory = 'email' | 'phone' | 'card' | 'iban' | 'national-id';

export interface PiiMatch {
  id: string;
  category: PiiCategory;
  label: string;
  maskedPreview: string;
  /** Unrotated, uncropped [0..1] normalized bounding box on source page. */
  rawRect: NormalizedRect;
}

export interface PdfTextRun {
  text: string;
  /** Unrotated, uncropped [0..1] normalized bounding box on source page. */
  rawRect: NormalizedRect;
}

export interface PiiPageScanResult {
  hasTextLayer: boolean;
  textItemCount: number;
  matches: PiiMatch[];
}

export interface PiiDetectorRule {
  category: PiiCategory;
  label: string;
  priority: number;
  patterns: RegExp[];
  validate?: (candidate: string, lineText: string, index: number) => boolean;
  mask: (value: string) => string;
}
