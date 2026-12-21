import { describe, expect, it } from 'vitest';
import { sniffMagicBytes } from '../src/lib/ingest';
import {
  inspectDocumentFile,
  inspectJpegExifBytes,
  inspectPngMetadataChunks,
} from '../src/lib/leakCheck';
import { EXPORTERS } from '../src/lib/exporter';
import { verifyExportArtifact } from '../src/lib/verifyExport';
import { buildPiiMatchesFromRuns } from '../src/lib/pii/pdfTextScanner';
import {
  buildSyntheticHeicHeader,
  buildSyntheticJpeg,
  buildSyntheticPdf,
  buildSyntheticPng,
  buildSyntheticWebP,
} from './helpers/fixtures';

const legacyPdfJsLoader = () =>
  import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as Promise<typeof import('pdfjs-dist')>;

describe('Full 5-format file matrix & adversarial container testing', () => {
  it('sniffs all 5 supported formats (JPEG, PNG, WebP, HEIC brands, PDF) and rejects poisoned payloads', () => {
    expect(sniffMagicBytes(buildSyntheticJpeg())).toBe('jpeg');
    expect(sniffMagicBytes(buildSyntheticPng())).toBe('png');
    expect(sniffMagicBytes(buildSyntheticWebP(false))).toBe('webp');
    expect(sniffMagicBytes(buildSyntheticWebP(true))).toBe('webp');
    expect(sniffMagicBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0, 0, 0, 0]))).toBe('pdf');

    for (const brand of ['heic', 'heix', 'hevc', 'mif1', 'msf1'] as const) {
      expect(sniffMagicBytes(buildSyntheticHeicHeader(brand))).toBe('heic');
    }

    // Adversarial payloads
    expect(sniffMagicBytes(new Uint8Array(0))).toBeNull();
    expect(sniffMagicBytes(new Uint8Array([0x25, 0x50, 0x44]))).toBeNull();
    expect(sniffMagicBytes(new TextEncoder().encode('<svg onload=alert(1)></svg>'))).toBeNull();
    expect(sniffMagicBytes(new TextEncoder().encode('<!DOCTYPE html><html><script>1</script></html>'))).toBeNull();
  });

  it('detects GPS EXIF, XMP, and IPTC in JPEG and tEXt/eXIf chunks in PNG', async () => {
    const cleanJpeg = inspectJpegExifBytes(buildSyntheticJpeg());
    expect(cleanJpeg.hasExif).toBe(false);
    expect(cleanJpeg.hasGpsTag).toBe(false);
    expect(cleanJpeg.hasXmp).toBe(false);

    const gpsJpeg = inspectJpegExifBytes(buildSyntheticJpeg({ withGps: true }));
    expect(gpsJpeg.hasExif).toBe(true);
    expect(gpsJpeg.hasGpsTag).toBe(true);

    const xmpJpeg = inspectJpegExifBytes(buildSyntheticJpeg({ withXmp: true }));
    expect(xmpJpeg.hasXmp).toBe(true);
    expect(xmpJpeg.appSegmentCount).toBe(1);

    const iptcJpeg = inspectJpegExifBytes(buildSyntheticJpeg({ withIptc: true }));
    expect(iptcJpeg.hasExif).toBe(true);

    // Benign browser-emitted APP2 ICC_PROFILE color space segment must NOT trigger false-positive camera block
    const iccPayload = new TextEncoder().encode('ICC_PROFILE\0\x01\x01\x00\x00');
    const iccLen = iccPayload.length + 2;
    const iccJpeg = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xe2, (iccLen >> 8) & 0xff, iccLen & 0xff,
      ...iccPayload,
      0xff, 0xd9,
    ]);
    const iccSummary = inspectJpegExifBytes(iccJpeg);
    expect(iccSummary.appSegmentCount).toBe(0);
    expect(iccSummary.hasExif).toBe(false);

    const dirtyPng = buildSyntheticPng({
      textChunks: [
        ['Author', 'Jane Doe'],
        ['Comment', 'Internal Scan'],
      ],
      withExifChunk: true,
    });
    const pngSummary = inspectPngMetadataChunks(dirtyPng);
    expect(pngSummary.hasExifChunk).toBe(true);
    expect(pngSummary.textKeys).toEqual(['Author', 'Comment']);

    const pngArtifactReport = await verifyExportArtifact(
      {
        filename: 'dirty.png',
        blob: new Blob([new Uint8Array(dirtyPng)], { type: 'image/png' }),
        mime: 'image/png',
        totalBytes: dirtyPng.length,
        lowResolutionWarning: false,
        usedMaxEdge: 1000,
      },
      legacyPdfJsLoader
    );
    expect(pngArtifactReport.passed).toBe(false);
    expect(pngArtifactReport.metadataTags).toBe(3);
  });

  it('flags WebP/HEIC uploads safely and verifies multi-page PDF leak & clean flattening matrix', async () => {
    const heicFile = new File([new Uint8Array(buildSyntheticHeicHeader('heic'))], 'photo.heic', {
      type: 'image/heic',
    });
    const heicReport = await inspectDocumentFile(heicFile);
    expect(heicReport.kind).toBe('heic');
    expect(heicReport.verdict).toBe('warning');

    const webpFile = new File([new Uint8Array(buildSyntheticWebP(true))], 'scan.webp', {
      type: 'image/webp',
    });
    const webpReport = await inspectDocumentFile(webpFile);
    expect(webpReport.kind).toBe('webp');
    expect(webpReport.verdict).toBe('warning');

    // Multi-page PII PDF check
    const rawPdf = await buildSyntheticPdf({
      pageTexts: [
        'Applicant Email: alice.smith@example.org',
        'Passport ID: A12345678',
      ],
      author: 'HR Scanner',
    });
    const matchesPage1 = buildPiiMatchesFromRuns([
      {
        text: 'Applicant Email: alice.smith@example.org',
        rawRect: { x: 0.1, y: 0.1, width: 0.5, height: 0.03 },
      },
    ]);
    expect(matchesPage1.some((m) => m.category === 'email')).toBe(true);

    // Fail-closed on unflattened multi-page PDF
    const dirtyPdfVerify = await verifyExportArtifact(
      {
        filename: 'unflattened.pdf',
        blob: new Blob([new Uint8Array(rawPdf)], { type: 'application/pdf' }),
        mime: 'application/pdf',
        totalBytes: rawPdf.length,
        lowResolutionWarning: false,
        usedMaxEdge: 1200,
      },
      legacyPdfJsLoader,
      2
    );
    expect(dirtyPdfVerify.passed).toBe(false);
    expect(dirtyPdfVerify.selectableChars).toBeGreaterThan(10);
    expect(dirtyPdfVerify.metadataTags).toBeGreaterThanOrEqual(1);

    // Flattened multi-page PNG-embedded PDF passes with exact page count check
    const cleanPng = buildSyntheticPng();
    const flattenedPdf = await EXPORTERS.pdf.package(
      [
        { filename: 'p1.png', bytes: cleanPng, mime: 'image/png', width: 1000, height: 1400 },
        { filename: 'p2.png', bytes: cleanPng, mime: 'image/png', width: 1000, height: 1400 },
      ],
      'clean-pack'
    );
    const cleanVerify = await verifyExportArtifact(flattenedPdf, legacyPdfJsLoader, 2);
    expect(cleanVerify.passed).toBe(true);

    const wrongCountVerify = await verifyExportArtifact(flattenedPdf, legacyPdfJsLoader, 3);
    expect(wrongCountVerify.passed).toBe(false);
    expect(wrongCountVerify.failureReason).toMatch(/expected 3/i);
  });
});
