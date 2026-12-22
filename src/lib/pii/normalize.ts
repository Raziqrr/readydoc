import { PII_IGNORED_CHARS } from './constants';

export interface NormalizedText {
  /** Text with look-alike characters folded, invisible characters dropped and spaces collapsed. */
  text: string;
  /** For each normalized character, the UTF-16 offset where its source character starts. */
  starts: number[];
  /** For each normalized character, the UTF-16 offset just after its source character. */
  ends: number[];
}

/**
 * Folds text so detection rules see what a reader sees: full-width digits become ASCII digits,
 * non-breaking and exotic spaces become one space, zero-width characters disappear, and runs of
 * spaces collapse. Offsets map every normalized character back to the original run text so a
 * match can still be placed over the exact glyphs.
 */
export function normalizeForScan(raw: string): NormalizedText {
  const text: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];

  let offset = 0;
  for (const codePoint of raw) {
    const start = offset;
    const end = offset + codePoint.length;
    offset = end;
    if (PII_IGNORED_CHARS.test(codePoint)) continue;

    for (const folded of codePoint.normalize('NFKC')) {
      const char = /\s/.test(folded) ? ' ' : folded;
      if (char === ' ' && text[text.length - 1] === ' ') continue;
      text.push(char);
      starts.push(start);
      ends.push(end);
    }
  }

  return { text: text.join(''), starts, ends };
}
