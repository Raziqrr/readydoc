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

function maskTailDigits(raw: string, keepLast = 4): string {
  const compact = raw.trim();
  const digits = compact.replace(/\s+/g, '');
  if (digits.length <= keepLast) return '••••';
  return `•••• ${digits.slice(-keepLast)}`;
}

function maskEmail(raw: string): string {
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
      /(?<![\d-])\d{4}[ -]\d{4}[ -]\d{4}[ -]\d{1,7}(?![\d-])/g,
      /(?<![\d-])\d{4}[ -]\d{6}[ -]\d{5}(?![\d-])/g,
      /(?<![\d-])\d{13,19}(?![\d-])/g,
    ],
    validate: (candidate) => luhnCheck(candidate),
    mask: (val) => maskTailDigits(val, 4),
  },
  {
    category: 'iban',
    label: 'IBAN',
    priority: 95,
    patterns: [/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,4})?\b/gi],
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
      /\b\d{3}-\d{2}-\d{4}\b/g, // 9-digit dashed tax/SSN ID
      /\b[STFGM]\d{7}[A-Z]\b/gi, // 9-char alphanumeric national ID / FIN
      /\b(?:ID|IC|Passport|SSN|TIN|NRIC)\s*(?:No\.?|Number|#|:)\s*([A-Z0-9-]{6,20})\b/gi,
    ],
    validate: (candidate, lineText, idx) => {
      // Avoid plain dates formatted DD-MM-YYYY or YYYY-MM-DD (handled by fixed segment lengths above)
      const trimmed = candidate.trim();
      if (/^(?:19|20)\d{2}-\d{2}-\d{2}$/.test(trimmed)) return false;
      void lineText;
      void idx;
      return trimmed.length >= 6;
    },
    mask: (val) => maskTailDigits(val, 4),
  },
  {
    category: 'email',
    label: 'Email',
    priority: 85,
    patterns: [/[a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{1,120}\.[a-zA-Z]{2,16}/g],
    validate: (candidate) => {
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
    mask: (val) => maskTailDigits(val, 4),
  },
];
