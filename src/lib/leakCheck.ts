import { sniffMagicBytes, type DetectedKind } from './ingest';

export type LeakVerdict = 'clean' | 'warning' | 'high-risk';

export interface LeakFinding {
  severity: 'high' | 'warn' | 'ok';
  title: string;
  detail: string;
}

export interface JpegMetadataSummary {
  hasExif: boolean;
  hasGpsTag: boolean;
  hasXmp: boolean;
  appSegmentCount: number;
}

export interface PngMetadataSummary {
  textKeys: string[];
  hasExifChunk: boolean;
}

export interface PdfPageInspection {
  pageNumber: number;
  text: string;
  annotationCount: number;
}

export interface PdfLeakAnalysis {
  pageCount: number;
  selectablePageCount: number;
  totalSelectableChars: number;
  annotationCount: number;
  metadataKeys: string[];
  hasXmpMetadata: boolean;
  previewSnippets: Array<{ pageNumber: number; excerpt: string }>;
}

export interface LeakCheckReport {
  file: File;
  fileSizeBytes: number;
  kind: DetectedKind;
  verdict: LeakVerdict;
  headline: string;
  summary: string;
  findings: LeakFinding[];
  recommendedTab: 'redact' | 'export';
}

const ASCII_DECODER = new TextDecoder('latin1');
const MAX_EXCERPT_CHARS = 120;

function readUint16(bytes: Uint8Array, offset: number, littleEndian: boolean): number {
  if (offset < 0 || offset + 1 >= bytes.length) return 0;
  return littleEndian
    ? bytes[offset] | (bytes[offset + 1] << 8)
    : (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint32(bytes: Uint8Array, offset: number, littleEndian: boolean): number {
  if (offset < 0 || offset + 3 >= bytes.length) return 0;
  return littleEndian
    ? (bytes[offset] |
        (bytes[offset + 1] << 8) |
        (bytes[offset + 2] << 16) |
        (bytes[offset + 3] << 24)) >>>
        0
    : ((bytes[offset] << 24) |
        (bytes[offset + 1] << 16) |
        (bytes[offset + 2] << 8) |
        bytes[offset + 3]) >>>
        0;
}

function hasGpsPointerInExifTiff(tiff: Uint8Array): boolean {
  if (tiff.length < 10) return false;
  const isLittle = tiff[0] === 0x49 && tiff[1] === 0x49;
  const isBig = tiff[0] === 0x4d && tiff[1] === 0x4d;
  if (!isLittle && !isBig) return false;
  if (readUint16(tiff, 2, isLittle) !== 42) return false;

  const ifd0Offset = readUint32(tiff, 4, isLittle);
  if (ifd0Offset < 8 || ifd0Offset + 2 > tiff.length) return false;

  const entryCount = readUint16(tiff, ifd0Offset, isLittle);
  for (let i = 0; i < entryCount; i += 1) {
    const entryOffset = ifd0Offset + 2 + i * 12;
    if (entryOffset + 12 > tiff.length) break;
    const tag = readUint16(tiff, entryOffset, isLittle);
    if (tag === 0x8825) return true;
  }
  return false;
}

export function inspectJpegExifBytes(bytes: Uint8Array): JpegMetadataSummary {
  const result: JpegMetadataSummary = {
    hasExif: false,
    hasGpsTag: false,
    hasXmp: false,
    appSegmentCount: 0,
  };
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return result;
  }

  let offset = 2;
  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) break;
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= bytes.length) break;
    const marker = bytes[offset];
    offset += 1;

    // SOS (0xDA) starts compressed scan stream; EOI (0xD9) ends image.
    if (marker === 0xda || marker === 0xd9) break;
    // Standalone markers without length field (RST0-RST7, TEM, SOI).
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      continue;
    }
    if (offset + 1 >= bytes.length) break;
    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
    if (segmentLength < 2 || offset + segmentLength > bytes.length) break;

    const payloadStart = offset + 2;
    const payload = bytes.subarray(payloadStart, offset + segmentLength);

    if (marker >= 0xe1 && marker <= 0xef) {
      result.appSegmentCount += 1;
    }
    if (marker === 0xe1 && payload.length >= 6) {
      const prefix6 = ASCII_DECODER.decode(payload.subarray(0, 6));
      if (prefix6 === 'Exif\0\0') {
        result.hasExif = true;
        if (hasGpsPointerInExifTiff(payload.subarray(6))) {
          result.hasGpsTag = true;
        }
      } else {
        const prefix29 = ASCII_DECODER.decode(payload.subarray(0, Math.min(29, payload.length)));
        if (prefix29.startsWith('http://ns.adobe.com/xap/1.0/')) {
          result.hasXmp = true;
        }
      }
    }
    if (marker === 0xed) {
      result.hasExif = true;
    }

    offset += segmentLength;
  }

  return result;
}

export function inspectPngMetadataChunks(bytes: Uint8Array): PngMetadataSummary {
  const result: PngMetadataSummary = { textKeys: [], hasExifChunk: false };
  if (
    bytes.length < 8 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47
  ) {
    return result;
  }

  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = readUint32(bytes, offset, false);
    const type = ASCII_DECODER.decode(bytes.subarray(offset + 4, offset + 8));
    const dataStart = offset + 8;
    const nextOffset = dataStart + length + 4;
    if (nextOffset > bytes.length || nextOffset <= offset) break;

    if (type === 'eXIf') {
      result.hasExifChunk = true;
    } else if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
      const data = bytes.subarray(dataStart, dataStart + Math.min(length, 48));
      const nullIdx = data.indexOf(0);
      const rawKey = ASCII_DECODER.decode(nullIdx > 0 ? data.subarray(0, nullIdx) : data).trim();
      if (rawKey && !result.textKeys.includes(rawKey)) {
        result.textKeys.push(rawKey);
      }
    } else if (type === 'IEND') {
      break;
    }

    offset = nextOffset;
  }

  return result;
}

export function analyzePdfInspectionData(
  pages: PdfPageInspection[],
  info: Record<string, unknown> | null,
  hasXmpMetadata: boolean
): PdfLeakAnalysis {
  let selectablePageCount = 0;
  let totalSelectableChars = 0;
  let annotationCount = 0;
  const previewSnippets: Array<{ pageNumber: number; excerpt: string }> = [];

  for (const page of pages) {
    const collapsed = page.text.replace(/\s+/g, ' ').trim();
    if (collapsed.length > 0) {
      selectablePageCount += 1;
      totalSelectableChars += collapsed.length;
      if (previewSnippets.length < 3) {
        previewSnippets.push({
          pageNumber: page.pageNumber,
          excerpt:
            collapsed.length > MAX_EXCERPT_CHARS
              ? `${collapsed.slice(0, MAX_EXCERPT_CHARS).trim()}…`
              : collapsed,
        });
      }
    }
    annotationCount += page.annotationCount;
  }

  const candidateKeys = ['Author', 'Creator', 'Producer', 'Title', 'Subject', 'CreationDate', 'ModDate'];
  const metadataKeys = info
    ? candidateKeys.filter((k) => {
        const val = info[k];
        return typeof val === 'string' && val.trim().length > 0;
      })
    : [];

  return {
    pageCount: pages.length,
    selectablePageCount,
    totalSelectableChars,
    annotationCount,
    metadataKeys,
    hasXmpMetadata,
    previewSnippets,
  };
}

export function buildPdfReport(file: File, analysis: PdfLeakAnalysis): LeakCheckReport {
  const findings: LeakFinding[] = [];
  const hasSelectableText = analysis.totalSelectableChars > 0;

  if (hasSelectableText && analysis.annotationCount > 0) {
    findings.push({
      severity: 'high',
      title: `${analysis.annotationCount} annotation overlay(s) over ${analysis.totalSelectableChars.toLocaleString('en-US')} copyable characters`,
      detail:
        'Viewers can move or delete PDF annotations/shapes or press Ctrl+F to extract text hidden underneath.',
    });
  } else if (hasSelectableText) {
    const sample = analysis.previewSnippets[0];
    findings.push({
      severity: 'high',
      title: `Selectable text layer found on ${analysis.selectablePageCount}/${analysis.pageCount} page(s)`,
      detail: sample
        ? `Sample extracted text (p.${sample.pageNumber}): "${sample.excerpt}"`
        : `${analysis.totalSelectableChars.toLocaleString('en-US')} characters remain copy-pasteable.`,
    });
  } else {
    findings.push({
      severity: 'ok',
      title: 'Zero selectable text layer detected',
      detail: 'Pages appear rasterized/flattened, so covered digits cannot be copied or searched with Ctrl+F.',
    });
  }

  if (analysis.annotationCount > 0 && !hasSelectableText) {
    findings.push({
      severity: 'warn',
      title: `${analysis.annotationCount} unflattened PDF annotation(s)`,
      detail: 'Stamps, comments, or markups sit as separate objects. Flatten to lock visual appearance.',
    });
  }

  if (analysis.metadataKeys.length > 0 || analysis.hasXmpMetadata) {
    const labels = [
      ...analysis.metadataKeys,
      ...(analysis.hasXmpMetadata ? ['XMP metadata stream'] : []),
    ];
    findings.push({
      severity: 'warn',
      title: 'Embedded PDF document metadata detected',
      detail: `Found fields: ${labels.join(', ')}.`,
    });
  } else {
    findings.push({
      severity: 'ok',
      title: 'No Author, Creator, or XMP metadata tags detected',
      detail: 'Document info dictionary contains no identifying app or author fields.',
    });
  }

  const verdict: LeakVerdict = hasSelectableText
    ? 'high-risk'
    : analysis.annotationCount > 0 || analysis.metadataKeys.length > 0 || analysis.hasXmpMetadata
      ? 'warning'
      : 'clean';

  const headline =
    verdict === 'high-risk'
      ? 'Warning: Hidden or selectable text is still readable'
      : verdict === 'warning'
        ? 'Caution: PDF metadata or annotations remain embedded'
        : 'Pass: Flattened pixels only, no text or metadata leaks found';

  const summary =
    verdict === 'high-risk'
      ? 'If you blocked out account numbers or IDs in another app, anyone receiving this file can still select or search text underneath. Flatten it in ReadyDoc to convert every page to pixels.'
      : verdict === 'warning'
        ? 'No copyable text was found, though identifying PDF metadata or annotation layers are still present. Re-exporting via ReadyDoc strips all tags cleanly.'
        : 'Every inspected page contains zero extractable text characters, zero overlay annotations, and no identifying PDF info fields.';

  return {
    file,
    fileSizeBytes: file.size,
    kind: 'pdf',
    verdict,
    headline,
    summary,
    findings,
    recommendedTab: hasSelectableText ? 'redact' : 'export',
  };
}

export function buildImageReport(
  file: File,
  kind: Exclude<DetectedKind, 'pdf'>,
  bytes: Uint8Array
): LeakCheckReport {
  const findings: LeakFinding[] = [];
  let verdict: LeakVerdict = 'clean';

  if (kind === 'jpeg') {
    const exif = inspectJpegExifBytes(bytes);
    if (exif.hasGpsTag) {
      verdict = 'high-risk';
      findings.push({
        severity: 'high',
        title: 'Embedded GPS location pointer (EXIF 0x8825) found',
        detail:
          'This JPEG carries camera GPS tags that can expose where the photo was taken.',
      });
    } else if (exif.hasExif || exif.hasXmp) {
      verdict = 'warning';
      findings.push({
        severity: 'warn',
        title: 'Camera EXIF or XMP metadata blocks detected',
        detail: `${exif.appSegmentCount} JPEG application metadata segment(s) remain embedded (device model, timestamps, or editor tags).`,
      });
    } else {
      findings.push({
        severity: 'ok',
        title: 'No EXIF GPS or XMP camera headers detected',
        detail: 'No APP1 EXIF/XMP camera metadata blocks were found in this JPEG.',
      });
    }
  } else if (kind === 'png') {
    const pngMeta = inspectPngMetadataChunks(bytes);
    if (pngMeta.hasExifChunk || pngMeta.textKeys.length > 0) {
      verdict = 'warning';
      findings.push({
        severity: 'warn',
        title: 'Embedded PNG metadata chunks detected',
        detail: [
          pngMeta.hasExifChunk ? 'eXIf chunk' : '',
          pngMeta.textKeys.length > 0 ? `Text keys: ${pngMeta.textKeys.join(', ')}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      });
    } else {
      findings.push({
        severity: 'ok',
        title: 'No PNG text or eXIf metadata chunks detected',
        detail: 'Clean bitmap image stream with no extra text metadata chunks.',
      });
    }
  } else {
    verdict = 'warning';
    findings.push({
      severity: 'warn',
      title: `${kind.toUpperCase()} image may contain camera containers or orientation metadata`,
      detail: 'Convert and redraw cleanly through ReadyDoc to guarantee clean pixels and no GPS headers.',
    });
  }

  const headline =
    verdict === 'high-risk'
      ? 'Warning: Camera GPS coordinates found inside photo'
      : verdict === 'warning'
        ? 'Caution: Camera EXIF or metadata headers present'
        : 'Pass: No EXIF GPS or metadata tags detected';

  const summary =
    verdict === 'clean'
      ? 'This image contains no detected EXIF GPS or metadata headers.'
      : 'Open this photo in ReadyDoc and export once to redraw fresh pixels with zero camera or location metadata.';

  return {
    file,
    fileSizeBytes: file.size,
    kind,
    verdict,
    headline,
    summary,
    findings,
    recommendedTab: 'export',
  };
}

export type PdfJsModule = typeof import('pdfjs-dist');

/**
 * Inspects serialized PDF bytes in memory using pdfjs-dist without mutating or detaching caller buffers.
 */
export async function inspectPdfBytes(
  bytes: Uint8Array,
  pdfjsLoader?: () => Promise<PdfJsModule>
): Promise<PdfLeakAnalysis> {
  const pdfjs = pdfjsLoader ? await pdfjsLoader() : await import('pdfjs-dist');
  if (typeof window !== 'undefined') {
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  }

  // Copy bytes because pdfjs worker transfers underlying buffer ownership.
  const loadingTask = pdfjs.getDocument({ data: bytes.slice() });
  let pdfDoc: Awaited<typeof loadingTask.promise> | null = null;
  try {
    pdfDoc = await loadingTask.promise;
    const pages: PdfPageInspection[] = [];
    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
      const pdfPage = await pdfDoc.getPage(pageNum);
      try {
        const textContent = await pdfPage.getTextContent();
        const text = textContent.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ');
        const annotations = await pdfPage.getAnnotations();
        pages.push({
          pageNumber: pageNum,
          text,
          annotationCount: annotations.length,
        });
      } finally {
        pdfPage.cleanup();
      }
    }

    let info: Record<string, unknown> | null = null;
    let hasXmpMetadata = false;
    try {
      const meta = await pdfDoc.getMetadata();
      info = (meta?.info as Record<string, unknown> | undefined) ?? null;
      hasXmpMetadata = Boolean(meta?.metadata);
    } catch {
      // Some PDFs omit metadata streams.
    }

    return analyzePdfInspectionData(pages, info, hasXmpMetadata);
  } finally {
    await pdfDoc?.cleanup();
    await loadingTask.destroy();
  }
}

export async function inspectDocumentFile(file: File): Promise<LeakCheckReport> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffMagicBytes(bytes);
  if (!kind) {
    throw new Error(`"${file.name}" is not a supported PDF, JPG, PNG, WebP, or HEIC file.`);
  }

  if (kind !== 'pdf') {
    return buildImageReport(file, kind, bytes);
  }

  const analysis = await inspectPdfBytes(bytes);
  return buildPdfReport(file, analysis);
}
