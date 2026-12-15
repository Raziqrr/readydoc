import type { DocumentPage } from './types';
import { browserCanvasFactory, canvasToBlob, purgeCanvas } from './canvasLifecycle';

/**
 * Creates a synthetic, non-sensitive mock ID card image in browser memory
 * so visitors can test ReadyDoc without exposing real personal documents.
 */
export async function createSampleMockIdPage(): Promise<DocumentPage> {
  const width = 1280;
  const height = 800;
  const canvas = browserCanvasFactory.create(width, height);
  try {
    const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
    if (!ctx) throw new Error('Unable to create sample card canvas.');

    // Card background
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(36, 36, width - 72, height - 72);

    // Header band
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(36, 36, width - 72, 112);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 34px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText('SAMPLE NATIONAL IDENTITY CARD (MOCK)', 72, 102);

    // Photo box
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(76, 194, 260, 320);
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.arc(206, 305, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(128, 385, 156, 105);

    // Sample fields
    ctx.fillStyle = '#475569';
    ctx.font = '600 20px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText('DOCUMENT NO. (TRY REDACTING LAST 4 DIGITS)', 386, 224);
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 40px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText('990101-10-5543', 386, 272);

    ctx.fillStyle = '#475569';
    ctx.font = '600 20px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText('FULL NAME', 386, 344);
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 32px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText('ALEX MORGAN (SYNTHETIC SAMPLE)', 386, 386);

    ctx.fillStyle = '#475569';
    ctx.font = '600 20px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText('ADDRESS', 386, 456);
    ctx.fillStyle = '#0f172a';
    ctx.font = '500 26px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText('123 SAMPLE STREET, METRO DISTRICT', 386, 496);
    ctx.fillText('40150 DEMO CITY · NON-SENSITIVE TEST CARD', 386, 534);

    // Signature strip
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(76, 598, 420, 96);
    ctx.fillStyle = '#334155';
    ctx.font = 'italic 32px Georgia, serif';
    ctx.fillText('Alex Morgan', 112, 658);

    ctx.fillStyle = '#64748b';
    ctx.font = '600 18px ui-monospace, monospace';
    ctx.fillText('READYDOC SYNTHETIC TEST FIXTURE · NO REAL PII', 540, 660);

    const blob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
    const thumbScale = 360 / width;
    const thumbCanvas = browserCanvasFactory.create(360, Math.round(height * thumbScale));
    try {
      const tCtx = thumbCanvas.getContext('2d');
      tCtx?.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
      const thumbBlob = await canvasToBlob(thumbCanvas, 'image/jpeg', 0.72);
      return {
        id: `sample-${Date.now()}`,
        sourceName: 'sample-mock-id.jpg',
        sourceType: 'image',
        sourceBlob: blob,
        width,
        height,
        thumbnailUrl: URL.createObjectURL(thumbBlob),
        prep: { rotation: 0, crop: null },
        redactions: [],
        applyWatermark: true,
      };
    } finally {
      purgeCanvas(thumbCanvas);
    }
  } finally {
    purgeCanvas(canvas);
  }
}
