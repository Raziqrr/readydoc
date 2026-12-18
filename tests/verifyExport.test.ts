import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { zipSync } from 'fflate';
import { EXPORTERS } from '../src/lib/exporter';
import { verifyExportArtifact } from '../src/lib/verifyExport';
import type { ExportArtifact } from '../src/lib/types';

const legacyPdfJsLoader = () =>
  import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as Promise<typeof import('pdfjs-dist')>;

const TINY_PNG_BYTES = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='),
  (c) => c.charCodeAt(0)
);

// Minimal JFIF JPEG (>= 12 bytes for sniffMagicBytes, zero APP1-APP15 metadata blocks)
const CLEAN_JPEG_BYTES = new Uint8Array([
  0xff, 0xd8,
  0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  0xff, 0xd9,
]);

function makeDirtyJpegWithGps(): Uint8Array {
  const app1Payload = [
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
    0x01, 0x00,
    0x25, 0x88, 0x04, 0x00, 0x01, 0x00, 0x00, 0x00, 0x1a, 0x00, 0x00, 0x00,
  ];
  const segLen = app1Payload.length + 2;
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe1, (segLen >> 8) & 0xff, segLen & 0xff,
    ...app1Payload,
    0xff, 0xd9,
  ]);
}

describe('Automatic post-export redaction & EXIF self-verification (#13)', () => {
  it('passes clean flattened PDF, JPEG, PNG, and ZIP export artifacts', async () => {
    const pdfArtifact = await EXPORTERS.pdf.package(
      [{ filename: 'id.png', bytes: TINY_PNG_BYTES, mime: 'image/png', width: 1000, height: 700 }],
      'id-readydoc'
    );
    const pdfVerification = await verifyExportArtifact(pdfArtifact, legacyPdfJsLoader);
    expect(pdfVerification.passed).toBe(true);
    expect(pdfVerification.selectableChars).toBe(0);
    expect(pdfVerification.annotations).toBe(0);
    expect(pdfVerification.metadataTags).toBe(0);

    const jpgArtifact: ExportArtifact = {
      filename: 'id-readydoc.jpg',
      blob: new Blob([CLEAN_JPEG_BYTES], { type: 'image/jpeg' }),
      mime: 'image/jpeg',
      totalBytes: CLEAN_JPEG_BYTES.length,
      lowResolutionWarning: false,
      usedMaxEdge: 1200,
    };
    const jpgVerification = await verifyExportArtifact(jpgArtifact, legacyPdfJsLoader);
    expect(jpgVerification.passed).toBe(true);
    expect(jpgVerification.exifGpsFound).toBe(false);

    const pngArtifact = await EXPORTERS.png.package(
      [{ filename: 'id.png', bytes: TINY_PNG_BYTES, mime: 'image/png', width: 1000, height: 700 }],
      'id-readydoc'
    );
    const pngVerification = await verifyExportArtifact(pngArtifact, legacyPdfJsLoader);
    expect(pngVerification.passed).toBe(true);

    const zipArtifact = await EXPORTERS.zip.package(
      [
        { filename: 'p1.png', bytes: TINY_PNG_BYTES, mime: 'image/png', width: 1000, height: 700 },
        { filename: 'p2.png', bytes: TINY_PNG_BYTES, mime: 'image/png', width: 1000, height: 700 },
      ],
      'id-pack'
    );
    const zipVerification = await verifyExportArtifact(zipArtifact, legacyPdfJsLoader);
    expect(zipVerification.passed).toBe(true);
    expect(zipVerification.checkedFileCount).toBe(2);
  });

  it('fails closed if exported PDF retains selectable text or identifying metadata', async () => {
    const dirtyPdf = await PDFDocument.create();
    dirtyPdf.setAuthor('Jane Leak');
    const font = await dirtyPdf.embedFont(StandardFonts.Helvetica);
    const page = dirtyPdf.addPage([400, 400]);
    page.drawText('Secret Account 4111-1111', { x: 40, y: 300, size: 12, font });
    const bytes = await dirtyPdf.save();

    const dirtyArtifact: ExportArtifact = {
      filename: 'leaky.pdf',
      blob: new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
      mime: 'application/pdf',
      totalBytes: bytes.length,
      lowResolutionWarning: false,
      usedMaxEdge: 1000,
    };

    const report = await verifyExportArtifact(dirtyArtifact, legacyPdfJsLoader);
    expect(report.passed).toBe(false);
    expect(report.selectableChars).toBeGreaterThan(0);
    expect(report.failureReason).toMatch(/copyable/i);
  });

  it('fails closed if exported JPEG or ZIP contains EXIF GPS location tags', async () => {
    const gpsJpeg = makeDirtyJpegWithGps();
    const zipped = zipSync({ '01-photo.jpg': gpsJpeg });

    const dirtyZipArtifact: ExportArtifact = {
      filename: 'pack.zip',
      blob: new Blob([new Uint8Array(zipped)], { type: 'application/zip' }),
      mime: 'application/zip',
      totalBytes: zipped.length,
      lowResolutionWarning: false,
      usedMaxEdge: 1000,
    };

    const report = await verifyExportArtifact(dirtyZipArtifact, legacyPdfJsLoader);
    expect(report.passed).toBe(false);
    expect(report.exifGpsFound).toBe(true);
    expect(report.failureReason).toMatch(/GPS location/i);
    expect(report.failureReason).toMatch(/Camera metadata/i);
  });

  it('passes JPEG containing benign APP2 color-profile marker without EXIF/XMP/GPS (#29)', async () => {
    const iccPayload = Array.from(new TextEncoder().encode('ICC_PROFILE\0')).concat([1, 1, 0, 0]);
    const app2Len = iccPayload.length + 2;
    const jpegWithIcc = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xe2, (app2Len >> 8) & 0xff, app2Len & 0xff,
      ...iccPayload,
      0xff, 0xd9,
    ]);

    const artifact: ExportArtifact = {
      filename: 'id-color-profile.jpg',
      blob: new Blob([jpegWithIcc], { type: 'image/jpeg' }),
      mime: 'image/jpeg',
      totalBytes: jpegWithIcc.length,
      lowResolutionWarning: false,
      usedMaxEdge: 1200,
    };

    const report = await verifyExportArtifact(artifact, legacyPdfJsLoader);
    expect(report.passed).toBe(true);
    expect(report.metadataTags).toBe(0);
    expect(report.exifGpsFound).toBe(false);

    // Also verify benign APP14 Adobe marker passes without false-positive camera block
    const adobePayload = Array.from(new TextEncoder().encode('Adobe')).concat([0, 100, 0, 0, 0, 0, 1]);
    const app14Len = adobePayload.length + 2;
    const jpegWithAdobe = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xee, (app14Len >> 8) & 0xff, app14Len & 0xff,
      ...adobePayload,
      0xff, 0xd9,
    ]);
    const adobeReport = await verifyExportArtifact(
      {
        filename: 'id-adobe-color.jpg',
        blob: new Blob([jpegWithAdobe], { type: 'image/jpeg' }),
        mime: 'image/jpeg',
        totalBytes: jpegWithAdobe.length,
        lowResolutionWarning: false,
        usedMaxEdge: 1200,
      },
      legacyPdfJsLoader
    );
    expect(adobeReport.passed).toBe(true);
    expect(adobeReport.metadataTags).toBe(0);
  });
});
