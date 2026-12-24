import { describe, expect, it } from 'vitest';
import {
  buildWatermarkShareUrl,
  parseWatermarkPresetFromHash,
  sanitizePresetText,
} from '../src/lib/urlPresets';

describe('sanitizePresetText', () => {
  it('strips control, zero-width, and bidi override characters and collapses whitespace', () => {
    const dirty = '  Tenancy\u0000\n\tKYC\u200B\u202E\uFEFF   2026  ';
    expect(sanitizePresetText(dirty)).toBe('Tenancy KYC 2026');
  });

  it('caps length at 60 characters cleanly', () => {
    const long = 'A'.repeat(90);
    expect(sanitizePresetText(long)).toHaveLength(60);
  });
});

describe('parseWatermarkPresetFromHash', () => {
  it('parses purpose, recipient, and valid style from hash fragments', () => {
    expect(
      parseWatermarkPresetFromHash('#purpose=Tenancy+KYC&recipient=Acme%20%26%20Co&style=tiled')
    ).toEqual({
      purpose: 'Tenancy KYC',
      recipient: 'Acme & Co',
      style: 'tiled',
    });
  });

  it('accepts recipient-only or purpose-only presets and ignores invalid style', () => {
    expect(parseWatermarkPresetFromHash('#recipient=HR+Team&style=bogus')).toEqual({
      purpose: '',
      recipient: 'HR Team',
    });
    expect(parseWatermarkPresetFromHash('purpose=Loan+App')).toEqual({
      purpose: 'Loan App',
      recipient: '',
    });
  });

  it('returns null for empty hash or style-only hash', () => {
    expect(parseWatermarkPresetFromHash('')).toBeNull();
    expect(parseWatermarkPresetFromHash('#')).toBeNull();
    expect(parseWatermarkPresetFromHash('#style=tiled')).toBeNull();
  });

  it('preserves HTML/script-looking text as plain text (rendered safely without HTML parsing)', () => {
    const parsed = parseWatermarkPresetFromHash('#purpose=%3Cimg+src%3Dx+onerror%3Dalert(1)%3E');
    expect(parsed?.purpose).toBe('<img src=x onerror=alert(1)>');
  });
});

describe('buildWatermarkShareUrl', () => {
  it('round-trips via hash fragment, stripping existing query and hash values', () => {
    const built = buildWatermarkShareUrl(
      'https://readydoc.dev/watermark-id-online/?utm_source=test#old=1',
      { purpose: 'Visa Application', recipient: 'Embassy & Consular=Dept', style: 'diagonal' }
    );
    const parsedUrl = new URL(built);
    expect(parsedUrl.origin + parsedUrl.pathname).toBe('https://readydoc.dev/watermark-id-online/');
    expect(parsedUrl.search).toBe('');
    expect(parseWatermarkPresetFromHash(parsedUrl.hash)).toEqual({
      purpose: 'Visa Application',
      recipient: 'Embassy & Consular=Dept',
      style: 'diagonal',
    });
  });

  it('rejects non-http(s) base URLs', () => {
    expect(() =>
      buildWatermarkShareUrl('javascript:alert(1)', { purpose: 'Test', recipient: '' })
    ).toThrow(/http/i);
  });
});
