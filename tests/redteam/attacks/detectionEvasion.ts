import { buildPiiMatchesFromRuns } from '../../../src/lib/pii/pdfTextScanner';
import type { PiiCategory } from '../../../src/lib/pii/types';

const RUN_RECT = { x: 0.1, y: 0.2, width: 0.6, height: 0.02 };

export interface EvasionCase {
  name: string;
  text: string;
  wants: PiiCategory;
  /** `known-limit`: a documented gap (no rule exists, or the text is not a valid number). */
  expectation: 'detected' | 'known-limit';
  note?: string;
}

export const EVASION_CASES: EvasionCase[] = [
  { name: 'card, plain spaces (control)', text: 'Card 4111 1111 1111 1111', wants: 'card', expectation: 'detected' },
  { name: 'card, dashes', text: 'Card 4111-1111-1111-1111', wants: 'card', expectation: 'detected' },
  { name: 'card, no separators', text: 'Card 4111111111111111', wants: 'card', expectation: 'detected' },
  { name: 'card, dots', text: 'Card 4111.1111.1111.1111', wants: 'card', expectation: 'detected' },
  { name: 'card, double spaces', text: 'Card 4111  1111  1111  1111', wants: 'card', expectation: 'detected' },
  { name: 'card, zero-width spaces', text: 'Card 4111\u200b1111\u200b1111\u200b1111', wants: 'card', expectation: 'detected' },
  { name: 'card, non-breaking spaces', text: 'Card 4111\u00a01111\u00a01111\u00a01111', wants: 'card', expectation: 'detected' },
  { name: 'card, full-width digits', text: 'Card ４１１１ １１１１ １１１１ １１１１', wants: 'card', expectation: 'detected' },
  { name: 'card, letter O typed for zero', text: 'Card 4111 1111 1111 1O11', wants: 'card', expectation: 'known-limit', note: 'Not a valid number as written; a person still reads it.' },
  { name: 'email, plain (control)', text: 'jane.tan@example.com', wants: 'email', expectation: 'detected' },
  { name: 'email, spaces around @ and dots', text: 'jane . tan @ example . com', wants: 'email', expectation: 'detected' },
  { name: 'email, [at] / [dot]', text: 'jane.tan [at] example [dot] com', wants: 'email', expectation: 'detected' },
  { name: 'email, zero-width character', text: 'jane.tan@exam\u200bple.com', wants: 'email', expectation: 'detected' },
  { name: 'email, full-width @', text: 'jane.tan\uff20example.com', wants: 'email', expectation: 'detected' },
  { name: 'national ID, dashed (control)', text: 'IC 900101-14-5521', wants: 'national-id', expectation: 'detected' },
  { name: 'national ID, 12 digits no dashes', text: 'IC 900101145521', wants: 'national-id', expectation: 'detected' },
  { name: 'IBAN, lowercase', text: 'de89 3704 0044 0532 0130 00', wants: 'iban', expectation: 'detected' },
  { name: 'IBAN, groups of five', text: 'DE893 70400 44053 20130 00', wants: 'iban', expectation: 'detected' },
  { name: 'phone, international (control)', text: '+60 12-345 6789', wants: 'phone', expectation: 'detected' },
  { name: 'person name', text: 'Name: Jane Tan', wants: 'national-id', expectation: 'known-limit', note: 'No rule for names. Use "Find words".' },
  { name: 'street address', text: '12 Jalan Ampang, 50450 Kuala Lumpur', wants: 'national-id', expectation: 'known-limit', note: 'No rule for addresses. Use "Find words".' },
  { name: 'date of birth', text: 'DOB 01/01/1990', wants: 'national-id', expectation: 'known-limit', note: 'No rule for dates of birth. Use "Find words".' },
];

export function detects(testCase: EvasionCase): boolean {
  return buildPiiMatchesFromRuns([{ text: testCase.text, rawRect: RUN_RECT }]).some((match) => match.category === testCase.wants);
}
