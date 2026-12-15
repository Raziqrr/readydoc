import type { CanvasFactory, CanvasLike } from './types';

export const STEP_DOWN_EDGES = [3200, 2400, 1800, 1400] as const;

/**
 * Forces iOS Safari / WebKit and Chromium to release GPU canvas backing memory.
 */
export function purgeCanvas(canvas: CanvasLike | null | undefined): void {
  if (!canvas) return;
  try {
    const ctx = canvas.getContext('2d');
    if (ctx && canvas.width > 0 && canvas.height > 0) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Ignore errors during defensive teardown.
  }
}

export const browserCanvasFactory: CanvasFactory = {
  create(width: number, height: number): CanvasLike {
    const safeW = Math.max(1, Math.round(width));
    const safeH = Math.max(1, Math.round(height));
    if (typeof OffscreenCanvas !== 'undefined') {
      return new OffscreenCanvas(safeW, safeH) as unknown as CanvasLike;
    }
    const canvas = document.createElement('canvas');
    canvas.width = safeW;
    canvas.height = safeH;
    return canvas as unknown as CanvasLike;
  },
};

export async function canvasToBlob(
  canvas: CanvasLike,
  mime: 'image/jpeg' | 'image/png',
  quality: number
): Promise<Blob> {
  if (typeof canvas.convertToBlob === 'function') {
    return canvas.convertToBlob({ type: mime, quality });
  }
  if (typeof canvas.toBlob === 'function') {
    return new Promise<Blob>((resolve, reject) => {
      canvas.toBlob!(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Canvas encoding returned null blob.'));
        },
        mime,
        quality
      );
    });
  }
  throw new Error('Canvas implementation cannot encode blobs.');
}

export interface StepDownResult<T> {
  result: T;
  usedMaxEdge: number;
  steppedDown: boolean;
}

/**
 * Executes a memory-intensive per-page task, stepping down target edge dimensions
 * automatically if the browser throws a memory or canvas allocation failure.
 */
export async function runWithMemoryStepDown<T>(
  preferredMaxEdge: number,
  task: (maxEdge: number) => Promise<T>
): Promise<StepDownResult<T>> {
  const candidates = Array.from(
    new Set([preferredMaxEdge, ...STEP_DOWN_EDGES.filter((edge) => edge < preferredMaxEdge)])
  ).sort((a, b) => b - a);

  let lastError: unknown;
  for (let i = 0; i < candidates.length; i += 1) {
    const edge = candidates[i];
    try {
      const result = await task(edge);
      return {
        result,
        usedMaxEdge: edge,
        steppedDown: i > 0,
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to render document within browser memory limits.');
}
