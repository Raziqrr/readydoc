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
  });

  it('rejects JPEG bytes disguised with PNG mime or extension and ignores ZIP folder entries', async () => {
    const disguisedPng: ExportArtifact = {
      filename: 'fake.png',
      blob: new Blob([CLEAN_JPEG_BYTES], { type: 'image/png' }),
      mime: 'image/png',
      totalBytes: CLEAN_JPEG_BYTES.length,
      lowResolutionWarning: false,
      usedMaxEdge: 1000,
    };
    const mismatchReport = await verifyExportArtifact(disguisedPng, legacyPdfJsLoader);
    expect(mismatchReport.passed).toBe(false);
    expect(mismatchReport.failureReason).toMatch(/Format mismatch/i);

    // ZIP with a 0-byte directory entry should verify valid image entries without crashing
    const zipWithDir = zipSync({
      'pages/': new Uint8Array(0),
      'pages/01-front.png': TINY_PNG_BYTES,
    });
    const dirZipReport = await verifyExportArtifact(
      {
        filename: 'dir-pack.zip',
        blob: new Blob([new Uint8Array(zipWithDir)], { type: 'application/zip' }),
        mime: 'application/zip',
        totalBytes: zipWithDir.length,
        lowResolutionWarning: false,
        usedMaxEdge: 1000,
      },
      legacyPdfJsLoader,
      1
    );
    expect(dirZipReport.passed).toBe(true);
    expect(dirZipReport.checkedFileCount).toBe(1);
  });

  it('fails closed on corrupt PDF or ZIP containers without throwing', async () => {
    const corruptPdfReport = await verifyExportArtifact(
      {
        filename: 'broken.pdf',
        blob: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'application/pdf' }),
        mime: 'application/pdf',
        totalBytes: 4,
        lowResolutionWarning: false,
        usedMaxEdge: 1000,
      },
      legacyPdfJsLoader
    );
    expect(corruptPdfReport.passed).toBe(false);
    expect(corruptPdfReport.failureReason).toMatch(/Unable to verify/i);

    const corruptZipReport = await verifyExportArtifact(
      {
        filename: 'broken.zip',
        blob: new Blob([new Uint8Array([5, 6, 7, 8])], { type: 'application/zip' }),
        mime: 'application/zip',
        totalBytes: 4,
        lowResolutionWarning: false,
        usedMaxEdge: 1000,
      },
      legacyPdfJsLoader
    );
    expect(corruptZipReport.passed).toBe(false);
    expect(corruptZipReport.failureReason).toMatch(/Unable to verify/i);
  });

  it('encrypts PDF with AES-256 Unicode/space password and proves bypass & wrong password are blocked', async () => {
    const unicodePw = ' s3cr3t!#✓ ';
    const lockedArtifact = await EXPORTERS.pdf.package(
      [{ filename: 'id.png', bytes: TINY_PNG_BYTES, mime: 'image/png', width: 1000, height: 700 }],
      'locked-doc',
      unicodePw
    );

    const verifiedLocked = await verifyExportArtifact(lockedArtifact, legacyPdfJsLoader, 1, unicodePw);
    expect(verifiedLocked.passed).toBe(true);
    expect(verifiedLocked.passwordVerified).toBe(true);
    expect(verifiedLocked.selectableChars).toBe(0);
    expect(verifiedLocked.metadataTags).toBe(0);
    expect(verifiedLocked.summaryText).toContain('AES-256 locked');

    // Passing unencrypted artifact with expectedPassword MUST fail bypass probe!
    const unlockedArtifact = await EXPORTERS.pdf.package(
      [{ filename: 'id.png', bytes: TINY_PNG_BYTES, mime: 'image/png', width: 1000, height: 700 }],
      'unlocked-doc'
    );
    const bypassFail = await verifyExportArtifact(unlockedArtifact, legacyPdfJsLoader, 1, unicodePw);
    expect(bypassFail.passed).toBe(false);
    expect(bypassFail.failureReason).toMatch(/bypass/i);

    // 0xFE COM comment JPEG also blocked cleanly by verifyExportArtifact
    const comMsg = new TextEncoder().encode('Leaked comment');
    const comLen = comMsg.length + 2;
    const comJpg = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xfe, (comLen >> 8) & 0xff, comLen & 0xff,
      ...comMsg,
      0xff, 0xd9,
    ]);
    const comReport = await verifyExportArtifact(
      {
        filename: 'com.jpg',
        blob: new Blob([comJpg], { type: 'image/jpeg' }),
        mime: 'image/jpeg',
        totalBytes: comJpg.length,
        lowResolutionWarning: false,
        usedMaxEdge: 1000,
      },
      legacyPdfJsLoader
    );
    expect(comReport.passed).toBe(false);
    expect(comReport.failureReason).toMatch(/comment/i);

    // PDFString containing ')( \' characters encrypted repeatedly MUST never corrupt syntax
    const { PDFName, PDFString } = await import('pdf-lib');
    const { encryptPdfBytesAes256 } = await import('../src/lib/pdfEncrypt');
    const strDoc = await PDFDocument.create({ updateMetadata: false });
    strDoc.addPage([200, 200]);
    for (let i = 0; i < 12; i += 1) {
      strDoc.catalog.set(
        PDFName.of(`S${i}`),
        PDFString.of(`paren\\)\\(slash\\\\${i}_${'X'.repeat(24)}`)
      );
    }
    const rawStrPdf = new Uint8Array(
      await strDoc.save({ useObjectStreams: false, updateFieldAppearances: false })
    );
    const encStrPdf = await encryptPdfBytesAes256(rawStrPdf, 'HexEscape#1');
    const { inspectPdfBytes, inspectPdfEncryptionHeader } = await import('../src/lib/leakCheck');
    const encHeader = inspectPdfEncryptionHeader(encStrPdf);
    expect(encHeader.encryptionV).toBe(5);
    expect(encHeader.encryptionR).toBe(6);
    expect(encHeader.algorithmLabel).toBe('AES-256 R6');

    const parsedStr = await inspectPdfBytes(encStrPdf, legacyPdfJsLoader, {
      password: 'HexEscape#1',
      probeTrivialPasswords: false,
    });
    expect(parsedStr.pageCount).toBe(1);
    expect(parsedStr.security?.isEncrypted).toBe(true);

    // Injecting raw unencrypted <x:xmpmeta> after encryption must cause verifyExportArtifact to fail closed!
    const poisoned = new Uint8Array([
      ...encStrPdf,
      ...new TextEncoder().encode('\n% <x:xmpmeta xmlns:x="adobe:ns:meta/">leaked</x:xmpmeta>\n'),
    ]);
    const poisonedVerify = await verifyExportArtifact(
      {
        filename: 'poisoned.pdf',
        blob: new Blob([poisoned], { type: 'application/pdf' }),
        mime: 'application/pdf',
        totalBytes: poisoned.length,
        lowResolutionWarning: false,
        usedMaxEdge: 1000,
      },
      legacyPdfJsLoader,
      1,
      'HexEscape#1'
    );
    expect(poisonedVerify.passed).toBe(false);
    expect(poisonedVerify.failureReason).toMatch(/plaintext XMP|plain/i);
  });

  it('verifies mixed PDF and image ZIP archives cleanly per entry (#31)', async () => {
    const cleanPdfArtifact = await EXPORTERS.pdf.package(
      [{ filename: 'id.png', bytes: TINY_PNG_BYTES, mime: 'image/png', width: 100, height: 100 }],
      'clean-doc'
    );
    const cleanPdfBytes = new Uint8Array(await cleanPdfArtifact.blob.arrayBuffer());
    const mixedZip = zipSync({
      'docs/': new Uint8Array(0),
      'docs/01-id.pdf': cleanPdfBytes,
      'docs/02-back.png': TINY_PNG_BYTES,
    });
    const mixedReport = await verifyExportArtifact(
      {
        filename: 'mixed.zip',
        blob: new Blob([new Uint8Array(mixedZip)], { type: 'application/zip' }),
        mime: 'application/zip',
        totalBytes: mixedZip.length,
        lowResolutionWarning: false,
        usedMaxEdge: 1000,
      },
      legacyPdfJsLoader,
      2
    );
    expect(mixedReport.passed).toBe(true);
    expect(mixedReport.checkedFileCount).toBe(2);

    const leakyDoc = await PDFDocument.create({ updateMetadata: false });
    leakyDoc.setAuthor('Leak Author');
    leakyDoc.addPage([100, 100]);
    const leakyPdfBytes = new Uint8Array(await leakyDoc.save({ updateFieldAppearances: false }));
    const badMixedZip = zipSync({
      '01-leaky.pdf': leakyPdfBytes,
      '02-back.png': TINY_PNG_BYTES,
    });
    const badMixedReport = await verifyExportArtifact(
      {
        filename: 'bad-mixed.zip',
        blob: new Blob([new Uint8Array(badMixedZip)], { type: 'application/zip' }),
        mime: 'application/zip',
        totalBytes: badMixedZip.length,
        lowResolutionWarning: false,
        usedMaxEdge: 1000,
      },
      legacyPdfJsLoader,
      2
    );
    expect(badMixedReport.passed).toBe(false);
    expect(badMixedReport.failureReason).toMatch(/01-leaky\.pdf/i);
  });
});
