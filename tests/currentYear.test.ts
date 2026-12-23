import { describe, expect, it } from 'vitest';
import { currentYear } from '../src/lib/currentYear';

describe('currentYear', () => {
  it('changes with the new year, in the time zone of the reader', () => {
    expect(currentYear(new Date(2026, 11, 31, 23, 59, 59))).toBe(2026);
    expect(currentYear(new Date(2027, 0, 1, 0, 0, 0))).toBe(2027);
  });

  it('uses today when no date is given', () => {
    expect(currentYear()).toBe(new Date().getFullYear());
  });
});
