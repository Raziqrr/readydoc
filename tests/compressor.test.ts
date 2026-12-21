import { describe, expect, it } from 'vitest';
import { compressCanvasToBudget } from '../src/lib/compressor';
import { EXPORTERS, exportDocumentPack, exportSplitDocumentPacks } from '../src/lib/exporter';
import type { Canvas2DLike, CanvasFactory, CanvasLike, DocumentPage } from '../src/lib/types';

const TINY_PNG_BYTES = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='),
  (c) => c.charCodeAt(0)
);

const CLEAN_JPEG_BYTES = new Uint8Array([
  0xff, 0xd8,
  0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  0xff, 0xd9,
]);

function makeFakeCanvas(width: number, height: number): CanvasLike {
  const ctx: Canvas2DLike = {
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    imageSmoothingEnabled: true,
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    stroke: () => {},
    fillRect: () => {},
    strokeRect: () => {},
    clearRect: () => {},
    fillText: () => {},
    measureText: (t) => ({ width: t.length * 8 }),
    drawImage: () => {},
  };
  return {
    width,
    height,
    getContext: () => ctx,
  };
}

function makeFakeFactory(): CanvasFactory {
  return { create: (w, h) => makeFakeCanvas(w, h) };
}

const legacyPdfJsLoader = () =>
  import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as Promise<typeof import('pdfjs-dist')>;

describe('Adaptive target-size compressor & multi-format exporters', () => {
  it('converges strictly under maxBytes budget via quality and scale step-down', async () => {
    const startCanvas = makeFakeCanvas(2400, 1600);
    const result = await compressCanvasToBudget(
      startCanvas,
      'image/jpeg',
      500_000,
      (src, scale) => makeFakeCanvas(Math.round(src.width * scale), Math.round(src.height * scale)),
      async (canvas, _mime, quality) => {
        // Synthetic monotonic byte curve proportional to area * quality
        const estimatedBytes = Math.round(canvas.width * canvas.height * 0.25 * quality);
        return new Blob([new Uint8Array(estimatedBytes)], { type: 'image/jpeg' });
      }
    );

    expect(result.bytes.byteLength).toBeLessThanOrEqual(500_000);
    expect(result.mime).toBe('image/jpeg');
  });

  it('packages valid %PDF- headers and ZIP archives cleanly', async () => {
    // Minimal valid 1x1 PNG bytes
    const tinyPngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const pngBytes = Uint8Array.from(atob(tinyPngBase64), (c) => c.charCodeAt(0));

    const pdfArtifact = await EXPORTERS.pdf.package(
      [{ filename: 'front.png', bytes: pngBytes, mime: 'image/png', width: 1000, height: 700 }],
      'tenancy-pack'
    );
    const pdfHead = new TextDecoder().decode(new Uint8Array(await pdfArtifact.blob.slice(0, 5).arrayBuffer()));
    expect(pdfHead).toBe('%PDF-');
    expect(pdfArtifact.filename).toBe('tenancy-pack.pdf');

    const zipArtifact = await EXPORTERS.zip.package(
      [
        { filename: 'front.png', bytes: pngBytes, mime: 'image/png', width: 1000, height: 700 },
        { filename: 'back.png', bytes: pngBytes, mime: 'image/png', width: 1000, height: 700 },
      ],
      'tenancy-pack'
    );
    const zipHead = new Uint8Array(await zipArtifact.blob.slice(0, 2).arrayBuffer());
    expect(zipHead[0]).toBe(0x50); // 'P'
    expect(zipHead[1]).toBe(0x4b); // 'K'
    expect(zipArtifact.filename).toBe('tenancy-pack.zip');

    const jpgMulti = await EXPORTERS.jpg.package(
      [
        { filename: 'front.png', bytes: pngBytes, mime: 'image/jpeg', width: 1000, height: 700 },
        { filename: 'back.png', bytes: pngBytes, mime: 'image/jpeg', width: 1000, height: 700 },
      ],
      'id-readydoc'
    );
    expect(jpgMulti.extraFiles?.length).toBe(2);
    expect(jpgMulti.extraFiles?.[0].filename).toBe('id-readydoc-1.jpg');
    expect(jpgMulti.extraFiles?.[1].filename).toBe('id-readydoc-2.jpg');
  });

  it('keeps PNG exports strictly image/png when capped and signals budgetExceeded when unachievable', async () => {
    const startCanvas = makeFakeCanvas(2000, 1400);
    const pngUnder = await compressCanvasToBudget(
      startCanvas,
      'image/png',
      50_000,
      (src, scale) => makeFakeCanvas(Math.round(src.width * scale), Math.round(src.height * scale)),
      async (canvas) => {
        const size = Math.round((canvas.width * canvas.height) / 60);
        const buf = new Uint8Array(size);
        buf.set(TINY_PNG_BYTES, 0);
        return new Blob([buf], { type: 'image/png' });
      }
    );
    expect(pngUnder.mime).toBe('image/png');
    expect(pngUnder.budgetExceeded).toBe(false);
    expect(pngUnder.bytes.byteLength).toBeLessThanOrEqual(50_000);

    const pngOver = await compressCanvasToBudget(
      startCanvas,
      'image/png',
      5_000,
      (src, scale) => makeFakeCanvas(Math.round(src.width * scale), Math.round(src.height * scale)),
      async () => new Blob([new Uint8Array(30_000)], { type: 'image/png' })
    );
    expect(pngOver.mime).toBe('image/png');
    expect(pngOver.budgetExceeded).toBe(true);
  });

  it('enforces multi-page target budgets without 40 KB floor overshoot and splits over-budget batches', async () => {
    const originalCreateImageBitmap = globalThis.createImageBitmap;
    globalThis.createImageBitmap = (async () => ({
      width: 1200,
      height: 800,
      close: () => {},
    })) as unknown as typeof createImageBitmap;

    try {
      const makePages = (count: number): DocumentPage[] =>
        Array.from({ length: count }, (_, idx) => ({
          id: `pg-${idx}`,
          sourceName: `doc-${idx + 1}.png`,
          sourceType: 'image',
          sourceBlob: new Blob([TINY_PNG_BYTES], { type: 'image/png' }),
          width: 1200,
          height: 800,
          thumbnailUrl: '',
          prep: { rotation: 0, crop: null },
          redactions: [],
          applyWatermark: false,
        }));

      // 10 pages under 100 KB total budget (previously floored to 10 x 40 KB = 400+ KB!)
      const tenPages = makePages(10);
      const smallPack = await exportDocumentPack(
        tenPages,
        [],
        {
          format: 'zip',
          imageMime: 'image/jpeg',
          targetBytes: 100_000,
          baseFilename: 'ten-pages',
        },
        undefined,
        makeFakeFactory(),
        legacyPdfJsLoader,
        async (canvas, _mime, quality) => {
          const sz = Math.max(4_000, Math.round(canvas.width * canvas.height * 0.008 * quality));
          const buf = new Uint8Array(sz);
          buf.set(CLEAN_JPEG_BYTES, 0);
          return new Blob([buf], { type: 'image/jpeg' });
        }
      );
      expect(smallPack.totalBytes).toBeLessThanOrEqual(100_000);
      expect(smallPack.overBudget).toBe(false);
      expect(smallPack.verification?.passed).toBe(true);

      // Floor-limited batch: incompressible 55 KB JPEG pages x 4 > 100 KB cap -> flags overBudget & splits cleanly
      const fourHeavyPages = makePages(4);
      const encodeHeavy = async () => {
        const buf = new Uint8Array(55_000);
        // PRNG payload so ZIP DEFLATE cannot collapse synthetic bytes under budget
        let s = 0x12345678;
        for (let k = CLEAN_JPEG_BYTES.length - 2; k < buf.length - 2; k += 1) {
          s ^= s << 13;
          s ^= s >>> 17;
          s ^= s << 5;
          buf[k] = s & 0xff;
        }
        buf.set(CLEAN_JPEG_BYTES.subarray(0, CLEAN_JPEG_BYTES.length - 2), 0);
        buf[buf.length - 2] = 0xff;
        buf[buf.length - 1] = 0xd9;
        return new Blob([buf], { type: 'image/jpeg' });
      };

      const blocked = await exportDocumentPack(
        fourHeavyPages,
        [],
        {
          format: 'zip',
          imageMime: 'image/jpeg',
          targetBytes: 100_000,
          baseFilename: 'heavy-pack',
        },
        undefined,
        makeFakeFactory(),
        legacyPdfJsLoader,
        encodeHeavy
      );
      expect(blocked.overBudget).toBe(true);
      expect(blocked.totalBytes).toBeGreaterThan(100_000);

      const splitParts = await exportSplitDocumentPacks(
        fourHeavyPages,
        [],
        {
          format: 'zip',
          imageMime: 'image/jpeg',
          targetBytes: 100_000,
          baseFilename: 'heavy-pack',
        },
        undefined,
        makeFakeFactory(),
        legacyPdfJsLoader,
        encodeHeavy
      );
      expect(splitParts.length).toBe(4);
      for (const part of splitParts) {
        expect(part.totalBytes).toBeLessThanOrEqual(100_000);
        expect(part.overBudget).toBe(false);
        expect(part.verification?.passed).toBe(true);
      }
    } finally {
      globalThis.createImageBitmap = originalCreateImageBitmap;
    }
  });
});
