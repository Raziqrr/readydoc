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

    const xmpPayload = new TextEncoder().encode(
      'http://ns.adobe.com/xap/1.0/\0<x:xmpmeta exif:GPSLatitude="3,8.1N"/>'
    );
    const xmpLen = xmpPayload.length + 2;
    const xmpGpsJpeg = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xe1, (xmpLen >> 8) & 0xff, xmpLen & 0xff,
      ...xmpPayload,
      0xff, 0xd9,
    ]);
    const xmpSummary = inspectJpegExifBytes(xmpGpsJpeg);
    expect(xmpSummary.hasXmp).toBe(true);
    expect(xmpSummary.hasGpsTag).toBe(true);
    const xmpReport = buildImageReport(
      new File([xmpGpsJpeg], 'xmp-gps.jpg', { type: 'image/jpeg' }),
      'jpeg',
      xmpGpsJpeg
    );
    expect(xmpReport.verdict).toBe('high-risk');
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

  it('ignores synthetic pdfjs keys while catching real Map-backed Info.Custom, AcroForm, COM comments, and metadata errors', async () => {
    const { PDFDocument, PDFName, PDFString } = await import('pdf-lib');
    const { inspectPdfBytes } = await import('../src/lib/leakCheck');
    const legacyPdfJs = () =>
      import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as Promise<typeof import('pdfjs-dist')>;

    // Clean PDF with updateMetadata: false still causes pdfjs to synthesize PDFFormatVersion / IsLinearized
    const cleanPdf = await PDFDocument.create({ updateMetadata: false });
    cleanPdf.addPage([300, 300]);
    const cleanBytes = new Uint8Array(await cleanPdf.save({ updateFieldAppearances: false }));
    const cleanAnalysis = await inspectPdfBytes(cleanBytes, legacyPdfJs);
    expect(cleanAnalysis.metadataKeys).toEqual([]);
    expect(buildPdfReport(new File([cleanBytes], 'clean.pdf'), cleanAnalysis).verdict).toBe('clean');

    // Custom Info entry (pdfjs returns ES6 Map in info.Custom) + AcroForm must trigger warning
    const customPdf = await PDFDocument.create({ updateMetadata: false });
    customPdf.addPage([300, 300]);
    const infoDict = (
      customPdf as unknown as { getInfoDict(): { set(k: unknown, v: unknown): void } }
    ).getInfoDict();
    infoDict.set(PDFName.of('Company'), PDFString.of('Acme Secret Corp'));
    customPdf.getForm().createTextField('ssn_box');
    const customBytes = new Uint8Array(await customPdf.save({ updateFieldAppearances: false }));
    const customAnalysis = await inspectPdfBytes(customBytes, legacyPdfJs);
    expect(customAnalysis.metadataKeys).toContain('Custom:Company');
    expect(customAnalysis.metadataKeys).toContain('AcroForm');
    expect(buildPdfReport(new File([customBytes], 'custom.pdf'), customAnalysis).verdict).toBe('warning');

    // metadataReadError forces warning verdict even with 0 chars
    const errAnalysis = analyzePdfInspectionData(
      [{ pageNumber: 1, text: '', annotationCount: 0 }],
      null,
      false,
      true
    );
    const errReport = buildPdfReport(new File([cleanBytes], 'err.pdf'), errAnalysis);
    expect(errReport.verdict).toBe('warning');

    // 0xFE COM comment-only JPEG triggers warning with clear wording (never "0 segment(s)")
    const comText = new TextEncoder().encode('Internal camera note');
    const comLen = comText.length + 2;
    const comJpeg = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xfe, (comLen >> 8) & 0xff, comLen & 0xff,
      ...comText,
      0xff, 0xd9,
    ]);
    const comSummary = inspectJpegExifBytes(comJpeg);
    expect(comSummary.hasComment).toBe(true);
    expect(comSummary.appSegmentCount).toBe(0);
    const comReport = buildImageReport(new File([comJpeg], 'com.jpg', { type: 'image/jpeg' }), 'jpeg', comJpeg);
    expect(comReport.verdict).toBe('warning');
    expect(comReport.findings[0].detail).toContain('COM');
    expect(comReport.findings[0].detail).not.toContain('0 JPEG');

    // Empty-user-password bypass detection
    const bypassAnalysis = analyzePdfInspectionData(
      [{ pageNumber: 1, text: '', annotationCount: 0 }],
      null,
      false,
      false,
      {
        isEncrypted: true,
        algorithmLabel: 'AES-128',
        hasEmptyUserPassword: true,
        weakEncryption: false,
        encryptMetadataFalse: false,
      }
    );
    const bypassReport = buildPdfReport(new File([cleanBytes], 'owner-only.pdf'), bypassAnalysis);
    expect(bypassReport.verdict).toBe('high-risk');
    expect(bypassReport.canOpenWithoutPassword).toBe(true);
    expect(bypassReport.findings.some((f) => /bypass/i.test(f.title))).toBe(true);

    // Real end-to-end blank-user-password PDF bytes + decoy /Encrypt text check + SessionRamVault
    const { buildBlankPasswordOwnerLockedPdf, buildSyntheticPdf } = await import('./helpers/fixtures');
    const realBypassBytes = await buildBlankPasswordOwnerLockedPdf();
    const realBypassAnalysis = await inspectPdfBytes(realBypassBytes, legacyPdfJs);
    expect(realBypassAnalysis.security?.isEncrypted).toBe(true);
    expect(realBypassAnalysis.security?.hasEmptyUserPassword).toBe(true);
    const realBypassReport = buildPdfReport(
      new File([new Uint8Array(realBypassBytes)], 'real-owner-lock.pdf'),
      realBypassAnalysis
    );
    expect(realBypassReport.verdict).toBe('high-risk');
    expect(realBypassReport.canOpenWithoutPassword).toBe(true);
    expect(realBypassReport.securityStatus).toBe('weak-or-bypassable');

    // Decoy literal "/Encrypt 99 0 R" in page text MUST NOT trigger fake encryption warning!
    const decoyPdf = await buildSyntheticPdf({ pageTexts: ['Spec ref /Encrypt 99 0 R inside text'] });
    const decoyAnalysis = await inspectPdfBytes(decoyPdf, legacyPdfJs);
    expect(decoyAnalysis.security).toBeUndefined();

    // Strong AES-256 clean PDF gets securityStatus='strong-password' & non-empty verifiedProtections
    const { encryptPdfBytesAes256 } = await import('../src/lib/pdfEncrypt');
    const strongBytes = await encryptPdfBytesAes256(cleanBytes, 'StrongPass!9');
    const strongAnalysis = await inspectPdfBytes(strongBytes, legacyPdfJs, { password: 'StrongPass!9' });
    const strongReport = buildPdfReport(
      new File([new Uint8Array(strongBytes)], 'strong.pdf'),
      strongAnalysis
    );
    expect(strongReport.verdict).toBe('clean');
    expect(strongReport.securityStatus).toBe('strong-password');
    expect(strongReport.verifiedProtections?.length).toBeGreaterThanOrEqual(4);

    // SessionRamVault seals/unseals passphrases & blobs using AES-GCM cleanly
    const { SessionRamVault } = await import('../src/lib/ramVault');
    const vault = new SessionRamVault();
    const dummyFile = new File([cleanBytes], 'v.pdf');
    await vault.setPassword(dummyFile, 'VaultSecret#1');
    expect(vault.hasPassword(dummyFile)).toBe(true);
    expect(await vault.getPassword(dummyFile)).toBe('VaultSecret#1');
    const sealed = await vault.sealBlob(new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'application/pdf' }));
    const unsealed = await vault.unsealBlob(sealed, 'application/pdf');
    expect(new Uint8Array(await unsealed.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4]));
    vault.clearAll();
    expect(vault.hasPassword(dummyFile)).toBe(false);
  });

  it('catches multi-filter /CF spoof, incremental trailer stripping, raw plaintext streams/XMP, and cracks trivial passwords via single-task onPassword', async () => {
    const {
      detectPlaintextPdfLeaks,
      inspectDocumentFile,
      inspectPdfBytes,
      inspectPdfEncryptionHeader,
      PdfPasswordRequiredError,
    } = await import('../src/lib/leakCheck');
    const { encryptPdfBytesAes256 } = await import('../src/lib/pdfEncrypt');
    const { buildSyntheticPdf } = await import('./helpers/fixtures');
    const { SessionRamVault } = await import('../src/lib/ramVault');
    const legacyPdfJs = () =>
      import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as Promise<typeof import('pdfjs-dist')>;

    // 1. Spoofed multi-filter /CF (/StdCF AESV3 alongside /PlainCF CFM /None) must flag identityFilterBypass
    const spoofedPdf = new TextEncoder().encode(
      `%PDF-1.7
99 0 obj
<< /Filter /Standard /V 5 /R 6 /Length 256 /StmF /PlainCF /StrF /StdCF /CF << /StdCF << /AuthEvent /DocOpen /CFM /AESV3 /Length 32 >> /PlainCF << /AuthEvent /DocOpen /CFM /None >> >> >>
endobj
trailer
<< /Size 100 /Encrypt 99 0 R >>
%%EOF`
    );
    const spoofHeader = inspectPdfEncryptionHeader(spoofedPdf);
    expect(spoofHeader.isEncrypted).toBe(true);
    expect(spoofHeader.identityFilterBypass).toBe(true);
    expect(spoofHeader.weakEncryption).toBe(true);

    // 2. Compliant Adobe AES-128 R4 (/CF StdCF AESV2 /Length 16 bytes vs top /Length 128 bits) must NOT false-warn
    const aes128R4Pdf = new TextEncoder().encode(
      `%PDF-1.6
98 0 obj
<< /Filter /Standard /V 4 /R 4 /Length 128 /EncryptMetadata true /StmF /StdCF /StrF /StdCF /CF << /StdCF << /AuthEvent /DocOpen /CFM /AESV2 /Length 16 >> >> >>
endobj
trailer
<< /Size 99 /Encrypt 98 0 R >>
%%EOF`
    );
    const aes128Header = inspectPdfEncryptionHeader(aes128R4Pdf);
    expect(aes128Header.isEncrypted).toBe(true);
    expect(aes128Header.identityFilterBypass).toBe(false);
    expect(aes128Header.weakEncryption).toBe(false);
    expect(aes128Header.algorithmLabel).toBe('AES-128 R4');

    // 3. Incremental multi-trailer stripping (/Encrypt present in trailer #1, removed in final trailer #2)
    const strippedPdf = new TextEncoder().encode(
      `%PDF-1.7
1 0 obj
<< /Filter /Standard /V 5 /R 6 /Length 256 >>
endobj
trailer
<< /Size 10 /Encrypt 1 0 R >>
%%EOF
trailer
<< /Size 10 /Prev 60 >>
%%EOF`
    );
    const strippedHeader = inspectPdfEncryptionHeader(strippedPdf);
    expect(strippedHeader.isEncrypted).toBe(false);
    expect(strippedHeader.strippedIncrementalEncryption).toBe(true);
    const strippedReport = buildPdfReport(
      new File([strippedPdf], 'stripped.pdf', { type: 'application/pdf' }),
      analyzePdfInspectionData([{ pageNumber: 1, text: '', annotationCount: 0 }], null, false, false, {
        isEncrypted: false,
        hasEmptyUserPassword: false,
        weakEncryption: false,
        encryptMetadataFalse: false,
        strippedIncrementalEncryption: true,
      })
    );
    expect(strippedReport.verdict).toBe('high-risk');
    expect(strippedReport.canOpenWithoutPassword).toBe(true);
    expect(strippedReport.findings.some((f) => f.allowOpenWithoutPassword)).toBe(true);

    // 4. detectPlaintextPdfLeaks: random binary & /Subtype /Image skipped; plaintext BT/ET and XMP caught
    const randomBin = new Uint8Array(512);
    for (let i = 0; i < randomBin.length; i += 1) {
      randomBin[i] = (i * 197 + 131) & 0xff;
    }
    const imageAndBinary = new Uint8Array([
      ...new TextEncoder().encode('<< /Subtype /Image /Length 128 >>\nstream\nBT (Fake) Tj ET\nendstream\n<< /Length 512 >>\nstream\n'),
      ...randomBin,
      ...new TextEncoder().encode('\nendstream\n'),
    ]);
    expect(detectPlaintextPdfLeaks(imageAndBinary)).toEqual({
      hasPlaintextXmp: false,
      hasPlaintextTextStream: false,
    });

    const leakingBytes = new TextEncoder().encode(
      '<< /Length 36 >>\nstream\nBT /F1 12 Tf (SecretText) Tj ET\nendstream\n<x:xmpmeta>leaked</x:xmpmeta>'
    );
    expect(detectPlaintextPdfLeaks(leakingBytes)).toEqual({
      hasPlaintextXmp: true,
      hasPlaintextTextStream: true,
    });

    // 5. Trivial "1234" password cracked once via onPassword + sealed in RAM without leaking password string on report
    const trivialSource = await buildSyntheticPdf({ pageTexts: ['Confidential ID 9988-7766'] });
    const trivialLocked = await encryptPdfBytesAes256(trivialSource, '1234');
    const trivialFile = new File([new Uint8Array(trivialLocked)], 'trivial-1234.pdf', {
      type: 'application/pdf',
    });
    const vault = new SessionRamVault();
    const origGetWorker = (await import('../src/lib/leakCheck')).inspectPdfBytes;
    const probedAnalysis = await origGetWorker(trivialLocked, legacyPdfJs, {
      probeTrivialPasswords: true,
      onTrivialPasswordCracked: async (pw) => {
        await vault.setPassword(trivialFile, pw);
      },
    });
    expect(probedAnalysis.security?.trivialPasswordCracked).toBe(true);
    expect(probedAnalysis.security?.encryptionR).toBe(6);
    expect(await vault.getPassword(trivialFile)).toBe('1234');
    expect(JSON.stringify(probedAnalysis)).not.toContain('"1234"');

    const trivialReport = buildPdfReport(trivialFile, probedAnalysis);
    expect(trivialReport.verdict).toBe('high-risk');
    expect(trivialReport.canOpenWithoutPassword).toBe(true);
    expect(trivialReport.findings.some((f) => f.allowOpenWithoutPassword)).toBe(true);
    expect(JSON.stringify(trivialReport)).not.toContain('"1234"');

    // Strong password exhaustion throws PdfPasswordRequiredError('need-password')
    const strongLocked = await encryptPdfBytesAes256(trivialSource, 'Sup3r$ecure!9');
    let strongErr: unknown;
    try {
      await inspectPdfBytes(strongLocked, legacyPdfJs, { probeTrivialPasswords: true });
    } catch (err) {
      strongErr = err;
    }
    expect(strongErr).toBeInstanceOf(PdfPasswordRequiredError);
    expect((strongErr as { reason?: string }).reason).toBe('need-password');

    // 6. Inline /Encrypt<<...>> trailer dictionaries (e.g. PyMuPDF / MuPDF output) must resolve accurately
    const inlineAes256 = new TextEncoder().encode(
      `%PDF-1.7
trailer<</Size 5/Root 1 0 R/Encrypt<</Filter/Standard/R 6/V 5/Length 256/P -3900/EncryptMetadata true/StmF/StdCF/StrF/StdCF/CF<</StdCF<</AuthEvent/DocOpen/CFM/AESV3/Length 32>>>>>>>>
startxref
16
%%EOF`
    );
    const inlineAesHeader = inspectPdfEncryptionHeader(inlineAes256);
    expect(inlineAesHeader.isEncrypted).toBe(true);
    expect(inlineAesHeader.encryptionObjUnresolved).toBe(false);
    expect(inlineAesHeader.weakEncryption).toBe(false);
    expect(inlineAesHeader.algorithmLabel).toBe('AES-256 R6');

    const inlineRc4 = new TextEncoder().encode(
      `%PDF-1.4
trailer<</Size 5/Root 1 0 R/Encrypt<</Filter/Standard/R 2/V 1/Length 40/P -3900/EncryptMetadata true>>>>
startxref
16
%%EOF`
    );
    const inlineRc4Header = inspectPdfEncryptionHeader(inlineRc4);
    expect(inlineRc4Header.isEncrypted).toBe(true);
    expect(inlineRc4Header.weakEncryption).toBe(true);
    expect(inlineRc4Header.algorithmLabel).toBe('RC4-40 (weak)');
    void inspectDocumentFile;
  });
});
