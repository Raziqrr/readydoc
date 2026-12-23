import { describe, expect, it } from 'vitest';
import { SPECIMEN_ID } from '../src/lib/specimenData';

describe('SPECIMEN_ID shared config', () => {
  it('keeps synthetic non-PII labels and local portrait path aligned', () => {
    expect(SPECIMEN_ID.shortHeader).toBe('SPECIMEN ID');
    expect(SPECIMEN_ID.fullHeader).toContain('SPECIMEN');
    expect(SPECIMEN_ID.badge).toContain('NON-PII');
    expect(SPECIMEN_ID.portraitUrl.startsWith('/')).toBe(true);
    expect(SPECIMEN_ID.portraitUrl).toBe('/specimen-portrait.jpg');
    expect(SPECIMEN_ID.holderName.length).toBeGreaterThan(0);
    expect(SPECIMEN_ID.cardNumber.length).toBeGreaterThan(0);
    expect(SPECIMEN_ID.mrz.length).toBeGreaterThan(10);
  });
});
