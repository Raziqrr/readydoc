import type { CanvasFactory, CanvasLike } from './types';

export const STEP_DOWN_EDGES = [3200, 2400, 1800, 1400, 1000] as const;

let cachedOffscreen2DSupport: boolean | null = null;

function createHtmlCanvas(width: number, height: number): CanvasLike {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  if (typeof document === 'undefined') {
    throw new Error('Canvas creation requires a browser DOM or working OffscreenCanvas.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = safeW;
  canvas.height = safeH;
  return canvas as unknown as CanvasLike;
}

/**
 * Checks once whether OffscreenCanvas actually supports 2D rendering + Blob export.
 * Guards iOS 16 WebKit, in-app WebViews, and privacy-hardened browsers where the
 * global exists but getContext('2d') or convertToBlob fails at runtime.
 */
function supportsWorkingOffscreen2D(): boolean {
  if (cachedOffscreen2DSupport !== null) return cachedOffscreen2DSupport;
  try {
    if (typeof OffscreenCanvas === 'undefined') {
      cachedOffscreen2DSupport = false;
      return false;
    }
    const probe = new OffscreenCanvas(2, 2);
    const ctx = probe.getContext('2d');
    cachedOffscreen2DSupport = Boolean(ctx) && typeof probe.convertToBlob === 'function';
  } catch {
    cachedOffscreen2DSupport = false;
  }
  return cachedOffscreen2DSupport;
}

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
    if (supportsWorkingOffscreen2D()) {
      const offscreen = new OffscreenCanvas(safeW, safeH) as unknown as CanvasLike;
      if (offscreen.getContext('2d')) {
        return offscreen;
      }
      cachedOffscreen2DSupport = false;
    }
    return createHtmlCanvas(safeW, safeH);
  },
};

function encodeHtmlCanvasToBlob(
  htmlCanvas: HTMLCanvasElement,
  mime: 'image/jpeg' | 'image/png',
  quality: number
): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    htmlCanvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas encoding returned null blob.'));
      },
      mime,
      quality
    );
  });
}

export async function canvasToBlob(
  canvas: CanvasLike,
  mime: 'image/jpeg' | 'image/png',
  quality: number
): Promise<Blob> {
  if (typeof canvas.convertToBlob === 'function') {
    try {
      const blob = await canvas.convertToBlob({ type: mime, quality });
      if (blob && blob.size > 0) return blob;
    } catch {
      cachedOffscreen2DSupport = false;
    }
    // Fall back to DOM <canvas>.toBlob when OffscreenCanvas encoding fails on WebKit/WebViews.
    if (typeof document !== 'undefined') {
      const fallback = createHtmlCanvas(canvas.width, canvas.height) as unknown as HTMLCanvasElement;
      try {
        const ctx = fallback.getContext('2d');
        if (ctx) {
          ctx.drawImage(canvas as unknown as CanvasImageSource, 0, 0, fallback.width, fallback.height);
          return await encodeHtmlCanvasToBlob(fallback, mime, quality);
        }
      } finally {
        purgeCanvas(fallback as unknown as CanvasLike);
      }
    }
  }
  if (typeof canvas.toBlob === 'function') {
    return encodeHtmlCanvasToBlob(canvas as unknown as HTMLCanvasElement, mime, quality);
  }
  throw new Error('Canvas implementation cannot encode blobs.');
}

export interface StepDownResult<T> {
  result: T;
  usedMaxEdge: number;
  steppedDown: boolean;
}

export function isUnrecoverableFormatError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.name === 'InvalidPDFException' ||
    error.name === 'MissingPDFException' ||
    /InvalidPDFException|MissingPDFException|Invalid PDF structure/i.test(error.message)
  );
}

/**
 * Executes a memory-intensive per-page task, stepping down target edge dimensions
 * automatically when transient or allocation errors occur, while aborting immediately
 * on unrecoverable malformed/missing PDF syntax errors.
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
      if (isUnrecoverableFormatError(error)) {
        break;
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to render document within browser memory limits.');
}
