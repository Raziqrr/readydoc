import type { DocumentPage } from './types';
import { browserCanvasFactory, canvasToBlob, purgeCanvas } from './canvasLifecycle';
import { SPECIMEN_ID } from './specimenData';

export function loadSameOriginPortrait(url: string, timeoutMs = 1500): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return Promise.resolve(null);
  if (!url.trim()) return Promise.resolve(null);
  let resolvedHref: string;
  try {
    const parsed = new URL(url, window.location.origin);
    if (
      parsed.origin !== window.location.origin ||
      (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
      parsed.pathname === '/'
    ) {
      return Promise.resolve(null);
    }
    resolvedHref = parsed.href;
  } catch {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    let settled = false;
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(result);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = resolvedHref;
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Creates a synthetic, non-sensitive mock ID card image in browser memory
 * matching the landing specimen card so visitors can test ReadyDoc without
 * exposing real personal documents.
 */
export async function createSampleMockIdPage(): Promise<DocumentPage> {
  const portraitPromise = loadSameOriginPortrait(SPECIMEN_ID.portraitUrl);
  const width = 1280;
  const height = 800;
  const canvas = browserCanvasFactory.create(width, height);
  try {
    const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
    if (!ctx) throw new Error('Unable to create sample card canvas.');

    // Transparent canvas backing with crisp rounded card flush to canvas edges
    ctx.clearRect(0, 0, width, height);

    drawRoundedRectPath(ctx, 1.5, 1.5, width - 3, height - 3, 34);
    ctx.fillStyle = '#f9fbfe';
    ctx.fill();

    // Clip decorative guilloche lines inside the card border
    ctx.save();
    drawRoundedRectPath(ctx, 1.5, 1.5, width - 3, height - 3, 34);
    ctx.clip();

    ctx.globalAlpha = 0.14;
    ctx.strokeStyle = '#155ec2';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-40, 180);
    ctx.quadraticCurveTo(320, 40, 720, 220);
    ctx.quadraticCurveTo(1040, 340, 1340, 160);
    ctx.stroke();

    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-40, 280);
    ctx.quadraticCurveTo(360, 140, 760, 320);
    ctx.quadraticCurveTo(1080, 440, 1340, 260);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-40, 560);
    ctx.quadraticCurveTo(400, 420, 840, 592);
    ctx.quadraticCurveTo(1120, 700, 1340, 520);
    ctx.stroke();

    ctx.strokeStyle = '#55abff';
    ctx.beginPath();
    ctx.arc(1072, 256, 136, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(1072, 256, 96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Top official header bar
    ctx.fillStyle = '#155ec2';
    drawRoundedRectPath(ctx, 84, 84, 42, 42, 8);
    ctx.fill();

    ctx.fillStyle = '#155ec2';
    ctx.font = '700 32px "Sora", "Work Sans", ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(SPECIMEN_ID.fullHeader, 144, 116);

    ctx.fillStyle = '#475569';
    ctx.font = '600 22px "Work Sans", ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(SPECIMEN_ID.badge, width - 84, 114);
    ctx.textAlign = 'left';

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(84, 152);
    ctx.lineTo(width - 84, 152);
    ctx.stroke();

    // Portrait frame (real portrait with object-cover object-top crop, silhouette fallback)
    const px = 84;
    const py = 194;
    const pw = 296;
    const ph = 380;
    const portrait = await portraitPromise;

    ctx.save();
    drawRoundedRectPath(ctx, px, py, pw, ph, 22);
    ctx.fillStyle = '#dce6f2';
    ctx.fill();
    ctx.clip();

    if (portrait && portrait.naturalWidth > 0 && portrait.naturalHeight > 0) {
      const scale = Math.max(pw / portrait.naturalWidth, ph / portrait.naturalHeight);
      const drawW = portrait.naturalWidth * scale;
      const drawH = portrait.naturalHeight * scale;
      const dx = px + (pw - drawW) / 2;
      const dy = py; // object-top anchor
      ctx.drawImage(portrait, dx, dy, drawW, drawH);
    } else {
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.arc(px + pw / 2, py + 126, 62, 0, Math.PI * 2);
      ctx.fill();
      drawRoundedRectPath(ctx, px + 58, py + 210, pw - 116, 130, 36);
      ctx.fill();
    }
    ctx.restore();

    drawRoundedRectPath(ctx, px, py, pw, ph, 22);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();

    // Right column fields
    const fx = 428;
    ctx.fillStyle = '#475569';
    ctx.font = '600 22px "Work Sans", ui-sans-serif, system-ui, sans-serif';
    ctx.fillText('CARD NUMBER', fx, 232);

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 44px "Work Sans", ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(SPECIMEN_ID.cardNumber, fx, 286);

    // Metallic EMV contact chip
    const cx = width - 196;
    const cy = 216;
    drawRoundedRectPath(ctx, cx, cy, 112, 78, 12);
    ctx.fillStyle = '#fde68a';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#b45309';
    ctx.stroke();
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx + 36, cy + 2);
    ctx.lineTo(cx + 36, cy + 76);
    ctx.moveTo(cx + 76, cy + 2);
    ctx.lineTo(cx + 76, cy + 76);
    ctx.moveTo(cx + 2, cy + 39);
    ctx.lineTo(cx + 110, cy + 39);
    ctx.stroke();

    // Holder name + valid thru
    ctx.fillStyle = '#475569';
    ctx.font = '600 22px "Work Sans", ui-sans-serif, system-ui, sans-serif';
    ctx.fillText('HOLDER NAME', fx, 368);
    ctx.fillText('VALID THRU', fx + 400, 368);

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 34px "Work Sans", ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(SPECIMEN_ID.holderName, fx, 412);
    ctx.font = '600 32px "Work Sans", ui-sans-serif, system-ui, sans-serif';
    ctx.fillStyle = '#334155';
    ctx.fillText(SPECIMEN_ID.validThru, fx + 400, 412);

    // Address
    ctx.fillStyle = '#475569';
    ctx.font = '600 22px "Work Sans", ui-sans-serif, system-ui, sans-serif';
    ctx.fillText('ADDRESS', fx, 492);
    ctx.fillStyle = '#334155';
    ctx.font = '500 28px "Work Sans", ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(SPECIMEN_ID.address, fx, 534);

    // Bottom OCR-B machine-readable strip
    drawRoundedRectPath(ctx, 84, 628, width - 168, 86, 14);
    ctx.fillStyle = '#f1f5f9';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = '600 26px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillText(SPECIMEN_ID.mrz, 114, 680);

    // Outer card border stroke on top of clipped content so rounded edge stays crisp
    drawRoundedRectPath(ctx, 1.5, 1.5, width - 3, height - 3, 34);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();

    const blob = await canvasToBlob(canvas, 'image/png', 1);
    const thumbScale = 360 / width;
    const thumbCanvas = browserCanvasFactory.create(360, Math.round(height * thumbScale));
    try {
      const tCtx = thumbCanvas.getContext('2d');
      tCtx?.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
      const thumbBlob = await canvasToBlob(thumbCanvas, 'image/png', 1);
      return {
        id: `sample-${Date.now()}`,
        sourceName: SPECIMEN_ID.sampleFilename,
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
