import { describe, expect, it } from 'vitest';
import { sniffMagicBytes } from '../src/lib/ingest';
import { sanitizeFilename, rotateStep, getOrientedDimensions, normalizeRect } from '../src/lib/geometry';

describe('OWASP magic-byte sniffing & filename sanitization', () => {
  it('identifies valid JPEG, PNG, WebP, HEIC, and PDF headers', () => {
    expect(sniffMagicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('jpeg');
    expect(sniffMagicBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))).toBe('png');
    expect(sniffMagicBytes(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe('webp');
    expect(sniffMagicBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0, 0, 0, 0]))).toBe('pdf');
    expect(
      sniffMagicBytes(new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]))
    ).toBe('heic');
  });

  it('rejects spoofed HTML/SVG payloads disguised as images', () => {
    const htmlBytes = new TextEncoder().encode('<html><script>alert(1)</script></html>');
    const svgBytes = new TextEncoder().encode('<svg onload=alert(1)></svg>');
    expect(sniffMagicBytes(htmlBytes)).toBeNull();
    expect(sniffMagicBytes(svgBytes)).toBeNull();
    expect(sniffMagicBytes(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it('sanitizes path traversal and unsafe filename characters', () => {
    expect(sanitizeFilename('../../<evil>:name?.pdf')).toBe('evil-name');
    expect(sanitizeFilename('...')).toBe('readydoc-export');
    expect(sanitizeFilename('MyKad_Tenancy-2026.jpg')).toBe('MyKad_Tenancy-2026');
  });

  it('computes oriented and cropped dimensions accurately', () => {
    expect(rotateStep(270, 90)).toBe(0);
    expect(rotateStep(0, -90)).toBe(270);
    const dims = getOrientedDimensions(2000, 1000, {
      rotation: 90,
      crop: { x: 0.1, y: 0.2, width: 0.5, height: 0.5 },
    });
    expect(dims).toEqual({ width: 500, height: 1000 });
    expect(normalizeRect({ x: 0.8, y: 0.8, width: -0.4, height: -0.3 })).toEqual({
      x: 0.4,
      y: 0.5,
      width: 0.4,
      height: 0.30000000000000004,
    });
  });
});
