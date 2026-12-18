import { sniffMagicBytes } from './ingest';
import {
  inspectJpegExifBytes,
  inspectPdfBytes,
  inspectPngMetadataChunks,
  type PdfJsModule,
} from './leakCheck';
import type { ExportArtifact, ExportVerificationCheck, ExportVerificationReport } from './types';

function formatPdfSummary(selectableChars: number, annotations: number, metadataTags: number): string {
  return `${selectableChars} text · ${annotations} tags · ${metadataTags} metadata`;
}

function formatImageSummary(exifGpsFound: boolean, metadataTags: number): string {
  const gpsLabel = exifGpsFound ? 'GPS found' : '0 GPS';
  return `${gpsLabel} · ${metadataTags} camera headers`;
}

async function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Verifies the actual serialized bytes of an ExportArtifact (PDF, JPEG, PNG, or ZIP)
 * before browser download, guaranteeing zero copyable text, annotations, or EXIF/GPS metadata.
 */
export async function verifyExportArtifact(
  artifact: ExportArtifact,
  pdfjsLoader?: () => Promise<PdfJsModule>
): Promise<ExportVerificationReport> {
  let selectableChars = 0;
  let annotations = 0;
  let metadataTags = 0;
  let exifGpsFound = false;
  let checkedFileCount = 0;
  const failureNotes: string[] = [];

  const inspectImageEntry = (bytes: Uint8Array, label: string) => {
    const kind = sniffMagicBytes(bytes);
    if (kind === 'jpeg') {
      const summary = inspectJpegExifBytes(bytes);
      if (summary.hasGpsTag) {
        exifGpsFound = true;
        failureNotes.push(`GPS location tag found inside ${label}.`);
      }
      if (summary.hasExif || summary.hasXmp) {
        metadataTags += Math.max(1, summary.appSegmentCount);
        failureNotes.push(`Camera metadata header found inside ${label}.`);
      }
      return;
    }

    if (kind === 'png') {
      const summary = inspectPngMetadataChunks(bytes);
      if (summary.hasExifChunk || summary.textKeys.length > 0) {
        metadataTags += (summary.hasExifChunk ? 1 : 0) + summary.textKeys.length;
        failureNotes.push(`Embedded metadata chunk found inside ${label}.`);
      }
      return;
    }

    failureNotes.push(`Unexpected image format in ${label}.`);
  };

  if (artifact.mime === 'application/pdf') {
    checkedFileCount = 1;
    const pdfBytes = await readBlobBytes(artifact.blob);
    const analysis = await inspectPdfBytes(pdfBytes, pdfjsLoader);
    selectableChars = analysis.totalSelectableChars;
    annotations = analysis.annotationCount;
    metadataTags = analysis.metadataKeys.length + (analysis.hasXmpMetadata ? 1 : 0);

    if (selectableChars > 0) {
      failureNotes.push(
        `Exported PDF still contains ${selectableChars} copyable character(s).`
      );
    }
    if (annotations > 0) {
      failureNotes.push(`Exported PDF still contains ${annotations} annotation object(s).`);
    }
    if (metadataTags > 0) {
      failureNotes.push(`Exported PDF contains ${metadataTags} metadata tag(s).`);
    }

    const passed = failureNotes.length === 0;
    const checks: ExportVerificationCheck[] = [
      { label: 'No copyable text', passed: selectableChars === 0 },
      { label: 'No annotations', passed: annotations === 0 },
      { label: 'No hidden metadata', passed: metadataTags === 0 },
    ];

    return {
      passed,
      checkedFileCount,
      selectableChars,
      annotations,
      metadataTags,
      exifGpsFound: false,
      summaryText: formatPdfSummary(selectableChars, annotations, metadataTags),
      failureReason: passed ? undefined : Array.from(new Set(failureNotes)).join(' '),
      checks,
    };
  }

  if (artifact.mime === 'application/zip') {
    const zipBytes = await readBlobBytes(artifact.blob);
    const { unzipSync } = await import('fflate');
    const entries = unzipSync(zipBytes);
    const names = Object.keys(entries);
    checkedFileCount = names.length;

    if (names.length === 0) {
      failureNotes.push('ZIP archive contains zero files.');
    } else {
      for (const name of names) {
        inspectImageEntry(entries[name], name);
      }
    }
  } else {
    const files =
      artifact.extraFiles && artifact.extraFiles.length > 0
        ? artifact.extraFiles
        : [{ filename: artifact.filename, blob: artifact.blob }];
    checkedFileCount = files.length;
    for (const file of files) {
      const bytes = await readBlobBytes(file.blob);
      inspectImageEntry(bytes, file.filename);
    }
  }

  const passed = failureNotes.length === 0;
  const checks: ExportVerificationCheck[] = [
    { label: 'No location (GPS) tags', passed: !exifGpsFound },
    { label: 'No camera headers', passed: metadataTags === 0 },
  ];

  return {
    passed,
    checkedFileCount,
    selectableChars: 0,
    annotations: 0,
    metadataTags,
    exifGpsFound,
    summaryText: formatImageSummary(exifGpsFound, metadataTags),
    failureReason: passed ? undefined : Array.from(new Set(failureNotes)).join(' '),
    checks,
  };
}
