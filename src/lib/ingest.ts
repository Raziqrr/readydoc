import type { Canvas2DLike, CanvasFactory, CanvasLike, DocumentPage } from './types';
import { browserCanvasFactory, canvasToBlob, purgeCanvas } from './canvasLifecycle';
import { scaleDimensionsToMaxEdge } from './geometry';
import { LARGE_BATCH_BYTES_THRESHOLD, LARGE_BATCH_PAGE_THRESHOLD } from './constants';

export type DetectedKind = 'jpeg' | 'png' | 'webp' | 'heic' | 'pdf';

const PURE_HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx']);
const CONTAINER_BMFF_BRANDS = new Set(['mif1', 'msf1']);
const HEIC_BRANDS = new Set([...PURE_HEIC_BRANDS, ...CONTAINER_BMFF_BRANDS]);

export const MAX_RASTER_PIXELS = 100_000_000;
const JPEG_HEADER_READ_BYTES = 262_144;

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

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
  // PDF: %PDF- within first 1024 bytes (per PDF spec tolerance for leading BOM/junk bytes)
  const pdfLimit = Math.min(bytes.length, 1024) - 5;
  for (let i = 0; i <= pdfLimit; i += 1) {
    if (
      bytes[i] === 0x25 &&
      bytes[i + 1] === 0x50 &&
      bytes[i + 2] === 0x44 &&
      bytes[i + 3] === 0x46 &&
      bytes[i + 4] === 0x2d
    ) {
      return 'pdf';
    }
  }
  // ISO BMFF / HEIC: ....ftyp<brand>
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    const majorBrand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    if (!HEIC_BRANDS.has(majorBrand)) return null;
    if (PURE_HEIC_BRANDS.has(majorBrand)) return 'heic';

    // mif1/msf1 are generic ISOBMFF containers: reject if compatible brands name AVIF without HEIC.
    const boxSize = Math.min(bytes.length, readUint32BE(bytes, 0) || bytes.length);
    let sawAvif = false;
    let sawHeic = false;
    for (let pos = 16; pos + 4 <= boxSize; pos += 4) {
      const compat = String.fromCharCode(
        bytes[pos],
        bytes[pos + 1],
        bytes[pos + 2],
        bytes[pos + 3]
      ).toLowerCase();
      if (PURE_HEIC_BRANDS.has(compat)) sawHeic = true;
      if (compat === 'avif' || compat === 'avis') sawAvif = true;
    }
    if (sawAvif && !sawHeic) return null;
    return 'heic';
  }
  return null;
}

/**
 * Inspects container header dimensions before full pixel decoding to reject decompression bombs cleanly.
 */
export function readRasterHeaderDimensions(
  bytes: Uint8Array,
  kind: Exclude<DetectedKind, 'pdf' | 'heic'>
): { width: number; height: number } | null {
  if (kind === 'png') {
    if (bytes.length < 24) return null;
    if (bytes[12] !== 0x49 || bytes[13] !== 0x48 || bytes[14] !== 0x44 || bytes[15] !== 0x52) {
      return null;
    }
    const width = readUint32BE(bytes, 16);
    const height = readUint32BE(bytes, 20);
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (kind === 'webp') {
    if (bytes.length < 30) return null;
    const tag = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (tag === 'VP8X') {
      const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
      return { width, height };
    }
    if (tag === 'VP8L') {
      const b0 = bytes[21];
      const b1 = bytes[22];
      const b2 = bytes[23];
      const b3 = bytes[24];
      const bits = (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)) >>> 0;
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >>> 14) & 0x3fff) + 1;
      return { width, height };
    }
    if (tag === 'VP8 ' && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      const width = (bytes[26] | (bytes[27] << 8)) & 0x3fff;
      const height = (bytes[28] | (bytes[29] << 8)) & 0x3fff;
      return width > 0 && height > 0 ? { width, height } : null;
    }
    return null;
  }

  // JPEG: walk top-level TLV markers so embedded EXIF thumbnails inside APP1 are skipped.
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) break;
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) break;
    const marker = bytes[offset];
    offset += 1;
    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    if (offset + 1 >= bytes.length) break;
    const segLen = readUint16BE(bytes, offset);
    if (segLen < 2 || offset + segLen > bytes.length) break;
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof && segLen >= 7) {
      const height = readUint16BE(bytes, offset + 3);
      const width = readUint16BE(bytes, offset + 5);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    offset += segLen;
  }
  return null;
}

function makePageId(): string {
  return `pg-${Math.random().toString(36).slice(2, 10)}`;
}

function makeSourceFileId(): string {
  return `src-${Math.random().toString(36).slice(2, 10)}`;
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
    // Use CSP-safe build (no `new Function`) so strict script-src CSP stays intact.
    const { heicTo } = await import('heic-to/csp');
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

export interface LockedPdfPromptFile {
  file: File;
  incorrectPassword: boolean;
}

export interface IngestResult {
  pages: DocumentPage[];
  errors: string[];
  lockedFiles?: LockedPdfPromptFile[];
}

export interface IngestFilesOptions {
  pdfPasswords?: ReadonlyMap<Blob, string>;
  pdfjsLoader?: () => Promise<typeof import('pdfjs-dist')>;
}

export { LARGE_BATCH_BYTES_THRESHOLD, LARGE_BATCH_PAGE_THRESHOLD };

export async function ingestFiles(
  files: File[],
  onProgress?: (message: string) => void,
  options?: IngestFilesOptions
): Promise<IngestResult> {
  const pages: DocumentPage[] = [];
  const errors: string[] = [];
  const lockedFiles: LockedPdfPromptFile[] = [];

  for (const file of files) {
    const sourceFileId = makeSourceFileId();
    const providedPassword = options?.pdfPasswords?.get(file);
    try {
      const headerSlice = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
      const kind = sniffMagicBytes(headerSlice);
      if (!kind) {
        errors.push(`"${file.name}" is not a supported JPG, PNG, WebP, HEIC, or PDF file.`);
        continue;
      }

      if (kind === 'pdf') {
        onProgress?.(`Reading ${file.name}…`);
        const pdfjs = options?.pdfjsLoader ? await options.pdfjsLoader() : await loadPdfJs();
        const bytes = new Uint8Array(await file.arrayBuffer());
        const loadingTask = pdfjs.getDocument({
          data: bytes,
          enableXfa: false,
          ...(providedPassword !== undefined ? { password: providedPassword } : {}),
        });
        let pdfDoc: Awaited<typeof loadingTask.promise> | null = null;
        try {
          pdfDoc = await loadingTask.promise;
          for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
            onProgress?.(`Indexing ${file.name} (page ${pageNum}/${pdfDoc.numPages})…`);
            let thumbCanvas: CanvasLike | null = null;
            let activeRenderTask: { promise: Promise<unknown>; cancel?: () => void } | null = null;
            let openedPage: {
              getViewport(opts: { scale: number }): { width: number; height: number };
              render(opts: Record<string, unknown>): { promise: Promise<unknown>; cancel?: () => void };
              cleanup(): void;
            } | null = null;
            try {
              const pageProxy = (await pdfDoc.getPage(pageNum)) as unknown as {
                getViewport(opts: { scale: number }): { width: number; height: number };
                render(opts: Record<string, unknown>): { promise: Promise<unknown>; cancel?: () => void };
                cleanup(): void;
              };
              openedPage = pageProxy;
              const baseViewport = pageProxy.getViewport({ scale: 1 });
              const thumbScale = Math.min(1.5, 360 / Math.max(baseViewport.width, baseViewport.height));
              const thumbViewport = pageProxy.getViewport({ scale: Math.max(0.25, thumbScale) });
              thumbCanvas = browserCanvasFactory.create(thumbViewport.width, thumbViewport.height);
              const ctx = thumbCanvas.getContext('2d') as unknown as CanvasRenderingContext2D | null;
              if (!ctx) throw new Error('Unable to initialize PDF thumbnail canvas.');
              activeRenderTask = pageProxy.render({
                canvas: thumbCanvas as unknown as HTMLCanvasElement,
                canvasContext: ctx,
                viewport: thumbViewport,
              });
              await activeRenderTask.promise;
              const thumbBlob = await canvasToBlob(thumbCanvas, 'image/jpeg', 0.72);
              pages.push({
                id: makePageId(),
                sourceFileId,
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
            } catch (pageErr) {
              const reason = pageErr instanceof Error ? pageErr.message : 'unreadable stream';
              errors.push(`Skipped page ${pageNum} of "${file.name}": ${reason}`);
            } finally {
              activeRenderTask?.cancel?.();
              openedPage?.cleanup();
              purgeCanvas(thumbCanvas);
            }
          }
        } finally {
          await pdfDoc?.cleanup();
          await loadingTask.destroy();
        }
      } else {
        if (kind === 'jpeg' || kind === 'png' || kind === 'webp') {
          const probeSlice =
            kind === 'jpeg'
              ? new Uint8Array(await file.slice(0, JPEG_HEADER_READ_BYTES).arrayBuffer())
              : headerSlice;
          const headerDims = readRasterHeaderDimensions(probeSlice, kind);
          if (headerDims && headerDims.width * headerDims.height > MAX_RASTER_PIXELS) {
            errors.push(
              `"${file.name}" is over 100 megapixels (${headerDims.width}×${headerDims.height}) and may exceed browser memory. Compress or resize it first with ReadyDoc Compress (/compress-pdf-under-1mb/).`
            );
            continue;
          }
        }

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
            sourceFileId,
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
      const errName = error && typeof error === 'object' ? (error as { name?: string }).name : '';
      const errCode = error && typeof error === 'object' ? (error as { code?: number }).code : undefined;
      if (errName === 'PasswordException' || msg.toLowerCase().includes('password')) {
        lockedFiles.push({
          file,
          incorrectPassword:
            errCode === 2 ||
            Boolean(providedPassword !== undefined) ||
            /incorrect password/i.test(msg),
        });
      } else {
        errors.push(`Failed to load "${file.name}": ${msg}`);
      }
    }
  }

  return lockedFiles.length > 0 ? { pages, errors, lockedFiles } : { pages, errors };
}

export interface PdfSourceHandle {
  renderPageToCanvas(
    pageNumber: number,
    maxEdge: number,
    factory?: CanvasFactory
  ): Promise<CanvasLike>;
  destroy(): Promise<void>;
}

/**
 * Opens a PDF source Blob once so multi-page exports can render all pages without
 * re-reading the file buffer or re-initializing the pdf.js worker on every page.
 */
export async function openPdfSourceDocument(
  sourceBlob: Blob,
  password?: string
): Promise<PdfSourceHandle> {
  const pdfjs = await loadPdfJs();
  const bytes = new Uint8Array(await sourceBlob.arrayBuffer());
  const loadingTask = pdfjs.getDocument({
    data: bytes,
    enableXfa: false,
    ...(password !== undefined ? { password } : {}),
  });
  let pdfDoc: Awaited<typeof loadingTask.promise>;
  try {
    pdfDoc = await loadingTask.promise;
  } catch (err) {
    await loadingTask.destroy();
    throw err;
  }

  return {
    async renderPageToCanvas(
      pageNumber: number,
      maxEdge: number,
      factory: CanvasFactory = browserCanvasFactory
    ): Promise<CanvasLike> {
      const pdfPage = await pdfDoc.getPage(pageNumber);
      const baseViewport = pdfPage.getViewport({ scale: 1 });
      const longest = Math.max(baseViewport.width, baseViewport.height);
      const scale = Math.min(3.0, maxEdge / Math.max(1, longest));
      const viewport = pdfPage.getViewport({ scale });
      const canvas = factory.create(viewport.width, viewport.height);
      let renderTask: ReturnType<typeof pdfPage.render> | null = null;
      try {
        const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D | null;
        if (!ctx) throw new Error('Unable to initialize PDF canvas.');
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
    },
    async destroy(): Promise<void> {
      await pdfDoc.cleanup();
      await loadingTask.destroy();
    },
  };
}

/**
 * Computes the decode edge cap, boosting PDF rasterization inversely when cropped
 * so zoomed-in regions keep crisp resolution instead of inheriting full-page downscale.
 */
export function resolveSourceDecodeEdge(page: DocumentPage, maxEdge: number): number {
  if (page.sourceType !== 'pdf' || !page.prep.crop) {
    return maxEdge;
  }
  const cropRatio = Math.max(page.prep.crop.width, page.prep.crop.height, 0.25);
  return Math.min(4800, Math.round(maxEdge / cropRatio));
}

/**
 * Decodes ONE page on demand into a temporary source canvas capped at `maxEdge`.
 * Caller MUST call `purgeCanvas()` on the returned canvas when finished.
 */
export async function decodePageSourceToCanvas(
  page: DocumentPage,
  maxEdge: number,
  factory: CanvasFactory = browserCanvasFactory,
  cachedPdfHandle?: PdfSourceHandle,
  password?: string
): Promise<CanvasLike> {
  if (page.sourceType === 'pdf') {
    const decodeEdge = resolveSourceDecodeEdge(page, maxEdge);
    if (cachedPdfHandle) {
      return cachedPdfHandle.renderPageToCanvas(page.pdfPageNumber ?? 1, decodeEdge, factory);
    }
    const handle = await openPdfSourceDocument(page.sourceBlob, password);
    try {
      return await handle.renderPageToCanvas(page.pdfPageNumber ?? 1, decodeEdge, factory);
    } finally {
      await handle.destroy();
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
