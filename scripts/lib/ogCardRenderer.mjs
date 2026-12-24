// @ts-check
/**
 * Build-time only OG card PNG renderer (1200x630).
 * Uses @napi-rs/canvas (already a devDependency) and local Fontsource fonts —
 * zero new npm packages and never imported by client bundles.
 */
import { createRequire } from 'node:module';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';

const require = createRequire(import.meta.url);

let fontsRegistered = false;

function ensureFonts() {
  if (fontsRegistered) return;
  const sora700 = require.resolve('@fontsource/sora/files/sora-latin-700-normal.woff2');
  const workSans = require.resolve(
    '@fontsource-variable/work-sans/files/work-sans-latin-wght-normal.woff2'
  );
  GlobalFonts.registerFromPath(sora700, 'SoraOG');
  GlobalFonts.registerFromPath(workSans, 'WorkSansOG');
  fontsRegistered = true;
}

/**
 * @param {import('@napi-rs/canvas').SKRSContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {number} r
 */
function roundRect(ctx, x, y, w, h, r) {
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
 * @param {import('@napi-rs/canvas').SKRSContext2D} ctx
 * @param {string} text
 * @param {number} maxWidth
 * @param {number} maxLines
 * @returns {string[]}
 */
function wrapText(ctx, text, maxWidth, maxLines) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  /** @type {string[]} */
  const lines = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (lines.length >= maxLines) break;
      current = word;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  const usedWords = lines.join(' ').split(/\s+/).filter(Boolean).length;
  if (usedWords < words.length && lines.length > 0) {
    let last = lines[lines.length - 1].replace(/[.,;:]+$/, '');
    while (last.length > 1 && ctx.measureText(`${last}...`).width > maxWidth) {
      last = last.slice(0, -1).trimEnd().replace(/[.,;:]+$/, '');
    }
    lines[lines.length - 1] = `${last}...`;
  }

  return lines;
}

/**
 * @param {import('@napi-rs/canvas').SKRSContext2D} ctx
 * @param {'watermark' | 'redact' | 'compress' | 'check' | 'guide'} variant
 */
function drawIllustration(ctx, variant) {
  const dx = 804;
  const dy = 112;
  const dw = 292;
  const dh = 406;

  // Card backing
  roundRect(ctx, dx + 6, dy + 8, dw, dh, 24);
  ctx.fillStyle = '#dbeafe';
  ctx.fill();

  roundRect(ctx, dx, dy, dw, dh, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#0f172a';
  ctx.stroke();

  // Header skeleton bar / portrait block
  roundRect(ctx, dx + 28, dy + 32, 74, 86, 14);
  ctx.fillStyle = variant === 'check' ? '#fef2f2' : '#dbeafe';
  ctx.fill();

  if (variant === 'check') {
    // Shield + checkmark/magnifier icon inside header block
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(dx + 65, dy + 72, 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(dx + 78, dy + 85);
    ctx.lineTo(dx + 90, dy + 97);
    ctx.stroke();
  }

  // Document text lines
  const lines = [
    { x: 122, y: 44, w: 138, h: 12 },
    { x: 122, y: 72, w: 112, h: 12 },
    { x: 122, y: 100, w: 88, h: 10 },
    { x: 28, y: 156, w: 232, h: 12 },
    { x: 28, y: 186, w: 196, h: 12 },
  ];
  ctx.fillStyle = '#e2edf9';
  for (const l of lines) {
    roundRect(ctx, dx + l.x, dy + l.y, l.w, l.h, 6);
    ctx.fill();
  }

  if (variant === 'compress') {
    // Before (red) -> After (blue) compression bars
    roundRect(ctx, dx + 28, dy + 234, 232, 22, 11);
    ctx.fillStyle = '#fecaca';
    ctx.fill();
    roundRect(ctx, dx + 28, dy + 234, 212, 22, 11);
    ctx.fillStyle = '#ef4444';
    ctx.fill();

    roundRect(ctx, dx + 28, dy + 280, 232, 22, 11);
    ctx.fillStyle = '#dbeafe';
    ctx.fill();
    roundRect(ctx, dx + 28, dy + 280, 74, 22, 11);
    ctx.fillStyle = '#155ec2';
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 20px WorkSansOG, sans-serif';
    ctx.fillText('8.4 MB -> < 1 MB', dx + 28, dy + 346);
  } else {
    // Permanent black-out bar + subtle lines
    roundRect(ctx, dx + 28, dy + 228, 224, 34, 8);
    ctx.fillStyle = variant === 'check' ? '#bfdbfe' : '#0f172a';
    ctx.fill();
    if (variant === 'check') {
      ctx.strokeStyle = '#155ec2';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 18px monospace';
      ctx.fillText('4829-7710-9012', dx + 42, dy + 252);
    }

    roundRect(ctx, dx + 28, dy + 284, 184, 12, 6);
    ctx.fillStyle = '#e2edf9';
    ctx.fill();
    roundRect(ctx, dx + 28, dy + 312, 146, 12, 6);
    ctx.fill();
  }

  // Diagonal cross-line rails on watermark / guide / default cards
  if (variant === 'watermark' || variant === 'guide' || variant === 'redact') {
    ctx.save();
    roundRect(ctx, dx, dy, dw, dh, 24);
    ctx.clip();

    const railColor = variant === 'redact' ? '#059669' : '#155ec2';
    ctx.strokeStyle = railColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(dx - 20, dy + 190);
    ctx.lineTo(dx + dw + 20, dy + 8);
    ctx.moveTo(dx - 20, dy + 266);
    ctx.lineTo(dx + dw + 20, dy + 84);
    ctx.stroke();

    ctx.translate(dx + dw / 2, dy + 137);
    ctx.rotate(-0.56);
    ctx.fillStyle = railColor;
    ctx.font = '700 18px SoraOG, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      variant === 'redact' ? 'PIXELS ONLY' : variant === 'guide' ? 'LOCAL RAM GUIDE' : 'VERIFICATION ONLY',
      0,
      6
    );
    ctx.restore();
  }
}

/**
 * @typedef {'watermark' | 'redact' | 'compress' | 'check' | 'guide'} OgCardVariant
 */

/**
 * @typedef {object} OgCardInput
 * @property {string} badge
 * @property {string} title
 * @property {string} subtitle
 * @property {string[]} chips
 * @property {OgCardVariant} variant
 */

/**
 * Renders a 1200x630 ReadyDoc Open Graph PNG matching public/og-card.png.
 * @param {OgCardInput} input
 * @returns {Buffer}
 */
export function renderOgCardPng(input) {
  ensureFonts();
  const width = 1200;
  const height = 630;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // Backdrop
  ctx.fillStyle = '#eef5ff';
  ctx.fillRect(0, 0, width, height);

  // Dot grid
  ctx.fillStyle = '#bfd8fb';
  for (let y = 20; y < height; y += 30) {
    for (let x = 20; x < width; x += 30) {
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Offset blue accent card underneath
  roundRect(ctx, 48, 56, 1104, 534, 30);
  ctx.fillStyle = '#3898ff';
  ctx.fill();

  // Main white card
  roundRect(ctx, 48, 44, 1104, 534, 30);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#0f172a';
  ctx.stroke();

  // Top pill badge
  const badgeText = `READYDOC.DEV · ${input.badge.toUpperCase()}`.slice(0, 38);
  ctx.font = '700 18px SoraOG, sans-serif';
  const badgeW = Math.min(640, Math.ceil(ctx.measureText(badgeText).width) + 40);
  roundRect(ctx, 108, 108, badgeW, 44, 22);
  ctx.fillStyle = '#55abff';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#0f172a';
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.fillText(badgeText, 128, 136);

  // Headline (Sora 700, wrapped up to 3 lines)
  const cleanTitle = input.title.replace(/\s+[—–-]\s+ReadyDoc$/i, '').trim();
  const titleFontSize = cleanTitle.length > 42 ? 44 : 52;
  ctx.font = `700 ${titleFontSize}px SoraOG, sans-serif`;
  ctx.fillStyle = '#0f172a';
  const titleLines = wrapText(ctx, cleanTitle, 650, 3);
  let y = 224;
  const lineH = titleFontSize + 12;
  for (const line of titleLines) {
    ctx.fillText(line, 108, y);
    y += lineH;
  }

  // Subtitle (Work Sans, wrapped up to 2 lines)
  ctx.font = '500 24px WorkSansOG, sans-serif';
  ctx.fillStyle = '#334155';
  const subLines = wrapText(ctx, input.subtitle, 650, 2);
  y += 10;
  for (const line of subLines) {
    ctx.fillText(line, 108, y);
    y += 34;
  }

  // Feature chips at bottom-left
  ctx.font = '700 18px WorkSansOG, sans-serif';
  let chipX = 108;
  const chipY = 472;
  for (const rawChip of input.chips.slice(0, 3)) {
    const chip = rawChip.trim();
    const cw = Math.ceil(ctx.measureText(chip).width) + 34;
    if (chipX + cw > 770) break;
    roundRect(ctx, chipX, chipY, cw, 44, 22);
    ctx.fillStyle = '#f5f9ff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#bdd8fc';
    ctx.stroke();
    ctx.fillStyle = '#155ec2';
    ctx.fillText(chip, chipX + 17, chipY + 28);
    chipX += cw + 12;
  }

  // Right-side stylized document visual
  drawIllustration(ctx, input.variant);

  return canvas.toBuffer('image/png');
}
