import { createLeakySamplePdfFile } from '../src/lib/sample';
import { describe, expect, it } from 'vitest';
import {
  analyzePdfInspectionData,
  buildImageReport,
  buildPdfReport,
  inspectJpegExifBytes,
  inspectPngMetadataChunks,
} from '../src/lib/leakCheck';

function makeMinimalJpegWithExif(includeGpsTag: boolean): Uint8Array {
  // Build minimal APP1 Exif\0\0 + little-endian TIFF with 1 IFD0 entry.
  const tagLow = includeGpsTag ? 0x25 : 0x0f;
  const tagHigh = includeGpsTag ? 0x88 : 0x01;
  const app1Payload = [
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // "Exif\0\0"
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, // II* offset=8
    0x01, 0x00, // 1 IFD0 entry
    tagLow, tagHigh, 0x04, 0x00, 0x01, 0x00, 0x00, 0x00, 0x1a, 0x00, 0x00, 0x00, // entry
  ];
  const segLen = app1Payload.length + 2;
  return new Uint8Array([
    0xff, 0xd8, // SOI
    0xff, 0xe1, (segLen >> 8) & 0xff, segLen & 0xff,
    ...app1Payload,
    0xff, 0xd9, // EOI
  ]);
}

function makeMinimalPngWithTextChunk(keyword: string): Uint8Array {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const data = [...new TextEncoder().encode(keyword), 0, ...new TextEncoder().encode('ReadyDocTest')];
  const len = data.length;
  return new Uint8Array([
    ...sig,
    (len >> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff,
    0x74, 0x45, 0x58, 0x74, // tEXt
    ...data,
    0x00, 0x00, 0x00, 0x00, // dummy CRC
    0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0x00, 0x00, 0x00, 0x00, // IEND
  ]);
}

describe('Client-side PDF & metadata leak inspection', () => {
  it('flags selectable text and overlay annotations as high-risk redaction leaks', () => {
    const analysis = analyzePdfInspectionData(
      [{ pageNumber: 1, text: 'Account Number 1234-5678-9012', annotationCount: 2 }],
      { Author: 'Jane Doe', Creator: 'Acrobat' },
      true
    );
    const dummy = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], 'statement.pdf', {
      type: 'application/pdf',
    });
    const report = buildPdfReport(dummy, analysis);

    expect(report.verdict).toBe('high-risk');
    expect(report.recommendedTab).toBe('redact');
    expect(analysis.selectablePageCount).toBe(1);
    expect(analysis.metadataKeys).toEqual(['Author', 'Creator']);
    expect(report.findings[0].severity).toBe('high');
  });

  it('passes flattened pixel-only PDFs cleanly', () => {
    const analysis = analyzePdfInspectionData(
      [{ pageNumber: 1, text: '   ', annotationCount: 0 }],
      {},
      false
    );
    const dummy = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], 'flat.pdf', {
      type: 'application/pdf',
    });
    const report = buildPdfReport(dummy, analysis);

    expect(report.verdict).toBe('clean');
    expect(report.findings.every((f) => f.severity === 'ok')).toBe(true);
  });

  it('detects EXIF and GPS IFD pointer 0x8825 inside JPEG headers', () => {
    const withGps = makeMinimalJpegWithExif(true);
    const gpsSummary = inspectJpegExifBytes(withGps);
    expect(gpsSummary.hasExif).toBe(true);
    expect(gpsSummary.hasGpsTag).toBe(true);

    const fileWithGps = new File([new Uint8Array(withGps)], 'photo.jpg', { type: 'image/jpeg' });
    const gpsReport = buildImageReport(fileWithGps, 'jpeg', withGps);
    expect(gpsReport.verdict).toBe('high-risk');

    const cleanJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const cleanSummary = inspectJpegExifBytes(cleanJpeg);
    expect(cleanSummary.hasExif).toBe(false);
    expect(cleanSummary.hasGpsTag).toBe(false);
  });

  it('detects embedded PNG text metadata chunks safely', () => {
    const pngBytes = makeMinimalPngWithTextChunk('Software');
    const summary = inspectPngMetadataChunks(pngBytes);
    expect(summary.textKeys).toEqual(['Software']);
    expect(summary.hasExifChunk).toBe(false);
  });

  it('builds a synthetic leaky sample PDF with valid %PDF- bytes and auto-scannable PII text', async () => {
    const samplePdf = await createLeakySamplePdfFile();
    expect(samplePdf.name).toBe('sample-leaky-redaction.pdf');
    expect(samplePdf.type).toBe('application/pdf');
    const bytes = new Uint8Array(await samplePdf.arrayBuffer());
    const header = new TextDecoder('latin1').decode(bytes.subarray(0, 5));
    expect(header).toBe('%PDF-');
    expect(bytes.length).toBeGreaterThan(500);

    const { scanDocumentPagesForPii } = await import('../src/lib/pii/pdfTextScanner');
    const res = await scanDocumentPagesForPii(
      [
        {
          id: 'sample-pg-1',
          sourceName: samplePdf.name,
          sourceType: 'pdf',
          sourceBlob: samplePdf,
          pdfPageNumber: 1,
          width: 595,
          height: 420,
          thumbnailUrl: '',
          prep: { rotation: 0, crop: null },
          redactions: [],
          applyWatermark: false,
        },
      ],
      () => import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as Promise<typeof import('pdfjs-dist')>
    );
    const cats = new Set(res['sample-pg-1'].matches.map((m) => m.category));
    expect(cats.has('email')).toBe(true);
    expect(cats.has('phone')).toBe(true);
  });
});
