import { PII_LABEL_WINDOW_CHARS } from './constants';
import type { PiiDetectorRule } from './types';

export const MAX_SCAN_LINE_LENGTH = 4000;

/**
 * Standard Luhn check for 13-19 digit payment card candidates.
 */
export function luhnCheck(rawDigits: string): boolean {
  const digits = rawDigits.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  if (/^(\d)\1+$/.test(digits)) return false;

  let sum = 0;
  let alternate = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = digits.charCodeAt(i) - 48;
    if (alternate) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alternate = !alternate;
  }
  return sum % 10 === 0;
}

/**
 * ISO 13616 MOD-97 checksum validation for IBAN strings.
 */
export function ibanMod97Check(raw: string): boolean {
  const cleaned = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (cleaned.length < 15 || cleaned.length > 34) return false;
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(cleaned)) return false;

  const rearranged = `${cleaned.slice(4)}${cleaned.slice(0, 4)}`;
  let remainder = 0;
  for (let i = 0; i < rearranged.length; i += 1) {
    const code = rearranged.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      remainder = (remainder * 10 + (code - 48)) % 97;
    } else if (code >= 65 && code <= 90) {
      const value = code - 55; // A=10 .. Z=35
      remainder = (remainder * 10 + Math.floor(value / 10)) % 97;
      remainder = (remainder * 10 + (value % 10)) % 97;
    } else {
      return false;
    }
  }
  return remainder === 1;
}

/** Drops words from the end until the checksum fits: "BE68 5390 0754 7034 Bank" is an IBAN and a word. */
function withoutTrailingWords(candidate: string): string {
  let kept = candidate;
  while (!ibanMod97Check(kept)) {
    const lastGap = kept.lastIndexOf(' ');
    if (lastGap < 0) return candidate;
    kept = kept.slice(0, lastGap);
  }
  return kept;
}

/** A 12-digit national ID starts with a YYMMDD birth date; random digit runs rarely do. */
export function isPlausibleBirthDateId(digits: string): boolean {
  const month = Number(digits.slice(2, 4));
  const day = Number(digits.slice(4, 6));
  return month >= 1 && month <= 12 && day >= 1 && day <= 31;
}

const ID_LABEL =
  /\b(?:NRIC|MyKad|IC|KP|SSN|TIN|Passport|Identity|National ID|(?<!\b(?:order|invoice|transaction|payment|booking|customer|reference|ref)\s)ID)\b/i;
const PHONE_LABEL = /\b(?:tel|telephone|phone|mobile|cell|hp|h\/p|fax|whatsapp|call|contact)\b/i;

/** True when a label such as "IC" or "Phone" stands shortly before the match. */
function hasLabelBefore(label: RegExp, lineText: string, index: number): boolean {
  return label.test(lineText.slice(Math.max(0, index - PII_LABEL_WINDOW_CHARS), index));
}

const isUndashedId = (candidate: string) => /^\d{12}$/.test(candidate.trim());

/** Turns "jane [dot] tan (at) example . com" style obfuscation back into a plain address. */
export function canonicalizeEmail(raw: string): string {
  return raw
    .replace(/\s*(?:\[at\]|\(at\))\s*/gi, '@')
    .replace(/\s*(?:\[dot\]|\(dot\))\s*/gi, '.')
    .replace(/\s+/g, '');
}

function maskTailDigits(raw: string, keepLast = 4): string {
  const compact = raw.trim();
  const digits = compact.replace(/\s+/g, '');
  if (digits.length <= keepLast) return '••••';
  return `•••• ${digits.slice(-keepLast)}`;
}

function maskEmail(rawInput: string): string {
  const raw = canonicalizeEmail(rawInput);
  const atIdx = raw.indexOf('@');
  if (atIdx <= 0) return '•••@•••';
  const local = raw.slice(0, atIdx);
  const domain = raw.slice(atIdx + 1);
  return `${local[0]}***@${domain}`;
}

export const PII_RULES: readonly PiiDetectorRule[] = [
  {
    category: 'card',
    label: 'Card number',
    priority: 100,
    patterns: [
      /(?<![\d-])\d{4}[ .-]\d{4}[ .-]\d{4}[ .-]\d{1,7}(?![\d-])/g,
      /(?<![\d-])\d{4}[ .-]\d{6}[ .-]\d{5}(?![\d-])/g,
      /(?<![\d-])\d{13,19}(?![\d-])/g,
    ],
    validate: (candidate) => luhnCheck(candidate),
    mask: (val) => maskTailDigits(val, 4),
  },
  {
    category: 'iban',
    label: 'IBAN',
    priority: 95,
    patterns: [
      /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,4})?\b/gi,
      /\b[A-Z]{2}\d{2}[A-Z0-9](?:[ ]?[A-Z0-9]{5}){2,5}(?:[ ]?[A-Z0-9]{1,5})?\b/gi, // IBAN printed in groups of five
    ],
    narrow: withoutTrailingWords,
    validate: (candidate) => ibanMod97Check(candidate),
    mask: (val) => {
      const clean = val.replace(/\s+/g, '').toUpperCase();
      return `${clean.slice(0, 4)} •••• ${clean.slice(-4)}`;
    },
  },
  {
    category: 'national-id',
    label: 'ID number',
    priority: 90,
    patterns: [
      /\b\d{6}-\d{2}-\d{4}\b/g, // 12-digit dashed national ID (e.g., MyKad)
      /(?<![\d-])\d{12}(?![\d-])/g, // 12-digit national ID printed without dashes (birth date checked below)
      /\b\d{3}-\d{2}-\d{4}\b/g, // 9-digit dashed tax/SSN ID
      /\b[STFGM]\d{7}[A-Z]\b/gi, // 9-char alphanumeric national ID / FIN
      /\b(?:ID|IC|Passport|SSN|TIN|NRIC)\s*(?:No\.?|Number|#|:)\s*([A-Z0-9-]{6,20})\b/gi,
    ],
    validate: (candidate, lineText, idx) => {
      // Avoid plain dates formatted DD-MM-YYYY or YYYY-MM-DD (handled by fixed segment lengths above)
      const trimmed = candidate.trim();
      if (/^(?:19|20)\d{2}-\d{2}-\d{2}$/.test(trimmed)) return false;
      if (isUndashedId(trimmed) && !isPlausibleBirthDateId(trimmed) && !hasLabelBefore(ID_LABEL, lineText, idx)) return false;
      return trimmed.length >= 6;
    },
    // Order and invoice numbers often start with a date too, so an unlabelled one is only a guess.
    confidence: (candidate, lineText, idx) =>
      isUndashedId(candidate) && !hasLabelBefore(ID_LABEL, lineText, idx) ? 'low' : 'high',
    mask: (val) => maskTailDigits(val, 4),
  },
  {
    category: 'email',
    label: 'Email',
    priority: 85,
    patterns: [
      /[a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{1,120}\.[a-zA-Z]{2,16}/g,
      // Spaced or "[at]"/"[dot]" addresses a reader still understands. A dot has spaces on both sides or
      // on neither, and the ending is letters, so "Dinner @ Marriott. Please" and "3 @ 12.50" do not match.
      /[a-zA-Z0-9_%+-]{1,40}(?:(?:\.|\s\.\s|\s?(?:\[dot\]|\(dot\))\s?)[a-zA-Z0-9_%+-]{1,40}){0,5}\s?(?:@|\[at\]|\(at\))\s?[a-zA-Z0-9-]{1,60}(?:(?:\.|\s\.\s|\s?(?:\[dot\]|\(dot\))\s?)[a-zA-Z0-9-]{1,60}){0,4}(?:\.|\s\.\s|\s?(?:\[dot\]|\(dot\))\s?)[a-zA-Z]{2,16}(?![a-zA-Z0-9])/gi,
    ],
    validate: (rawCandidate) => {
      const candidate = canonicalizeEmail(rawCandidate);
      const atIdx = candidate.indexOf('@');
      if (atIdx <= 0) return false;
      const domain = candidate.slice(atIdx + 1);
      return !domain.includes('..') && !domain.startsWith('.') && !domain.endsWith('.');
    },
    mask: maskEmail,
  },
  {
    category: 'phone',
    label: 'Phone',
    priority: 70,
    patterns: [
      /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\b\d{2,4}[\s.-])\d{3,4}[\s.-]\d{3,5}\b/g,
      /(?<!\d)\+\d{8,15}(?!\d)/g,
    ],
    validate: (candidate) => {
      const trimmed = candidate.trim();
      // Reject ISO/common date strings (YYYY-MM-DD / DD-MM-YYYY)
      if (/^(?:19|20)\d{2}[./-]\d{1,2}[./-]\d{1,2}$/.test(trimmed)) return false;
      if (/^\d{1,2}[./-]\d{1,2}[./-](?:19|20)\d{2}$/.test(trimmed)) return false;
      const digits = trimmed.replace(/\D/g, '');
      if (digits.length < 8 || digits.length > 15) return false;
      // If formatted with separators, ensure it doesn't look like decimal currency
      if (/^\d+\.\d{2}$/.test(trimmed)) return false;
      return true;
    },
    // Three groups of digits are just as often a table row, unless written or labelled as a phone number.
    confidence: (candidate, lineText, idx) =>
      /[+(]/.test(candidate) || hasLabelBefore(PHONE_LABEL, lineText, idx) ? 'high' : 'low',
    matchesAcrossLines: false,
    mask: (val) => maskTailDigits(val, 4),
  },
];
