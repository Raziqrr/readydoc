/**
 * Named tuning values for PII detection and redaction-coverage checks.
 * All fractions are relative to the page (0..1) unless the name says "EM".
 */

/** Share of a match's glyph rectangle that must be covered to count as hidden (allows for rounding only). */
export const PII_COVERAGE_FULL_MIN = 0.995;

/**
 * Trimmed from each edge of a match before asking whether it is covered, as a share of the font size.
 * Smaller than half a digit, so a box that leaves a readable part of one never passes.
 */
export const PII_GLYPH_TOLERANCE_ALONG_EM = 0.12;
export const PII_GLYPH_TOLERANCE_CROSS_EM = 0.04;

/** Text run geometry, in em above (+) and below (-) the baseline. */
export const PII_RUN_ASCENT_EM = 0.9;
export const PII_RUN_DESCENT_EM = 0.22;
/** Height that digits, and letters in general, really reach above the baseline. */
export const PII_GLYPH_ASCENT_EM = 0.76;
/** Letters without accents or full-width forms, which all stay below PII_GLYPH_ASCENT_EM. */
export const PII_PLAIN_ASCII_TEXT = /^[\x20-\x7e]*$/;
/** Text counts as parallel to a page edge when it leans less than this (sine of the angle). */
export const PII_AXIS_ALIGNED_MAX_SINE = 0.02;

/** Two matches whose rectangles overlap by this share of the smaller one are duplicates. */
export const PII_DUPLICATE_OVERLAP_RATIO = 0.4;

/** Smallest span (as a share of a run) a sub-rectangle may shrink to, so a hit is never zero-width. */
export const PII_MIN_SLICE_FRACTION = 0.02;

/** Runs sharing a line must sit within this share of the larger glyph thickness of each other. */
export const PII_LINE_BASELINE_TOLERANCE = 0.55;

/** Sorting tolerance (share of glyph thickness) before two runs are treated as different lines. */
export const PII_LINE_SORT_TOLERANCE = 0.45;

/** Smallest visual gap (page share) that inserts a space between neighbouring runs. */
export const PII_MIN_WORD_GAP = 0.002;

/** Gap (share of glyph thickness) that inserts a space between neighbouring runs. */
export const PII_WORD_GAP_EM = 0.16;

/** Safety padding around a match, as a share of the font size (reading axis / across lines). */
export const PII_BOX_PAD_ALONG_EM = 0.15;
export const PII_BOX_PAD_CROSS_EM = 0.1;

/** Padding kept even when another character touches the match, for anti-aliased edges. */
export const PII_BOX_PAD_MIN_EM = 0.04;

/**
 * Extra padding along the reading axis, as a share of the run length. Only for text whose position is a
 * guess: no glyph widths, or the hidden text layer of a scan, which rarely lines up with the picture.
 */
export const PII_BOX_PAD_RUN_SHARE = 0.015;

/** Page-share padding used when a run carries no font size (hand-built runs). */
export const PII_FALLBACK_PAD_X = 0.006;
export const PII_FALLBACK_PAD_Y = 0.003;

/** Zero-width and soft-hyphen characters that are invisible but split a number for a regex. */
export const PII_IGNORED_CHARS = /[\u00AD\u200B-\u200D\u2060\uFEFF]/;

/** A line needs at least this many one-character tokens before it is also scanned as letter-spaced text. */
export const PII_SINGLE_CHAR_TOKEN_MIN_COUNT = 6;

/** Two lines are one wrapped paragraph when their baselines sit within this many glyph heights. */
export const PII_WRAP_MAX_LINE_GAP = 2.2;

/** Characters taken from the end of one line and the start of the next when matching across a wrap. */
export const PII_JOIN_WINDOW_CHARS = 64;

/** Characters before a match searched for a label such as "IC" or "Phone". */
export const PII_LABEL_WINDOW_CHARS = 24;

/** Pages scanned at the same time; bounded so a big file cannot starve the UI thread. */
export const PII_SCAN_CONCURRENCY_MIN = 2;
export const PII_SCAN_CONCURRENCY_MAX = 6;
export const PII_SCAN_CONCURRENCY_DEFAULT = 4;

/** Annotation subtypes that never draw text of their own on the page. */
export const PII_UNDRAWN_ANNOTATION_TYPES: readonly string[] = ['Link', 'Popup'];

/** How far (in em) drawn glyphs may miss the place pdf.js reports before the match is not trusted. */
export const PII_GLYPH_ALIGN_TOLERANCE_EM = 0.1;

/** Number of pages scanned in parallel on this device. */
export function getPiiScanConcurrency(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined;
  if (!cores || !Number.isFinite(cores)) return PII_SCAN_CONCURRENCY_DEFAULT;
  return Math.min(PII_SCAN_CONCURRENCY_MAX, Math.max(PII_SCAN_CONCURRENCY_MIN, Math.floor(cores / 2)));
}

/** Coverage at or below this share counts as "no redaction over it" (touching edges, rounding). */
export const PII_COVERAGE_NONE_MAX = 0.02;
