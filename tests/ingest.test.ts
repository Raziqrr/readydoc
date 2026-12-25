import { describe, expect, it, vi } from 'vitest';
import { ingestFiles, readRasterHeaderDimensions, sniffMagicBytes } from '../src/lib/ingest';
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
    expect(sanitizeFilename('ID_Tenancy-2026.jpg')).toBe('ID_Tenancy-2026');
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

  it('catches >100 MP rasters, polyglot EXIF-thumbnail JPEGs, AVIF mif1 spoofing, and leading-%PDF- offsets', async () => {
    // Nested 160x120 EXIF thumbnail FF C0 inside APP1 >4KB before main 15000x12000 SOF2 frame
    const app1Body = new Uint8Array(4096);
    app1Body.set([0x45, 0x78, 0x69, 0x66, 0, 0, 0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 120, 0, 160], 0);
    const app1Len = app1Body.length + 2;
    const sof2 = [0xff, 0xc2, 0x00, 0x0b, 0x08, 0x2e, 0xe0, 0x3a, 0x98, 0x03, 0x01, 0x11, 0x00]; // 12000 x 15000
    const bombJpg = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xe1, (app1Len >> 8) & 0xff, app1Len & 0xff,
      ...app1Body,
      ...sof2,
      0xff, 0xd9,
    ]);
    expect(readRasterHeaderDimensions(bombJpg, 'jpeg')).toEqual({ width: 15000, height: 12000 });

    const bombFile = new File([bombJpg], 'bomb.jpg', { type: 'image/jpeg' });
    const bombResult = await ingestFiles([bombFile]);
    expect(bombResult.pages).toHaveLength(0);
    expect(bombResult.errors[0]).toMatch(/100 megapixels/i);
    expect(bombResult.errors[0]).toContain('Compress PDF tool (under 1 MB)');

    // Packed 14-bit VP8L 12000x9000 WebP (>100 MP)
    const wMinus1 = 12000 - 1;
    const hMinus1 = 9000 - 1;
    const bits = ((hMinus1 & 0x3fff) << 14) | (wMinus1 & 0x3fff);
    const webpBomb = new Uint8Array(30);
    webpBomb.set(new TextEncoder().encode('RIFF'), 0);
    webpBomb.set(new TextEncoder().encode('WEBP'), 8);
    webpBomb.set(new TextEncoder().encode('VP8L'), 12);
    webpBomb[20] = 0x2f;
    webpBomb[21] = bits & 0xff;
    webpBomb[22] = (bits >>> 8) & 0xff;
    webpBomb[23] = (bits >>> 16) & 0xff;
    webpBomb[24] = (bits >>> 24) & 0xff;
    expect(readRasterHeaderDimensions(webpBomb, 'webp')).toEqual({ width: 12000, height: 9000 });

    // mif1 + avif (no heic) rejected; mif1 + heic accepted; shifted %PDF- at offset 512 accepted
    const enc = new TextEncoder();
    const avifMif1 = new Uint8Array(24);
    avifMif1.set([0, 0, 0, 24], 0);
    avifMif1.set(enc.encode('ftypmif1'), 4);
    avifMif1.set(enc.encode('\0\0\0\0avif'), 12);
    expect(sniffMagicBytes(avifMif1)).toBeNull();

    const heicMif1 = new Uint8Array(24);
    heicMif1.set([0, 0, 0, 24], 0);
    heicMif1.set(enc.encode('ftypmif1'), 4);
    heicMif1.set(enc.encode('\0\0\0\0heic'), 12);
    expect(sniffMagicBytes(heicMif1)).toBe('heic');

    const offsetPdf = new Uint8Array(600);
    offsetPdf.set(enc.encode('%PDF-1.7'), 512);
    expect(sniffMagicBytes(offsetPdf)).toBe('pdf');
  });

  it('survives corrupt middle PDF page without losing valid pages', async () => {
    const cleanPdfHeader = new TextEncoder().encode('%PDF-1.7\n%%EOF\n');
    const pdfFile = new File([cleanPdfHeader], 'partial.pdf', { type: 'application/pdf' });

    const origCreateElement = globalThis.document?.createElement;
    const origCreateUrl = URL.createObjectURL;
    let urlSeq = 0;
    URL.createObjectURL = vi.fn(() => `blob:mock-${++urlSeq}`);

    if (typeof document === 'undefined') {
      (globalThis as unknown as Record<string, unknown>).OffscreenCanvas = class {
        width: number;
        height: number;
        constructor(w: number, h: number) {
          this.width = w;
          this.height = h;
        }
        getContext() {
          return { clearRect() {} };
        }
        async convertToBlob() {
          return new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
        }
      };
    }

    const fakeLoader = async () =>
      ({
        GlobalWorkerOptions: { workerSrc: '' },
        getDocument: () => ({
          promise: Promise.resolve({
            numPages: 3,
            getPage: async (n: number) => {
              if (n === 2) throw new Error('Corrupt XRef stream on page 2');
              return {
                getViewport: () => ({ width: 300, height: 400 }),
                render: () => ({ promise: Promise.resolve(), cancel() {} }),
                cleanup() {},
              };
            },
            cleanup: async () => {},
          }),
          destroy: async () => {},
        }),
      }) as unknown as typeof import('pdfjs-dist');

    try {
      const res = await ingestFiles([pdfFile], undefined, { pdfjsLoader: fakeLoader });
      expect(res.pages.map((p) => p.pdfPageNumber)).toEqual([1, 3]);
      expect(res.errors).toHaveLength(1);
      expect(res.errors[0]).toContain('Skipped page 2');
    } finally {
      URL.createObjectURL = origCreateUrl;
      void origCreateElement;
    }
  });
});
