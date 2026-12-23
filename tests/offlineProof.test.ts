import { describe, expect, it } from 'vitest';
import {
  getOfflineProofContent,
  shouldShowOfflineProofForSlug,
  type OfflineProofVariant,
} from '../src/lib/offlineProof';
import { PRE_EXPORT_COPY } from '../src/lib/preExportCopy';

describe('10-Second Offline & Network Tab Test content (#14)', () => {
  const variants: OfflineProofVariant[] = ['about', 'redact', 'leak-check'];

  it('builds complete 3-step self-verification content for every variant', () => {
    for (const variant of variants) {
      const content = getOfflineProofContent(variant, 2031);
      expect(content.heading).toContain('10-Second Offline & Network Tab Test');
      expect(content.subtitle).toContain('in 2031 that');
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

  it('claims zero for the file of the visitor, not for all network traffic', () => {
    for (const variant of variants) {
      const { steps } = getOfflineProofContent(variant);
      const text = steps.map((s) => `${s.title} ${s.detail}`).join(' ');
      expect(text).toContain('0 requests contain your file');
      expect(text).toContain('analytics or ad requests may appear');
      expect(text).not.toMatch(/(0|zero) network requests|0 requests leave|0 bytes(?! of your file)/i);
    }
  });

  it('quotes the receipt line exactly as the tool shows it', () => {
    const { steps } = getOfflineProofContent('redact');
    expect(steps[2].detail).toContain(`"${PRE_EXPORT_COPY.fileCheckPassed}"`);
  });

  it('enables the offline proof section on redact and privacy-offline slugs cleanly', () => {
    expect(shouldShowOfflineProofForSlug('black-out-pdf-permanently')).toBe(true);
    expect(shouldShowOfflineProofForSlug('flatten-pdf')).toBe(true);
    expect(shouldShowOfflineProofForSlug('strip-exif-gps-photos')).toBe(true);
    expect(shouldShowOfflineProofForSlug('heic-to-pdf-offline')).toBe(true);
    expect(shouldShowOfflineProofForSlug('png-to-pdf')).toBe(false);
  });
});
