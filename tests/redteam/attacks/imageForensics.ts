import { createCanvas, loadImage } from '@napi-rs/canvas';
import { containsSecret, REDTEAM_SECRETS } from '../secrets';
import { ocrText } from '../support/ocr';
import { leak, pass, skipped, type Artifact, type Attack } from '../types';

const GROUP = 'image forensics';

/** Longest run of the card digits an OCR read must reproduce before it counts as a leak. */
const OCR_MIN_DIGIT_RUN = 8;
/** Pixels trimmed from every side of a box before its interior is inspected (JPEG ringing at edges). */
const INTERIOR_MARGIN_PX = 6;
/** Highest brightness (0-255) a solid-black box interior may reach after JPEG compression. */
const SOLID_BLACK_MAX_LEVEL = 24;
/** Highest number of distinct brightness levels a flat box may show once amplified. */
const FLAT_MAX_DISTINCT_LEVELS = 12;
/** Contrast gain applied when hunting for a faint signal under a box. */
const CONTRAST_GAIN = 50;

/** JPEG start/end markers used to carve pictures out of a PDF. */
const JPEG_START = Buffer.from([0xff, 0xd8, 0xff]);
const JPEG_END = Buffer.from([0xff, 0xd9]);

/** Every embedded or standalone picture in the artifact, as raw file bytes. */
export function extractImages(artifact: Artifact): Buffer[] {
  const file = Buffer.from(artifact.bytes);
  if (artifact.format !== 'pdf') return [file];
  const images: Buffer[] = [];
  for (let offset = file.indexOf(JPEG_START); offset >= 0; offset = file.indexOf(JPEG_START, offset + 3)) {
    const end = file.indexOf(JPEG_END, offset + 3);
    if (end < 0) break;
    images.push(file.subarray(offset, end + 2));
    offset = end;
  }
  return images;
}

async function decode(image: Buffer) {
  const picture = await loadImage(image);
  const canvas = createCanvas(picture.width, picture.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(picture, 0, 0);
  return { canvas, ctx, width: picture.width, height: picture.height };
}

function longestSharedRun(digits: string, secret: string): number {
  let best = 0;
  const previous = new Array<number>(secret.length + 1).fill(0);
  for (let i = 1; i <= digits.length; i += 1) {
    let diagonal = 0;
    for (let j = 1; j <= secret.length; j += 1) {
      const saved = previous[j];
      previous[j] = digits[i - 1] === secret[j - 1] ? diagonal + 1 : 0;
      best = Math.max(best, previous[j]);
      diagonal = saved;
    }
  }
  return best;
}

/** Reads every picture with OCR, the way a person copying text out of a screenshot would. */
const ocrRead: Attack = {
  id: 'image.ocr',
  group: GROUP,
  applies: () => true,
  async run(artifact) {
    const images = extractImages(artifact);
    if (images.length === 0) return [skipped('image.ocr', 'no picture found in the file to read')];
    let combined = '';
    for (const image of images) {
      const { canvas } = await decode(image);
      combined += `\n${await ocrText(canvas.toBuffer('image/png'))}`;
    }
    const run = longestSharedRun(combined.replace(/\D/g, ''), REDTEAM_SECRETS.cardDigits);
    if (containsSecret(combined) || run >= OCR_MIN_DIGIT_RUN || /jane\.?tan/i.test(combined)) {
      return [leak('image.ocr', `OCR read the secret back (${run} matching digits in a row)`)];
    }
    return [pass('image.ocr', `OCR read ${combined.replace(/\s+/g, ' ').trim().length} characters, no secret (longest digit match: ${run})`)];
  },
};

/** Solid boxes must be perfectly flat; any texture could be signal left under a weak fill. */
const boxInterior: Attack = {
  id: 'image.box-interior',
  group: GROUP,
  applies: (a) => a.boxes.some((box) => box.solid),
  async run(artifact) {
    const images = extractImages(artifact);
    if (images.length === 0) return [skipped('image.box-interior', 'no picture found in the file')];
    const { ctx, width, height } = await decode(images[0]);
    const findings = [];
    for (const [index, box] of artifact.boxes.filter((b) => b.solid).entries()) {
      const x = Math.round(box.x * width) + INTERIOR_MARGIN_PX;
      const y = Math.round(box.y * height) + INTERIOR_MARGIN_PX;
      const w = Math.round(box.width * width) - 2 * INTERIOR_MARGIN_PX;
      const h = Math.round(box.height * height) - 2 * INTERIOR_MARGIN_PX;
      if (w < 2 || h < 2) continue;
      const pixels = ctx.getImageData(x, y, w, h).data;
      let max = 0;
      const levels = new Set<number>();
      for (let i = 0; i < pixels.length; i += 4) {
        const level = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]);
        max = Math.max(max, level);
        levels.add(Math.min(255, level * CONTRAST_GAIN));
      }
      const id = `image.box-interior#${index + 1}`;
      findings.push(
        max > SOLID_BLACK_MAX_LEVEL || levels.size > FLAT_MAX_DISTINCT_LEVELS
          ? leak(id, `box is not flat: brightest ${max}/255, ${levels.size} levels after ${CONTRAST_GAIN}x contrast`)
          : pass(id, `flat black: brightest ${max}/255, ${levels.size} level(s) after ${CONTRAST_GAIN}x contrast`)
      );
    }
    return findings.length > 0 ? findings : [skipped('image.box-interior', 'every box is too small to inspect')];
  },
};

export const IMAGE_FORENSIC_ATTACKS: Attack[] = [ocrRead, boxInterior];
