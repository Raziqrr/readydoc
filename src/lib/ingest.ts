import type { Canvas2DLike, CanvasFactory, CanvasLike, DocumentPage } from './types';
import { browserCanvasFactory, canvasToBlob, purgeCanvas } from './canvasLifecycle';
import { scaleDimensionsToMaxEdge } from './geometry';

export type DetectedKind = 'jpeg' | 'png' | 'webp' | 'heic' | 'pdf';

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1']);

export function sniffMagicBytes(bytes: Uint8Array): DetectedKind | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }
  // PDF: %PDF-
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'pdf';
  }
  // ISO BMFF / HEIC: ....ftyp<brand>
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    if (HEIC_BRANDS.has(brand)) return 'heic';
  }
  return null;
}

function makePageId(): string {
  return `pg-${Math.random().toString(36).slice(2, 10)}`;
}

async function decodeDrawableImage(
  blob: Blob
): Promise<{
  width: number;
  height: number;
  drawTo: (ctx: CanvasRenderingContext2D | Canvas2DLike, w: number, h: number) => void;
  close: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      return {
        width: bitmap.width,
        height: bitmap.height,
        drawTo: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        close: () => bitmap.close(),
      };
    } catch {
      try {
        const bitmap = await createImageBitmap(blob);
        return {
          width: bitmap.width,
          height: bitmap.height,
          drawTo: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
          close: () => bitmap.close(),
        };
      } catch {
        // Fall through to HTMLImageElement decode for older mobile browsers/WebViews.
      }
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unable to decode image in browser memory.'));
      el.src = url;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      drawTo: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      close: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

async function decodeHeicBlob(file: Blob): Promise<Blob> {
  // Try browser native decoding first (0 KB extra download on Safari / supported devices).
  try {
    const probe = await createImageBitmap(file);
    probe.close();
    return file;
  } catch {
    const { heicTo } = await import('heic-to');
    const jpegBlob = await heicTo({
      blob: file,
      type: 'image/jpeg',
      quality: 0.92,
    });
    return jpegBlob;
  }
}

async function loadPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  if (typeof window !== 'undefined') {
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  }
  return pdfjs;
}

import { LARGE_BATCH_BYTES_THRESHOLD, LARGE_BATCH_PAGE_THRESHOLD } from './constants';

export interface IngestResult {
  pages: DocumentPage[];
  errors: string[];
}

export { LARGE_BATCH_BYTES_THRESHOLD, LARGE_BATCH_PAGE_THRESHOLD };

export async function ingestFiles(
  files: File[],
  onProgress?: (message: string) => void
): Promise<IngestResult> {
  const pages: DocumentPage[] = [];
  const errors: string[] = [];

  for (const file of files) {
    try {
      const headerSlice = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      const kind = sniffMagicBytes(headerSlice);
      if (!kind) {
        errors.push(`"${file.name}" is not a supported JPG, PNG, WebP, HEIC, or PDF file.`);
        continue;
      }

      if (kind === 'pdf') {
        onProgress?.(`Reading ${file.name}…`);
        const pdfjs = await loadPdfJs();
        const bytes = new Uint8Array(await file.arrayBuffer());
        const loadingTask = pdfjs.getDocument({ data: bytes });
        let pdfDoc: Awaited<typeof loadingTask.promise> | null = null;
        try {
          pdfDoc = await loadingTask.promise;
          for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
            onProgress?.(`Indexing ${file.name} (page ${pageNum}/${pdfDoc.numPages})…`);
            const pdfPage = await pdfDoc.getPage(pageNum);
            const baseViewport = pdfPage.getViewport({ scale: 1 });
            const thumbScale = Math.min(1.5, 360 / Math.max(baseViewport.width, baseViewport.height));
            const thumbViewport = pdfPage.getViewport({ scale: Math.max(0.25, thumbScale) });
            const thumbCanvas = browserCanvasFactory.create(thumbViewport.width, thumbViewport.height);
            let renderTask: ReturnType<typeof pdfPage.render> | null = null;
            try {
              const ctx = thumbCanvas.getContext('2d') as unknown as CanvasRenderingContext2D;
              renderTask = pdfPage.render({
                canvas: thumbCanvas as unknown as HTMLCanvasElement,
                canvasContext: ctx,
                viewport: thumbViewport,
              });
              await renderTask.promise;
              const thumbBlob = await canvasToBlob(thumbCanvas, 'image/jpeg', 0.72);
              pages.push({
                id: makePageId(),
                sourceName: `${file.name} (p.${pageNum})`,
                sourceType: 'pdf',
                sourceBlob: file,
                pdfPageNumber: pageNum,
                width: Math.round(baseViewport.width * 2),
                height: Math.round(baseViewport.height * 2),
                thumbnailUrl: URL.createObjectURL(thumbBlob),
                prep: { rotation: 0, crop: null },
                redactions: [],
                applyWatermark: true,
              });
            } finally {
              renderTask?.cancel();
              pdfPage.cleanup();
              purgeCanvas(thumbCanvas);
            }
          }
        } finally {
          await pdfDoc?.cleanup();
          await loadingTask.destroy();
        }
      } else {
        onProgress?.(`Decoding ${file.name}…`);
        const normalizedBlob = kind === 'heic' ? await decodeHeicBlob(file) : file;
        const decoded = await decodeDrawableImage(normalizedBlob);
        try {
          const scaled = scaleDimensionsToMaxEdge(decoded.width, decoded.height, 360);
          const thumbCanvas = browserCanvasFactory.create(scaled.width, scaled.height);
          let thumbnailUrl: string;
          try {
            const tCtx = thumbCanvas.getContext('2d');
            if (!tCtx) throw new Error('Unable to initialize thumbnail canvas.');
            decoded.drawTo(tCtx, scaled.width, scaled.height);
            const thumbBlob = await canvasToBlob(thumbCanvas, 'image/jpeg', 0.72);
            thumbnailUrl = URL.createObjectURL(thumbBlob);
          } finally {
            purgeCanvas(thumbCanvas);
          }
          pages.push({
            id: makePageId(),
            sourceName: file.name,
            sourceType: 'image',
            sourceBlob: normalizedBlob,
            width: decoded.width,
            height: decoded.height,
            thumbnailUrl,
            prep: { rotation: 0, crop: null },
            redactions: [],
            applyWatermark: true,
          });
        } finally {
          decoded.close();
        }
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown decode error';
      if (msg.toLowerCase().includes('password')) {
        errors.push(`"${file.name}" is password-protected. Unlock it first and drop again.`);
      } else {
        errors.push(`Failed to load "${file.name}": ${msg}`);
      }
    }
  }

  return { pages, errors };
}

/**
 * Decodes ONE page on demand into a temporary source canvas capped at `maxEdge`.
 * Caller MUST call `purgeCanvas()` on the returned canvas when finished.
 */
export async function decodePageSourceToCanvas(
  page: DocumentPage,
  maxEdge: number,
  factory: CanvasFactory = browserCanvasFactory
): Promise<CanvasLike> {
  if (page.sourceType === 'pdf') {
    const pdfjs = await loadPdfJs();
    const bytes = new Uint8Array(await page.sourceBlob.arrayBuffer());
    const loadingTask = pdfjs.getDocument({ data: bytes });
    let pdfDoc: Awaited<typeof loadingTask.promise> | null = null;
    try {
      pdfDoc = await loadingTask.promise;
      const pdfPage = await pdfDoc.getPage(page.pdfPageNumber ?? 1);
      const baseViewport = pdfPage.getViewport({ scale: 1 });
      const longest = Math.max(baseViewport.width, baseViewport.height);
      const scale = Math.min(3.0, maxEdge / Math.max(1, longest));
      const viewport = pdfPage.getViewport({ scale });
      const canvas = factory.create(viewport.width, viewport.height);
      let renderTask: ReturnType<typeof pdfPage.render> | null = null;
      try {
        const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
        renderTask = pdfPage.render({
          canvas: canvas as unknown as HTMLCanvasElement,
          canvasContext: ctx,
          viewport,
        });
        await renderTask.promise;
        return canvas;
      } catch (err) {
        purgeCanvas(canvas);
        throw err;
      } finally {
        renderTask?.cancel();
        pdfPage.cleanup();
      }
    } finally {
      await pdfDoc?.cleanup();
      await loadingTask.destroy();
    }
  }

  const decoded = await decodeDrawableImage(page.sourceBlob);
  try {
    const scaled = scaleDimensionsToMaxEdge(decoded.width, decoded.height, maxEdge);
    const canvas = factory.create(scaled.width, scaled.height);
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Unable to create 2D context for source decode.');
      decoded.drawTo(ctx, scaled.width, scaled.height);
      return canvas;
    } catch (err) {
      purgeCanvas(canvas);
      throw err;
    }
  } finally {
    decoded.close();
  }
}
