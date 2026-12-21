import { describe, expect, it } from 'vitest';
import { exportDocumentBundles, exportSplitDocumentPacks } from '../src/lib/exporter';
import type { Canvas2DLike, CanvasFactory, CanvasLike, DocumentPage } from '../src/lib/types';

function makeMockCanvasFactory(): CanvasFactory {
  return {
    create(w: number, h: number): CanvasLike {
      const ctx: Canvas2DLike = {
        globalAlpha: 1,
        fillStyle: '#000',
        strokeStyle: '#000',
        lineWidth: 1,
        lineCap: 'butt',
        font: '12px sans-serif',
        textAlign: 'left',
        textBaseline: 'top',
        imageSmoothingEnabled: true,
        save() {},
        restore() {},
        translate() {},
        rotate() {},
        scale() {},
        beginPath() {},
        moveTo() {},
        lineTo() {},
        stroke() {},
        fillRect() {},
        strokeRect() {},
        clearRect() {},
        fillText() {},
        measureText: () => ({ width: 8 }),
        drawImage() {},
      };
      return {
        width: w,
        height: h,
        getContext: () => ctx,
      };
    },
  };
}

function makeFakePage(id: string, sourceFileId: string, sourceName: string, blob: Blob): DocumentPage {
  return {
    id,
    sourceFileId,
    sourceName,
    sourceType: 'image',
    sourceBlob: blob,
    width: 100,
    height: 100,
    thumbnailUrl: '',
    prep: { rotation: 0, crop: null },
    redactions: [],
    applyWatermark: true,
  };
}

// Valid minimal 1x1 PNG bytes
const TINY_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

// PNG with a tEXt metadata chunk so verifyExport flags metadataTags > 0
const PNG_WITH_TEXT_META = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
  0x00, 0x00, 0x00, 0x09, 0x74, 0x45, 0x58, 0x74, 0x4b, 0x65, 0x79, 0x00, 0x56, 0x61, 0x6c, 0x75, 0x65,
  0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

describe('exportDocumentBundles (#31) & split-batch non-blocking override (H1)', () => {
  it('groups duplicate filenames separately by sourceFileId with 01-/02-/03- prefixes', async () => {
    const fakeBlob = new Blob([TINY_PNG], { type: 'image/png' });
    const origCreateBitmap = globalThis.createImageBitmap;
    globalThis.createImageBitmap = (async () => ({ width: 100, height: 100, close() {} })) as unknown as typeof createImageBitmap;
    try {
      const pages = [
        makeFakePage('p1', 'src-1', 'scan.png', fakeBlob),
        makeFakePage('p2', 'src-2', 'scan.png', fakeBlob),
        makeFakePage('p3', 'src-3', 'payslip.png', fakeBlob),
      ];
      const res = await exportDocumentBundles(
        pages,
        [],
        {
          format: 'png',
          imageMime: 'image/png',
          targetBytes: null,
          baseFilename: 'bundle',
          exportMode: 'per-document',
        },
        undefined,
        makeMockCanvasFactory(),
        undefined,
        async () => new Blob([TINY_PNG], { type: 'image/png' })
      );

      expect(res.files.map((f) => f.filename)).toEqual([
        '01-scan.png',
        '02-scan.png',
        '03-payslip.png',
      ]);
      expect(res.summaries).toHaveLength(3);
      expect(res.anyVerificationFailed).toBe(false);
    } finally {
      globalThis.createImageBitmap = origCreateBitmap;
    }
  });

  it('does not throw in exportSplitDocumentPacks when verification flags retained metadata (#29/H1)', async () => {
    const fakeBlob = new Blob([PNG_WITH_TEXT_META], { type: 'image/png' });
    const origCreateBitmap = globalThis.createImageBitmap;
    globalThis.createImageBitmap = (async () => ({ width: 100, height: 100, close() {} })) as unknown as typeof createImageBitmap;
    try {
      const pages = [
        makeFakePage('p1', 'src-1', 'a.png', fakeBlob),
        makeFakePage('p2', 'src-2', 'b.png', fakeBlob),
      ];
      const parts = await exportSplitDocumentPacks(
        pages,
        [],
        {
          format: 'png',
          imageMime: 'image/png',
          targetBytes: 500,
          baseFilename: 'pack',
        },
        undefined,
        makeMockCanvasFactory(),
        undefined,
        async () => new Blob([PNG_WITH_TEXT_META], { type: 'image/png' })
      );
      expect(parts.length).toBeGreaterThanOrEqual(1);
      expect(parts[0].verification?.passed).toBe(false);
    } finally {
      globalThis.createImageBitmap = origCreateBitmap;
    }
  });
});
