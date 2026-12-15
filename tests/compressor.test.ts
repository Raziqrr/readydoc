import { describe, expect, it } from 'vitest';
import { compressCanvasToBudget } from '../src/lib/compressor';
import { EXPORTERS } from '../src/lib/exporter';
import type { CanvasLike } from '../src/lib/types';

function makeFakeCanvas(width: number, height: number): CanvasLike {
  return {
    width,
    height,
    getContext: () => null,
  };
}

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
      'mykad-readydoc'
    );
    expect(jpgMulti.extraFiles?.length).toBe(2);
    expect(jpgMulti.extraFiles?.[0].filename).toBe('mykad-readydoc-1.jpg');
    expect(jpgMulti.extraFiles?.[1].filename).toBe('mykad-readydoc-2.jpg');
  });
});
