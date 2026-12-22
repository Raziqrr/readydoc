import { join } from 'node:path';
import { createCanvas, type Canvas } from '@napi-rs/canvas';
import { createCanvasTextMeasurer } from '../../../src/lib/pii/textMeasure';
import type { CanvasFactory, CanvasLike } from '../../../src/lib/types';

export const REPO_ROOT = process.cwd();

/** Real 2D canvases (Skia) so the app's own renderers produce real pixels in Node. */
export const canvasFactory: CanvasFactory = {
  create: (width, height) =>
    createCanvas(Math.max(1, Math.round(width)), Math.max(1, Math.round(height))) as unknown as CanvasLike,
};

export const textMeasurer = createCanvasTextMeasurer(canvasFactory);

export const legacyPdfJsLoader = () =>
  import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as Promise<typeof import('pdfjs-dist')>;

/** pdf.js needs a trailing slash on font folders. */
export const STANDARD_FONTS_URL = `${join(REPO_ROOT, 'node_modules', 'pdfjs-dist', 'standard_fonts').replace(/\\/g, '/')}/`;

/** Longest side of the exported page image, matching the app's default quality tier. */
export const EXPORT_EDGE = 3200;

type NapiCanvas = Canvas;

/** JPEG/PNG encoder handed to the app's exporter in place of the browser's canvas.toBlob. */
export async function encodeCanvas(canvas: CanvasLike, mime: string, quality?: number): Promise<Blob> {
  const native = canvas as unknown as NapiCanvas;
  if (mime === 'image/png') return new Blob([new Uint8Array(await native.encode('png'))], { type: mime });
  const jpegQuality = Math.round((quality ?? 0.9) * 100);
  return new Blob([new Uint8Array(await native.encode('jpeg', jpegQuality))], { type: 'image/jpeg' });
}

/** Renders page 1 of a PDF to a canvas about `edge` pixels on its longest side. */
export async function renderPdfPage(bytes: Uint8Array, edge = EXPORT_EDGE): Promise<NapiCanvas> {
  const pdfjs = await legacyPdfJsLoader();
  const task = pdfjs.getDocument({ data: bytes.slice(), standardFontDataUrl: STANDARD_FONTS_URL, verbosity: 0 });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: edge / Math.max(base.width, base.height) });
    const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height)) as Canvas;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas: canvas as never, canvasContext: ctx as never, viewport }).promise;
    return canvas;
  } finally {
    await task.destroy();
  }
}
