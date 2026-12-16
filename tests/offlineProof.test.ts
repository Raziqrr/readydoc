import { describe, expect, it } from 'vitest';
import {
  getOfflineProofContent,
  shouldShowOfflineProofForSlug,
  type OfflineProofVariant,
} from '../src/lib/offlineProof';

describe('10-Second Offline & Network Tab Test content (#14)', () => {
  const variants: OfflineProofVariant[] = ['about', 'redact', 'leak-check'];

  it('builds complete 3-step self-verification content for every variant', () => {
    for (const variant of variants) {
      const content = getOfflineProofContent(variant);
      expect(content.heading).toContain('10-Second Offline & Network Tab Test');
      expect(content.subtitle).toMatch(/2026/);
      expect(content.subtitle.toLowerCase()).toContain('never uploaded');
      expect(content.steps).toHaveLength(3);
      expect(content.steps.map((s) => s.number)).toEqual(['1', '2', '3']);
      expect(content.actions.length).toBeGreaterThanOrEqual(2);
      for (const action of content.actions) {
        expect(action.href.startsWith('/')).toBe(true);
        expect(action.href.endsWith('/')).toBe(true);
      }
    }
  });

  it('enables the offline proof section on redact and privacy-offline slugs cleanly', () => {
    expect(shouldShowOfflineProofForSlug('black-out-pdf-permanently')).toBe(true);
    expect(shouldShowOfflineProofForSlug('flatten-pdf')).toBe(true);
    expect(shouldShowOfflineProofForSlug('strip-exif-gps-photos')).toBe(true);
    expect(shouldShowOfflineProofForSlug('heic-to-pdf-offline')).toBe(true);
    expect(shouldShowOfflineProofForSlug('png-to-pdf')).toBe(false);
  });
});
