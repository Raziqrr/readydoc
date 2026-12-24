import type { WatermarkStyle } from './types';

export const MAX_PRESET_TEXT_LEN = 60;

const VALID_STYLES = new Set<WatermarkStyle>(['palang', 'tiled', 'diagonal', 'stamp']);

export interface WatermarkUrlPreset {
  purpose: string;
  recipient: string;
  style?: WatermarkStyle;
}

/**
 * Strips ASCII control chars, zero-width characters, and Unicode bidi override
 * characters, collapses whitespace, trims, and caps length for safe plain-text
 * display inside React inputs and canvas watermarks.
 */
export function sanitizePresetText(raw: string, maxLen = MAX_PRESET_TEXT_LEN): string {
  return raw
    .replace(/[\u0000-\u001F\u007F\u200B-\u200D\uFEFF\u202A-\u202E\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
    .trim();
}

/**
 * Parses a watermark request preset from a URL hash fragment (e.g.
 * `#purpose=Tenancy+KYC&recipient=Acme+Realty&style=tiled`). Using the fragment
 * keeps user-entered labels out of HTTP requests, Cloudflare logs, and Referer
 * headers. Returns null when neither purpose nor recipient is present.
 */
export function parseWatermarkPresetFromHash(hash: string): WatermarkUrlPreset | null {
  const trimmed = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!trimmed) return null;

  const params = new URLSearchParams(trimmed);
  const purpose = sanitizePresetText(params.get('purpose') ?? '');
  const recipient = sanitizePresetText(params.get('recipient') ?? '');
  if (!purpose && !recipient) return null;

  const rawStyle = (params.get('style') ?? '').trim().toLowerCase() as WatermarkStyle;
  const style = VALID_STYLES.has(rawStyle) ? rawStyle : undefined;

  return style ? { purpose, recipient, style } : { purpose, recipient };
}

/**
 * Builds a clean shareable ReadyDoc preset URL using the URL fragment (#...) so
 * recipient/purpose labels never leave the browser in HTTP requests or Referer
 * headers. Rejects non-http(s) base URLs and strips existing query/hash values.
 */
export function buildWatermarkShareUrl(originAndPath: string, preset: WatermarkUrlPreset): string {
  const url = new URL(originAndPath);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('Share URL must use http or https protocol.');
  }
  url.search = '';
  url.hash = '';

  const params = new URLSearchParams();
  const purpose = sanitizePresetText(preset.purpose);
  const recipient = sanitizePresetText(preset.recipient);
  if (purpose) params.set('purpose', purpose);
  if (recipient) params.set('recipient', recipient);
  if (preset.style && VALID_STYLES.has(preset.style)) {
    params.set('style', preset.style);
  }

  const encoded = params.toString();
  if (encoded) {
    url.hash = encoded;
  }
  return url.toString();
}
