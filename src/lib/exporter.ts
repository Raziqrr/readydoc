import type {
  CanvasFactory,
  CanvasLike,
  DocumentExporter,
  DocumentPage,
  EncodedPage,
  ExportArtifact,
  ExportFormat,
  ExportOptions,
  PerFileExportSummary,
  WatermarkLayer,
} from './types';
import { browserCanvasFactory, canvasToBlob, purgeCanvas, runWithMemoryStepDown } from './canvasLifecycle';
import { renderPageToCanvas } from './compositor';
import { compressCanvasToBudget, type BlobFromCanvasFn } from './compressor';
import { sanitizeFilename } from './geometry';
import {
  decodePageSourceToCanvas,
  openPdfSourceDocument,
  type PdfSourceHandle,
} from './ingest';
import type { PdfJsModule } from './leakCheck';
import { encryptPdfBytesAes256 } from './pdfEncrypt';
import { verifyExportArtifact } from './verifyExport';
import { EXPORTING_COPY } from '../copy/exporting';

export const EXPORTERS: Record<ExportFormat, DocumentExporter> = {
  pdf: {
    format: 'pdf',
    async package(pages: EncodedPage[], baseFilename: string, password?: string): Promise<ExportArtifact> {
      const { PDFDocument } = await import('pdf-lib');
      // Omit Creator/Producer/timestamp metadata so exported PDFs contain zero identifying headers.
      const pdf = await PDFDocument.create({ updateMetadata: false });
      for (const page of pages) {
        const embedded =
          page.mime === 'image/png' ? await pdf.embedPng(page.bytes) : await pdf.embedJpg(page.bytes);
        const pdfPage = pdf.addPage([embedded.width, embedded.height]);
        pdfPage.drawImage(embedded, {
          x: 0,
          y: 0,
          width: embedded.width,
          height: embedded.height,
        });
      }
      const hasPassword = typeof password === 'string' && password.length > 0;
      const rawPdfBytes = await pdf.save({
        updateFieldAppearances: false,
        useObjectStreams: !hasPassword,
      });
      const finalBytes = hasPassword
        ? await encryptPdfBytesAes256(new Uint8Array(rawPdfBytes), password)
        : new Uint8Array(rawPdfBytes);
      const blob = new Blob([finalBytes as unknown as BlobPart], { type: 'application/pdf' });
      const cleanName = sanitizeFilename(baseFilename);
      return {
        filename: `${cleanName}.pdf`,
        blob,
        mime: 'application/pdf',
        totalBytes: blob.size,
        lowResolutionWarning: pages.some((p) => Math.max(p.width, p.height) < 900),
        usedMaxEdge: Math.max(...pages.map((p) => Math.max(p.width, p.height))),
      };
    },
  },
  jpg: {
    format: 'jpg',
    async package(pages: EncodedPage[], baseFilename: string): Promise<ExportArtifact> {
      const cleanBase = sanitizeFilename(baseFilename);
      if (pages.length === 1) {
        const first = pages[0];
        const blob = new Blob([new Uint8Array(first.bytes)], { type: 'image/jpeg' });
        return {
          filename: `${cleanBase}.jpg`,
          blob,
          mime: 'image/jpeg',
          totalBytes: blob.size,
          lowResolutionWarning: Math.max(first.width, first.height) < 900,
          usedMaxEdge: Math.max(first.width, first.height),
        };
      }
      const files = pages.map((p, idx) => ({
        filename: `${cleanBase}-${idx + 1}.jpg`,
        blob: new Blob([new Uint8Array(p.bytes)], { type: 'image/jpeg' }),
      }));
      return {
        filename: files[0].filename,
        blob: files[0].blob,
        mime: 'image/jpeg',
        totalBytes: files.reduce((sum, f) => sum + f.blob.size, 0),
        lowResolutionWarning: pages.some((p) => Math.max(p.width, p.height) < 900),
        usedMaxEdge: Math.max(...pages.map((p) => Math.max(p.width, p.height))),
        extraFiles: files,
      };
    },
  },
  png: {
    format: 'png',
    async package(pages: EncodedPage[], baseFilename: string): Promise<ExportArtifact> {
      const cleanBase = sanitizeFilename(baseFilename);
      if (pages.length === 1) {
        const first = pages[0];
        const ext = first.mime === 'image/jpeg' ? 'jpg' : 'png';
        const mime = first.mime === 'image/jpeg' ? 'image/jpeg' : 'image/png';
        const blob = new Blob([new Uint8Array(first.bytes)], { type: mime });
        return {
          filename: `${cleanBase}.${ext}`,
          blob,
          mime,
          totalBytes: blob.size,
          lowResolutionWarning: Math.max(first.width, first.height) < 900,
          usedMaxEdge: Math.max(first.width, first.height),
        };
      }
      const primaryMime = pages.every((p) => p.mime === 'image/jpeg') ? 'image/jpeg' : 'image/png';
      const files = pages.map((p, idx) => {
        const ext = p.mime === 'image/jpeg' ? 'jpg' : 'png';
        const mime = p.mime === 'image/jpeg' ? 'image/jpeg' : 'image/png';
        return {
          filename: `${cleanBase}-${idx + 1}.${ext}`,
          blob: new Blob([new Uint8Array(p.bytes)], { type: mime }),
        };
      });
      return {
        filename: files[0].filename,
        blob: files[0].blob,
        mime: primaryMime,
        totalBytes: files.reduce((sum, f) => sum + f.blob.size, 0),
        lowResolutionWarning: pages.some((p) => Math.max(p.width, p.height) < 900),
        usedMaxEdge: Math.max(...pages.map((p) => Math.max(p.width, p.height))),
        extraFiles: files,
      };
    },
  },
  zip: {
    format: 'zip',
    async package(pages: EncodedPage[], baseFilename: string): Promise<ExportArtifact> {
      const files: Record<string, Uint8Array> = {};
      pages.forEach((p, idx) => {
        const ext = p.mime === 'image/png' ? 'png' : 'jpg';
        const itemName = `${String(idx + 1).padStart(2, '0')}-${sanitizeFilename(p.filename)}.${ext}`;
        files[itemName] = p.bytes;
      });
      const { zipSync } = await import('fflate');
      const zipped = zipSync(files, { level: 6 });
      const blob = new Blob([new Uint8Array(zipped)], { type: 'application/zip' });
      return {
        filename: `${sanitizeFilename(baseFilename)}.zip`,
        blob,
        mime: 'application/zip',
        totalBytes: blob.size,
        lowResolutionWarning: pages.some((p) => Math.max(p.width, p.height) < 900),
        usedMaxEdge: Math.max(...pages.map((p) => Math.max(p.width, p.height))),
      };
    },
  },
};

function createScaleHelper(factory: CanvasFactory) {
  return (src: CanvasLike, scale: number): CanvasLike => {
    const w = Math.max(1, Math.round(src.width * scale));
    const h = Math.max(1, Math.round(src.height * scale));
    const next = factory.create(w, h);
    const ctx = next.getContext('2d');
    if (!ctx) {
      purgeCanvas(next);
      throw new Error(EXPORTING_COPY.build.scaledCanvasFailed);
    }
    ctx.drawImage(src, 0, 0, w, h);
    return next;
  };
}

interface EncodedBatchState {
  encodedPages: EncodedPage[];
  steppedDownAny: boolean;
  lowestEdgeUsed: number;
}

async function encodeDocumentPages(
  pages: DocumentPage[],
  layers: WatermarkLayer[],
  options: ExportOptions,
  getPageBudget: (index: number, usedBytes: number, total: number) => number | null,
  onProgress?: (current: number, total: number, notice?: string) => void,
  factory: CanvasFactory = browserCanvasFactory,
  encodeBlob: BlobFromCanvasFn = canvasToBlob
): Promise<EncodedBatchState> {
  const preferredEdge = options.maxExportEdge ?? 3200;
  const effectiveMime = options.format === 'png' ? 'image/png' : options.imageMime;
  // Flatten transparent sources onto white paper only for alpha-less JPEG output.
  const fillBackground = effectiveMime === 'image/jpeg' ? '#ffffff' : undefined;

  const pdfHandleCache = new Map<Blob, PdfSourceHandle>();
  const encodedPages: EncodedPage[] = [];
  let usedBytes = 0;
  let steppedDownAny = false;
  let lowestEdgeUsed = preferredEdge;

  try {
    for (let i = 0; i < pages.length; i += 1) {
      const page = pages[i];
      onProgress?.(i + 1, pages.length);

      let cachedPdf: PdfSourceHandle | undefined;
      const sourcePassword = options.pdfPasswords?.get(page.sourceBlob);
      if (page.sourceType === 'pdf') {
        cachedPdf = pdfHandleCache.get(page.sourceBlob);
        if (!cachedPdf) {
          cachedPdf = await openPdfSourceDocument(page.sourceBlob, sourcePassword);
          pdfHandleCache.set(page.sourceBlob, cachedPdf);
        }
      }

      const pageBudget = getPageBudget(i, usedBytes, pages.length);

      const stepResult = await runWithMemoryStepDown(preferredEdge, async (edgeCap) => {
        let sourceCanvas: CanvasLike | null = await decodePageSourceToCanvas(
          page,
          edgeCap,
          factory,
          cachedPdf,
          sourcePassword
        );
        let composited: CanvasLike | null = null;
        try {
          composited = renderPageToCanvas(
            sourceCanvas,
            page,
            layers,
            edgeCap,
            factory,
            i,
            pages.length,
            { fillBackground }
          );
          // Release source canvas immediately before compression allocates scaled buffers.
          purgeCanvas(sourceCanvas);
          sourceCanvas = null;

          return await compressCanvasToBudget(
            composited,
            effectiveMime,
            pageBudget,
            createScaleHelper(factory),
            encodeBlob
          );
        } finally {
          purgeCanvas(composited);
          purgeCanvas(sourceCanvas);
        }
      });

      if (stepResult.steppedDown) {
        steppedDownAny = true;
        lowestEdgeUsed = Math.min(lowestEdgeUsed, stepResult.usedMaxEdge);
        onProgress?.(
          i + 1,
          pages.length,
          EXPORTING_COPY.build.steppedDown(i + 1, stepResult.usedMaxEdge)
        );
      }

      usedBytes += stepResult.result.bytes.byteLength;
      encodedPages.push({
        filename: page.sourceName,
        bytes: stepResult.result.bytes,
        mime: stepResult.result.mime,
        width: stepResult.result.width,
        height: stepResult.result.height,
      });
    }
  } finally {
    await Promise.allSettled([...pdfHandleCache.values()].map((h) => h.destroy()));
  }

  return { encodedPages, steppedDownAny, lowestEdgeUsed };
}

/**
 * Streams pages sequentially, applies OOM step-down retry, enforces proportional
 * target byte budgets across pages, and packages + verifies the ExportArtifact.
 */
export async function exportDocumentPack(
  pages: DocumentPage[],
  layers: WatermarkLayer[],
  options: ExportOptions,
  onProgress?: (current: number, total: number, notice?: string) => void,
  factory: CanvasFactory = browserCanvasFactory,
  pdfjsLoader?: () => Promise<PdfJsModule>,
  encodeBlob: BlobFromCanvasFn = canvasToBlob
): Promise<ExportArtifact> {
  if (pages.length === 0) {
    throw new Error(EXPORTING_COPY.build.noPages);
  }

  const containerReserve = options.format === 'pdf' || options.format === 'zip' ? 0.92 : 0.98;
  const { encodedPages, steppedDownAny, lowestEdgeUsed } = await encodeDocumentPages(
    pages,
    layers,
    options,
    (index, usedBytes, total) => {
      if (options.targetBytes === null) return null;
      const safeCap = Math.floor(options.targetBytes * containerReserve);
      const remaining = Math.max(1_000, safeCap - usedBytes);
      return Math.max(1_000, Math.floor(remaining / Math.max(1, total - index)));
    },
    onProgress,
    factory,
    encodeBlob
  );

  const exporter = EXPORTERS[options.format];
  const pdfPassword = options.format === 'pdf' ? options.password : undefined;
  const packaged = await exporter.package(encodedPages, options.baseFilename, pdfPassword);
  const artifact: ExportArtifact = {
    ...packaged,
    targetBytes: options.targetBytes,
    overBudget: options.targetBytes !== null && packaged.totalBytes > options.targetBytes,
    lowResolutionWarning: packaged.lowResolutionWarning || steppedDownAny,
    usedMaxEdge: steppedDownAny ? lowestEdgeUsed : packaged.usedMaxEdge,
  };

  onProgress?.(pages.length, pages.length, EXPORTING_COPY.build.checking);
  const verification = await verifyExportArtifact(artifact, pdfjsLoader, pages.length, pdfPassword);

  return {
    ...artifact,
    verification,
  };
}

/**
 * Splits a multi-page batch into multiple verified ExportArtifacts (`*-part-1`, `*-part-2`, ...)
 * so every downloaded part stays strictly under `options.targetBytes`.
 */
export async function exportSplitDocumentPacks(
  pages: DocumentPage[],
  layers: WatermarkLayer[],
  options: ExportOptions,
  onProgress?: (current: number, total: number, notice?: string) => void,
  factory: CanvasFactory = browserCanvasFactory,
  pdfjsLoader?: () => Promise<PdfJsModule>,
  encodeBlob: BlobFromCanvasFn = canvasToBlob
): Promise<ExportArtifact[]> {
  if (pages.length === 0) {
    throw new Error(EXPORTING_COPY.build.noPages);
  }
  if (options.targetBytes === null || options.targetBytes <= 0) {
    return [
      await exportDocumentPack(pages, layers, options, onProgress, factory, pdfjsLoader, encodeBlob),
    ];
  }

  const maxBytes = options.targetBytes;
  const containerReserve = options.format === 'pdf' || options.format === 'zip' ? 0.88 : 0.96;
  // Aim each page below half the part cap so multi-page parts pack cleanly when possible.
  const splitPageBudget = Math.max(1_000, Math.floor(maxBytes * containerReserve * 0.45));

  const { encodedPages, steppedDownAny, lowestEdgeUsed } = await encodeDocumentPages(
    pages,
    layers,
    options,
    () => splitPageBudget,
    onProgress,
    factory,
    encodeBlob
  );

  const exporter = EXPORTERS[options.format];
  const pdfPassword = options.format === 'pdf' ? options.password : undefined;
  const cleanBase = sanitizeFilename(options.baseFilename);
  const batches: ExportArtifact[] = [];

  const finalizeGroup = async (group: EncodedPage[], packaged: ExportArtifact): Promise<ExportArtifact> => {
    const part: ExportArtifact = {
      ...packaged,
      targetBytes: maxBytes,
      overBudget: packaged.totalBytes > maxBytes,
      lowResolutionWarning: packaged.lowResolutionWarning || steppedDownAny,
      usedMaxEdge: steppedDownAny ? lowestEdgeUsed : packaged.usedMaxEdge,
    };
    const verification = await verifyExportArtifact(part, pdfjsLoader, group.length, pdfPassword);
    return { ...part, verification };
  };

  let currentGroup: EncodedPage[] = [];
  let lastGoodPackaged: ExportArtifact | null = null;

  for (let i = 0; i < encodedPages.length; i += 1) {
    const candidateGroup = [...currentGroup, encodedPages[i]];
    const partName = `${cleanBase}-part-${batches.length + 1}`;
    const candidatePackaged = await exporter.package(candidateGroup, partName, pdfPassword);

    if (candidatePackaged.totalBytes <= maxBytes) {
      currentGroup = candidateGroup;
      lastGoodPackaged = candidatePackaged;
      continue;
    }

    if (currentGroup.length === 0 || !lastGoodPackaged) {
      const actualKb = Math.ceil(candidatePackaged.totalBytes / 1000);
      const capKb = Math.floor(maxBytes / 1000);
      throw new Error(
        EXPORTING_COPY.build.pageOverLimit(i + 1, actualKb, capKb)
      );
    }

    batches.push(await finalizeGroup(currentGroup, lastGoodPackaged));
    currentGroup = [encodedPages[i]];
    const singleNext = await exporter.package(
      currentGroup,
      `${cleanBase}-part-${batches.length + 1}`,
      pdfPassword
    );
    if (singleNext.totalBytes > maxBytes) {
      const actualKb = Math.ceil(singleNext.totalBytes / 1000);
      const capKb = Math.floor(maxBytes / 1000);
      throw new Error(
        EXPORTING_COPY.build.pageOverLimit(i + 1, actualKb, capKb)
      );
    }
    lastGoodPackaged = singleNext;
  }

  if (currentGroup.length > 0 && lastGoodPackaged) {
    batches.push(await finalizeGroup(currentGroup, lastGoodPackaged));
  }

  return batches;
}

export interface DocumentBundleResult {
  files: Array<{ filename: string; blob: Blob }>;
  summaries: PerFileExportSummary[];
  totalBytes: number;
  lowResolutionWarning: boolean;
  usedMaxEdge: number;
  anyOverBudget: boolean;
  anyVerificationFailed: boolean;
}

function stripPdfPageSuffix(name: string): string {
  return name.replace(/\s*\(p\.\d+\)\s*$/i, '').replace(/\.[^.]+$/, '').trim() || 'document';
}

/**
 * Exports one output per source document (grouped by stable `sourceFileId` or `sourceBlob`),
 * returning individual blobs + per-file verification summaries so users can download any file
 * directly or lazily bundle all outputs into a ZIP on click.
 */
export async function exportDocumentBundles(
  pages: DocumentPage[],
  layers: WatermarkLayer[],
  options: ExportOptions,
  onProgress?: (current: number, total: number, notice?: string) => void,
  factory: CanvasFactory = browserCanvasFactory,
  pdfjsLoader?: () => Promise<PdfJsModule>,
  encodeBlob: BlobFromCanvasFn = canvasToBlob
): Promise<DocumentBundleResult> {
  if (pages.length === 0) {
    throw new Error(EXPORTING_COPY.build.noPages);
  }

  const groupMap = new Map<string | Blob, DocumentPage[]>();
  for (const page of pages) {
    const key: string | Blob = page.sourceFileId || page.sourceBlob;
    const list = groupMap.get(key) ?? [];
    list.push(page);
    groupMap.set(key, list);
  }

  const groups = Array.from(groupMap.values());
  const formatForGroup: ExportFormat = options.format === 'zip' ? 'pdf' : options.format;
  const pdfPassword = formatForGroup === 'pdf' ? options.password : undefined;
  const files: Array<{ filename: string; blob: Blob }> = [];
  const summaries: PerFileExportSummary[] = [];
  let totalBytes = 0;
  let lowResolutionWarning = false;
  let usedMaxEdge = options.maxExportEdge ?? 3200;
  let anyOverBudget = false;
  let anyVerificationFailed = false;

  for (let g = 0; g < groups.length; g += 1) {
    const groupPages = groups[g];
    const prefix = String(g + 1).padStart(2, '0');
    const cleanDocName = sanitizeFilename(stripPdfPageSuffix(groupPages[0].sourceName));
    const docBaseName = `${prefix}-${cleanDocName}`;
    onProgress?.(g + 1, groups.length, EXPORTING_COPY.build.preparingFile(g + 1, groups.length, docBaseName));

    const artifact = await exportDocumentPack(
      groupPages,
      layers,
      {
        ...options,
        format: formatForGroup,
        baseFilename: docBaseName,
        ...(pdfPassword !== undefined ? { password: pdfPassword } : {}),
      },
      undefined,
      factory,
      pdfjsLoader,
      encodeBlob
    );

    const groupOutputs =
      artifact.extraFiles && artifact.extraFiles.length > 0
        ? artifact.extraFiles
        : [{ filename: artifact.filename, blob: artifact.blob }];

    const groupOverBudget = Boolean(
      options.targetBytes !== null && (artifact.overBudget || artifact.totalBytes > options.targetBytes)
    );
    const groupVerificationPassed = artifact.verification?.passed ?? true;

    if (groupOverBudget) anyOverBudget = true;
    if (!groupVerificationPassed) anyVerificationFailed = true;
    if (artifact.lowResolutionWarning) lowResolutionWarning = true;
    usedMaxEdge = Math.min(usedMaxEdge, artifact.usedMaxEdge);
    totalBytes += artifact.totalBytes;

    for (const out of groupOutputs) {
      files.push(out);
      summaries.push({
        filename: out.filename,
        bytes: out.blob.size,
        overBudget: groupOverBudget,
        verificationPassed: groupVerificationPassed,
        failureReason: groupVerificationPassed ? undefined : artifact.verification?.failureReason,
      });
    }
  }

  return {
    files,
    summaries,
    totalBytes,
    lowResolutionWarning,
    usedMaxEdge,
    anyOverBudget,
    anyVerificationFailed,
  };
}

export function inferMimeFromFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.zip')) return 'application/zip';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return 'application/pdf';
}

export function formatBlockedBundleReason(
  summaries: readonly PerFileExportSummary[],
  targetBytes: number | null
): string {
  const reasons: string[] = [];
  for (const s of summaries) {
    if (!s.verificationPassed) {
      reasons.push(
        EXPORTING_COPY.failed.bundleSafetyFlag(
          s.filename,
          s.failureReason ?? EXPORTING_COPY.failed.bundleSafetyDefault
        )
      );
    }
    if (s.overBudget && targetBytes !== null) {
      reasons.push(
        EXPORTING_COPY.failed.bundleOverLimit(
          s.filename,
          Math.ceil(s.bytes / 1000),
          Math.floor(targetBytes / 1000)
        )
      );
    }
  }
  return reasons.join(' ');
}
