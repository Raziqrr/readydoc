import type { CanvasLike } from './types';
import { canvasToBlob, purgeCanvas } from './canvasLifecycle';
import { ENGINE_COPY } from '../copy/engine';

export interface CompressedCanvasResult {
  bytes: Uint8Array;
  mime: 'image/jpeg' | 'image/png';
  width: number;
  height: number;
  lowResolutionWarning: boolean;
  budgetExceeded: boolean;
}

export type BlobFromCanvasFn = (
  canvas: CanvasLike,
  mime: 'image/jpeg' | 'image/png',
  quality: number
) => Promise<Blob>;

/**
 * Compresses a rendered page canvas to stay strictly under `maxBytes` (when set).
 * Preserves `preferredMime` cleanly (JPEG uses quality binary search + scale step-down;
 * PNG steps down dimensions while preserving lossless PNG & transparency).
 */
export async function compressCanvasToBudget(
  sourceCanvas: CanvasLike,
  preferredMime: 'image/jpeg' | 'image/png',
  maxBytes: number | null,
  createResizedCanvas: (src: CanvasLike, scale: number) => CanvasLike,
  encodeBlob: BlobFromCanvasFn = canvasToBlob
): Promise<CompressedCanvasResult> {
  if (maxBytes === null) {
    const blob = await encodeBlob(sourceCanvas, preferredMime, 0.92);
    return {
      bytes: new Uint8Array(await blob.arrayBuffer()),
      mime: preferredMime,
      width: sourceCanvas.width,
      height: sourceCanvas.height,
      lowResolutionWarning: Math.max(sourceCanvas.width, sourceCanvas.height) < 900,
      budgetExceeded: false,
    };
  }

  const mime: 'image/jpeg' | 'image/png' = preferredMime;
  const scales = [1.0, 0.85, 0.72, 0.58, 0.45, 0.34, 0.25];

  let smallestCandidate: CompressedCanvasResult | null = null;

  for (const scale of scales) {
    const working = scale === 1.0 ? sourceCanvas : createResizedCanvas(sourceCanvas, scale);
    try {
      if (mime === 'image/png') {
        // Browser PNG encoding is lossless and ignores quality; only dimension scaling shrinks size.
        const pngBlob = await encodeBlob(working, mime, 1.0);
        const candidate: CompressedCanvasResult = {
          bytes: new Uint8Array(await pngBlob.arrayBuffer()),
          mime,
          width: working.width,
          height: working.height,
          lowResolutionWarning: Math.max(working.width, working.height) < 900,
          budgetExceeded: pngBlob.size > maxBytes,
        };
        if (!smallestCandidate || candidate.bytes.byteLength < smallestCandidate.bytes.byteLength) {
          smallestCandidate = candidate;
        }
        if (pngBlob.size <= maxBytes) {
          return candidate;
        }
        continue;
      }

      let low = 0.35;
      let high = 0.92;
      let bestForScale: CompressedCanvasResult | null = null;

      // Check high quality first for quick exit
      const highBlob = await encodeBlob(working, mime, high);
      if (highBlob.size <= maxBytes) {
        return {
          bytes: new Uint8Array(await highBlob.arrayBuffer()),
          mime,
          width: working.width,
          height: working.height,
          lowResolutionWarning: Math.max(working.width, working.height) < 900,
          budgetExceeded: false,
        };
      }

      // 5-step binary search across quality
      for (let step = 0; step < 5; step += 1) {
        const mid = (low + high) / 2;
        const blob = await encodeBlob(working, mime, mid);
        const candidate: CompressedCanvasResult = {
          bytes: new Uint8Array(await blob.arrayBuffer()),
          mime,
          width: working.width,
          height: working.height,
          lowResolutionWarning: Math.max(working.width, working.height) < 900,
          budgetExceeded: blob.size > maxBytes,
        };

        if (!smallestCandidate || candidate.bytes.byteLength < smallestCandidate.bytes.byteLength) {
          smallestCandidate = candidate;
        }

        if (blob.size <= maxBytes) {
          bestForScale = candidate;
          low = mid;
        } else {
          high = mid;
        }
      }

      if (bestForScale) {
        return { ...bestForScale, budgetExceeded: false };
      }
    } finally {
      if (working !== sourceCanvas) {
        purgeCanvas(working);
      }
    }
  }

  if (!smallestCandidate) {
    throw new Error(ENGINE_COPY.noCompressedOutput);
  }
  return {
    ...smallestCandidate,
    budgetExceeded: smallestCandidate.bytes.byteLength > maxBytes,
  };
}
