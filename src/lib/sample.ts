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
    ctx.fillText('SAMPLE-0000-XXXX', 386, 272);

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
    ctx.fillText('00000 SAMPLE CITY · NON-SENSITIVE TEST CARD', 386, 534);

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

interface SyntheticStatementOptions {
  withFakeBlackBox: boolean;
  filename: string;
  title: string;
}

async function buildSyntheticStatementPdf({
  withFakeBlackBox,
  filename,
  title,
}: SyntheticStatementOptions): Promise<File> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setAuthor('Alex Morgan (Synthetic Sample)');
  pdf.setCreator('ReadyDoc Synthetic Demo');

  const page = pdf.addPage([595, 420]);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdf.embedFont(StandardFonts.Helvetica);

  page.drawText('SAMPLE STATEMENT (SYNTHETIC DEMO)', {
    x: 42,
    y: 360,
    size: 16,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page.drawText('Holder: Alex Morgan · Ref: SAMPLE-0000-XXXX', {
    x: 42,
    y: 325,
    size: 12,
    font: fontRegular,
    color: rgb(0.2, 0.25, 0.33),
  });
  page.drawText(
    withFakeBlackBox
      ? 'Hidden underneath box:'
      : 'Details below are unredacted (draw a box or click Hide all):',
    {
      x: 42,
      y: 270,
      size: 12,
      font: fontBold,
      color: rgb(0.06, 0.09, 0.16),
    }
  );

  page.drawText('DEMO-UNFLATTENED-PIN-0000', {
    x: 42,
    y: 244,
    size: 13,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page.drawText('Contact: +1 555-010-9988 · alex@example.invalid', {
    x: 42,
    y: 222,
    size: 11,
    font: fontRegular,
    color: rgb(0.06, 0.09, 0.16),
  });
  if (withFakeBlackBox) {
    page.drawRectangle({
      x: 38,
      y: 214,
      width: 310,
      height: 46,
      color: rgb(0, 0, 0),
    });
  }
  page.drawText(
    withFakeBlackBox
      ? 'Zero real PII · Synthetic redaction test fixture'
      : 'Zero real PII · ReadyDoc synthetic redaction sample',
    {
      x: 42,
      y: 175,
      size: 10,
      font: fontRegular,
      color: rgb(0.4, 0.45, 0.52),
    }
  );

  const pdfBytes = await pdf.save();
  return new File([new Uint8Array(pdfBytes)], filename, {
    type: 'application/pdf',
  });
}

/**
 * Generates an unredacted in-memory synthetic PDF with visible mock PII
 * so visitors on Redact pages can try drawing boxes and hiding matches themselves.
 */
export async function createSampleStatementPdfFile(): Promise<File> {
  return buildSyntheticStatementPdf({
    withFakeBlackBox: false,
    filename: 'sample-statement.pdf',
    title: 'Sample Statement (Synthetic Demo)',
  });
}

/**
 * Generates an in-memory synthetic PDF containing an unflattened black rectangle
 * drawn on top of selectable demo text so visitors can test the leak checker safely.
 */
export async function createLeakySamplePdfFile(): Promise<File> {
  return buildSyntheticStatementPdf({
    withFakeBlackBox: true,
    filename: 'sample-leaky-redaction.pdf',
    title: 'Sample Statement (Mock Leak Fixture)',
  });
}
