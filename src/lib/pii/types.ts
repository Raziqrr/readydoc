import type { NormalizedRect } from '../types';

export type PiiCategory = 'email' | 'phone' | 'card' | 'iban' | 'national-id';

/** How sure a rule is: "low" matches only look like a secret (a bare group of digits, for example). */
export type PiiConfidence = 'high' | 'low';

/** The piece of a match that sits on one line of text, on the unrotated, uncropped source page. */
export interface PiiMatchPart {
  /** What a redaction should draw: the text plus safety padding. */
  box: NormalizedRect;
  /** What must be covered for the text to be unreadable: the glyphs themselves. */
  glyphs: NormalizedRect;
}

export interface PiiMatch {
  id: string;
  category: PiiCategory;
  label: string;
  maskedPreview: string;
  /** Unrotated, uncropped [0..1] normalized bounding box on source page (outline of all parts). */
  rawRect: NormalizedRect;
  /** Defaults to 'high'. */
  confidence?: PiiConfidence;
  /** True when at least one run of this match was drawn invisibly (render mode 3/7 OCR layer). */
  fromInvisible?: boolean;
  /** One entry per line of text. Hand-built matches may omit it; see `matchParts`. */
  parts?: PiiMatchPart[];
}

export type TextRunDirection = 'ltr' | 'rtl' | 'ttb' | 'btt';

export interface PdfTextRun {
  text: string;
  /** Unrotated, uncropped [0..1] normalized bounding box on source page. */
  rawRect: NormalizedRect;
  /** Reading direction along page axis (defaults to 'ltr'). */
  direction?: TextRunDirection;
  /** CSS font shorthand used to measure where inside the run a match sits. */
  fontCss?: string;
  /** Font size as a share of page width / height; sizes the safety padding around a match. */
  emX?: number;
  emY?: number;
  /**
   * Where each character is really drawn, in em from the start of the run; one extra entry marks the
   * end. Null means the place is unknown. When set, it replaces the `fontCss` estimate.
   */
  glyphOffsets?: number[] | null;
  /** True when the glyph offsets may not match what the page shows (the hidden text layer of a scan). */
  positionIsGuess?: boolean;
  /** True when the underlying glyphs were drawn invisibly (render mode 3 or 7). */
  invisible?: boolean;
  /** Which side of `rawRect` the tops of the letters face. Set only for text parallel to a page edge. */
  topSide?: 'top' | 'right' | 'bottom' | 'left';
  /** True when the text cannot be located inside its rect (annotations), so a hit covers the whole rect. */
  atomic?: boolean;
}

export interface PiiPageScanResult {
  hasTextLayer: boolean;
  textItemCount: number;
  matches: PiiMatch[];
  truncated?: boolean;
  /** Annotations or form fields on the page that carry text (read separately from page text). */
  annotationTextCount?: number;
  /** Stamps, signatures and the like that show a picture, whose text cannot be read. */
  annotationPictureCount?: number;
  /** The page itself draws a picture. Only known for pages with annotations. */
  hasPicture?: boolean;
}

export interface PiiDetectorRule {
  category: PiiCategory;
  label: string;
  priority: number;
  patterns: RegExp[];
  /** Cuts off what the pattern took too much of, such as the word after the secret. */
  narrow?: (candidate: string) => string;
  validate?: (candidate: string, lineText: string, index: number) => boolean;
  mask: (value: string) => string;
  /** Rates an accepted candidate; rules without it are always sure. */
  confidence?: (candidate: string, lineText: string, index: number) => PiiConfidence;
  /** False when the pattern is too loose to follow a value onto the next line. */
  matchesAcrossLines?: boolean;
}
