import { sniffMagicBytes } from './ingest';
import {
  detectPlaintextPdfLeaks,
  inspectJpegExifBytes,
  inspectPdfBytes,
  inspectPngMetadataChunks,
  PdfPasswordRequiredError,
  type PdfJsModule,
} from './leakCheck';
import type { ExportArtifact, ExportVerificationCheck, ExportVerificationReport } from './types';
import { EXPORTING_COPY } from '../copy/exporting';

function formatPdfSummary(
  selectableChars: number,
  annotations: number,
  metadataTags: number,
  passwordProtected = false
): string {
  const base = EXPORTING_COPY.summary.pdf(selectableChars, annotations, metadataTags);
  return passwordProtected ? EXPORTING_COPY.summary.locked(base) : base;
}

function formatImageSummary(exifGpsFound: boolean, metadataTags: number): string {
  const gpsLabel = exifGpsFound ? EXPORTING_COPY.summary.gpsFound : EXPORTING_COPY.summary.noGps;
  return EXPORTING_COPY.summary.image(gpsLabel, metadataTags);
}

async function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

function expectedKindFromMime(mime: string, label: string): 'jpeg' | 'png' | null {
  if (mime === 'image/jpeg') return 'jpeg';
  if (mime === 'image/png') return 'png';
  const lower = label.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'jpeg';
  if (lower.endsWith('.png')) return 'png';
  return null;
}

/**
 * Verifies the actual serialized bytes of an ExportArtifact (PDF, JPEG, PNG, or ZIP)
 * before browser download, guaranteeing zero copyable text, annotations, or EXIF/GPS metadata.
 */
export async function verifyExportArtifact(
  artifact: ExportArtifact,
  pdfjsLoader?: () => Promise<PdfJsModule>,
  expectedPageCount?: number,
  expectedPassword?: string
): Promise<ExportVerificationReport> {
  let selectableChars = 0;
  let annotations = 0;
  let metadataTags = 0;
  let exifGpsFound = false;
  let checkedFileCount = 0;
  let passwordVerified: boolean | undefined;
  const failureNotes: string[] = [];

  const inspectImageEntry = (
    bytes: Uint8Array,
    label: string,
    expectedKind: 'jpeg' | 'png' | null
  ) => {
    const kind = sniffMagicBytes(bytes);
    if (!kind) {
      failureNotes.push(EXPORTING_COPY.failed.corruptImage(label));
      return;
    }

    if (expectedKind && kind !== expectedKind) {
      failureNotes.push(
        EXPORTING_COPY.failed.formatMismatch(label, expectedKind.toUpperCase(), kind.toUpperCase())
      );
    }

    if (kind === 'jpeg') {
      const summary = inspectJpegExifBytes(bytes);
      if (summary.hasGpsTag) {
        exifGpsFound = true;
        failureNotes.push(EXPORTING_COPY.failed.gps(label));
      }
      if (summary.hasExif || summary.hasXmp || summary.hasComment || summary.appSegmentCount > 0) {
        metadataTags +=
          summary.appSegmentCount +
          (summary.hasComment ? 1 : 0) +
          (summary.appSegmentCount === 0 && (summary.hasExif || summary.hasXmp) ? 1 : 0);
        failureNotes.push(
          summary.hasComment && !summary.hasExif && !summary.hasXmp && summary.appSegmentCount === 0
            ? EXPORTING_COPY.failed.jpegComment(label)
            : EXPORTING_COPY.failed.cameraMetadata(label)
        );
      }
      return;
    }

    if (kind === 'png') {
      const summary = inspectPngMetadataChunks(bytes);
      if (summary.hasExifChunk || summary.textKeys.length > 0) {
        metadataTags += (summary.hasExifChunk ? 1 : 0) + summary.textKeys.length;
        failureNotes.push(EXPORTING_COPY.failed.metadataChunk(label));
      }
      return;
    }

    failureNotes.push(EXPORTING_COPY.failed.imageFormat(label));
  };

  const hasPasswordCheck = typeof expectedPassword === 'string' && expectedPassword.length > 0;

  const inspectPdfBytesForExport = async (
    pdfBytes: Uint8Array,
    label: string,
    expectedPages?: number
  ): Promise<{
    chars: number;
    annots: number;
    meta: number;
    openProbeBlocked: boolean;
    wrongPassBlocked: boolean;
    passwordOk: boolean;
  }> => {
    let chars = 0;
    let annots = 0;
    let meta = 0;
    let openProbeBlocked = false;
    let wrongPassBlocked = false;
    let passwordOk = false;

    if (hasPasswordCheck) {
      // 1. Ensure opening without any password (or blank bypass) fails closed.
      try {
        await inspectPdfBytes(pdfBytes, pdfjsLoader, { probeTrivialPasswords: false });
        failureNotes.push(EXPORTING_COPY.failed.opensWithoutPassword(label));
      } catch (err) {
        if (err instanceof PdfPasswordRequiredError) {
          openProbeBlocked = true;
        } else {
          failureNotes.push(
            EXPORTING_COPY.failed.passwordProbe(label, err instanceof Error ? err.message : EXPORTING_COPY.reason.unknownError)
          );
        }
      }

      // 2. Ensure a wrong password is rejected cleanly.
      try {
        await inspectPdfBytes(pdfBytes, pdfjsLoader, {
          password: `${expectedPassword}\u0001_wrong`,
          probeTrivialPasswords: false,
        });
        failureNotes.push(EXPORTING_COPY.failed.wrongPasswordAccepted(label));
      } catch (err) {
        if (err instanceof PdfPasswordRequiredError) {
          wrongPassBlocked = true;
        } else {
          failureNotes.push(
            EXPORTING_COPY.failed.wrongPasswordProbe(label, err instanceof Error ? err.message : EXPORTING_COPY.reason.unknownError)
          );
        }
      }
    }

    const analysis = await inspectPdfBytes(pdfBytes, pdfjsLoader, {
      strictMetadata: true,
      probeTrivialPasswords: false,
      ...(hasPasswordCheck ? { password: expectedPassword } : {}),
    });
    chars = analysis.totalSelectableChars;
    annots = analysis.annotationCount;
    meta = analysis.metadataKeys.length + (analysis.hasXmpMetadata ? 1 : 0);

    if (hasPasswordCheck) {
      const rawLeakScan = detectPlaintextPdfLeaks(pdfBytes);
      if (rawLeakScan.hasPlaintextXmp || rawLeakScan.hasPlaintextTextStream) {
        failureNotes.push(
          EXPORTING_COPY.failed.plaintext(label)
        );
      }
      if (
        !analysis.security?.isEncrypted ||
        analysis.security.hasEmptyUserPassword ||
        analysis.security.weakEncryption ||
        analysis.security.identityFilterBypass ||
        analysis.security.strippedIncrementalEncryption ||
        analysis.security.plaintextStreamOrXmpLeak
      ) {
        failureNotes.push(EXPORTING_COPY.failed.weakEncryption(label));
      }
      passwordOk =
        openProbeBlocked &&
        wrongPassBlocked &&
        !rawLeakScan.hasPlaintextXmp &&
        !rawLeakScan.hasPlaintextTextStream &&
        !analysis.security?.hasEmptyUserPassword &&
        !analysis.security?.weakEncryption &&
        !analysis.security?.identityFilterBypass &&
        !analysis.security?.strippedIncrementalEncryption &&
        !analysis.security?.plaintextStreamOrXmpLeak;
    }

    if (expectedPages !== undefined && analysis.pageCount !== expectedPages) {
      failureNotes.push(
        EXPORTING_COPY.failed.pageCount(label, analysis.pageCount, expectedPages)
      );
    }
    if (chars > 0) {
      failureNotes.push(EXPORTING_COPY.failed.text(label, chars));
    }
    if (annots > 0) {
      failureNotes.push(EXPORTING_COPY.failed.annotations(label, annots));
    }
    if (meta > 0) {
      failureNotes.push(EXPORTING_COPY.failed.metadata(label, meta));
    }

    return { chars, annots, meta, openProbeBlocked, wrongPassBlocked, passwordOk };
  };

  if (artifact.mime === 'application/pdf') {
    checkedFileCount = 1;
    try {
      const pdfBytes = await readBlobBytes(artifact.blob);
      const res = await inspectPdfBytesForExport(pdfBytes, EXPORTING_COPY.exportedPdf, expectedPageCount);
      selectableChars = res.chars;
      annotations = res.annots;
      metadataTags = res.meta;
      if (hasPasswordCheck) passwordVerified = res.passwordOk;
    } catch (err) {
      failureNotes.push(
        EXPORTING_COPY.failed.pdfUnverified(err instanceof Error ? err.message : EXPORTING_COPY.reason.corruptPdf)
      );
    }

    const passed = failureNotes.length === 0;
    const checks: ExportVerificationCheck[] = [
      { label: EXPORTING_COPY.passed.text, passed: passed && selectableChars === 0 },
      { label: EXPORTING_COPY.passed.annotations, passed: passed && annotations === 0 },
      { label: EXPORTING_COPY.passed.metadata, passed: passed && metadataTags === 0 },
      ...(hasPasswordCheck
        ? [{ label: EXPORTING_COPY.passed.password, passed: passed && Boolean(passwordVerified) }]
        : []),
    ];

    return {
      passed,
      checkedFileCount,
      selectableChars,
      annotations,
      metadataTags,
      exifGpsFound: false,
      ...(hasPasswordCheck ? { passwordVerified: Boolean(passwordVerified && passed) } : {}),
      summaryText: passed
        ? formatPdfSummary(selectableChars, annotations, metadataTags, Boolean(passwordVerified))
        : failureNotes[0],
      failureReason: passed ? undefined : failureNotes[0],
      checks,
    };
  }

  let sawPdfInZip = false;
  if (artifact.mime === 'application/zip') {
    try {
      const zipBytes = await readBlobBytes(artifact.blob);
      const { unzipSync } = await import('fflate');
      const entries = unzipSync(zipBytes);
      const fileNames = Object.keys(entries).filter(
        (name) => !(name.endsWith('/') && entries[name].length === 0)
      );
      checkedFileCount = fileNames.length;

      if (fileNames.length === 0) {
        failureNotes.push(EXPORTING_COPY.failed.emptyZip);
      } else {
        if (expectedPageCount !== undefined && fileNames.length !== expectedPageCount) {
          failureNotes.push(
            EXPORTING_COPY.failed.zipCount(fileNames.length, expectedPageCount)
          );
        }
        let allZipPdfsPasswordOk = true;
        for (const name of fileNames) {
          const entryBytes = entries[name];
          const detected = sniffMagicBytes(entryBytes);
          if (detected === 'pdf' || name.toLowerCase().endsWith('.pdf')) {
            sawPdfInZip = true;
            if (detected !== 'pdf') {
              failureNotes.push(EXPORTING_COPY.failed.zipFormat(name));
              allZipPdfsPasswordOk = false;
              continue;
            }
            const res = await inspectPdfBytesForExport(entryBytes, name);
            selectableChars += res.chars;
            annotations += res.annots;
            metadataTags += res.meta;
            if (hasPasswordCheck && !res.passwordOk) {
              allZipPdfsPasswordOk = false;
            }
          } else {
            inspectImageEntry(entryBytes, name, expectedKindFromMime('', name));
          }
        }
        if (hasPasswordCheck && sawPdfInZip) {
          passwordVerified = allZipPdfsPasswordOk;
        }
      }
    } catch (err) {
      failureNotes.push(
        EXPORTING_COPY.failed.zipUnverified(err instanceof Error ? err.message : EXPORTING_COPY.reason.corruptZip)
      );
    }
  } else {
    const files =
      artifact.extraFiles && artifact.extraFiles.length > 0
        ? artifact.extraFiles
        : [{ filename: artifact.filename, blob: artifact.blob }];
    checkedFileCount = files.length;
    if (expectedPageCount !== undefined && files.length !== expectedPageCount) {
      failureNotes.push(
        EXPORTING_COPY.failed.imageCount(files.length, expectedPageCount)
      );
    }
    for (const file of files) {
      try {
        const bytes = await readBlobBytes(file.blob);
        inspectImageEntry(bytes, file.filename, expectedKindFromMime(artifact.mime, file.filename));
      } catch (err) {
        failureNotes.push(
          EXPORTING_COPY.failed.fileUnverified(file.filename, err instanceof Error ? err.message : EXPORTING_COPY.reason.unreadableBlob)
        );
      }
    }
  }

  const passed = failureNotes.length === 0;
  const checks: ExportVerificationCheck[] = sawPdfInZip
    ? [
        { label: EXPORTING_COPY.passed.text, passed: passed && selectableChars === 0 },
        { label: EXPORTING_COPY.passed.annotations, passed: passed && annotations === 0 },
        { label: EXPORTING_COPY.passed.metadata, passed: passed && metadataTags === 0 },
        ...(hasPasswordCheck
          ? [{ label: EXPORTING_COPY.passed.password, passed: passed && Boolean(passwordVerified) }]
          : []),
      ]
    : [
        { label: EXPORTING_COPY.passed.gps, passed: passed && !exifGpsFound },
        { label: EXPORTING_COPY.passed.camera, passed: passed && metadataTags === 0 },
      ];

  return {
    passed,
    checkedFileCount,
    selectableChars,
    annotations,
    metadataTags,
    exifGpsFound,
    ...(hasPasswordCheck && sawPdfInZip ? { passwordVerified: Boolean(passwordVerified && passed) } : {}),
    summaryText: passed
      ? sawPdfInZip
        ? formatPdfSummary(selectableChars, annotations, metadataTags, Boolean(passwordVerified))
        : formatImageSummary(exifGpsFound, metadataTags)
      : failureNotes[0],
    failureReason: passed ? undefined : failureNotes[0],
    checks,
  };
}
