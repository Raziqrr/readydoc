import type {
  CanvasFactory,
  CanvasLike,
  DocumentExporter,
  DocumentPage,
  EncodedPage,
  ExportArtifact,
  ExportFormat,
  ExportOptions,
  WatermarkLayer,
} from './types';
import { browserCanvasFactory, purgeCanvas, runWithMemoryStepDown } from './canvasLifecycle';
import { renderPageToCanvas } from './compositor';
import { compressCanvasToBudget } from './compressor';
import { sanitizeFilename } from './geometry';
import { decodePageSourceToCanvas } from './ingest';
import type { PdfJsModule } from './leakCheck';
import { verifyExportArtifact } from './verifyExport';

export const EXPORTERS: Record<ExportFormat, DocumentExporter> = {
  pdf: {
    format: 'pdf',
    async package(pages: EncodedPage[], baseFilename: string): Promise<ExportArtifact> {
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
      const pdfBytes = await pdf.save({ updateFieldAppearances: false });
      const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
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
        const blob = new Blob([new Uint8Array(first.bytes)], { type: 'image/png' });
        return {
          filename: `${cleanBase}.png`,
          blob,
          mime: 'image/png',
          totalBytes: blob.size,
          lowResolutionWarning: Math.max(first.width, first.height) < 900,
          usedMaxEdge: Math.max(first.width, first.height),
        };
      }
      const files = pages.map((p, idx) => ({
        filename: `${cleanBase}-${idx + 1}.png`,
        blob: new Blob([new Uint8Array(p.bytes)], { type: 'image/png' }),
      }));
      return {
        filename: files[0].filename,
        blob: files[0].blob,
        mime: 'image/png',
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
    if (!ctx) throw new Error('Unable to create scaled canvas.');
    ctx.drawImage(src, 0, 0, w, h);
    return next;
  };
}

/**
 * Streams pages sequentially (1 active canvas at a time), applies OOM step-down retry,
 * enforces target byte budgets, and packages the requested ExportArtifact.
 */
export async function exportDocumentPack(
  pages: DocumentPage[],
  layers: WatermarkLayer[],
  options: ExportOptions,
  onProgress?: (current: number, total: number, notice?: string) => void,
  factory: CanvasFactory = browserCanvasFactory,
  pdfjsLoader?: () => Promise<PdfJsModule>
): Promise<ExportArtifact> {
  if (pages.length === 0) {
    throw new Error('Add at least one document page before exporting.');
  }

  const preferredEdge = options.maxExportEdge ?? 3200;
  // Reserve ~10% overhead for PDF container headers & multi-page splits
  const perPageBudget =
    options.targetBytes !== null
      ? Math.max(40_000, Math.floor((options.targetBytes * 0.9) / pages.length))
      : null;

  const encodedPages: EncodedPage[] = [];
  let steppedDownAny = false;
  let lowestEdgeUsed = preferredEdge;

  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i];
    onProgress?.(i + 1, pages.length);

    const stepResult = await runWithMemoryStepDown(preferredEdge, async (edgeCap) => {
      const sourceCanvas = await decodePageSourceToCanvas(page, edgeCap, factory);
      let composited: CanvasLike | null = null;
      try {
        composited = renderPageToCanvas(
          sourceCanvas,
          page,
          layers,
          edgeCap,
          factory,
          i,
          pages.length
        );
        const compressed = await compressCanvasToBudget(
          composited,
          options.format === 'png' ? 'image/png' : options.imageMime,
          perPageBudget,
          createScaleHelper(factory)
        );
        return compressed;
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
        `Page ${i + 1} stepped down to ${stepResult.usedMaxEdge}px to fit device memory.`
      );
    }

    encodedPages.push({
      filename: page.sourceName,
      bytes: stepResult.result.bytes,
      mime: stepResult.result.mime,
      width: stepResult.result.width,
      height: stepResult.result.height,
    });
  }

  const exporter = EXPORTERS[options.format];
  const packaged = await exporter.package(encodedPages, options.baseFilename);
  const artifact: ExportArtifact = {
    ...packaged,
    lowResolutionWarning: packaged.lowResolutionWarning || steppedDownAny,
    usedMaxEdge: steppedDownAny ? lowestEdgeUsed : packaged.usedMaxEdge,
  };

  onProgress?.(pages.length, pages.length, 'Checking exported file…');
  const verification = await verifyExportArtifact(artifact, pdfjsLoader);

  return {
    ...artifact,
    verification,
  };
}
