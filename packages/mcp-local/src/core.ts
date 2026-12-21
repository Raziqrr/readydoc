import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

export interface PresetSummary {
  id: string;
  name: string;
  styles: string[];
  description: string;
}

export const READYDOC_PRESETS: PresetSummary[] = [
  {
    id: 'kyc-dual',
    name: 'KYC Anti-Crop Combo',
    styles: ['tiled', 'palang'],
    description: 'Full-page tiled diagonal grid plus corner Palang // rails.',
  },
  {
    id: 'palang-classic',
    name: 'Classic Palang //',
    styles: ['palang'],
    description: 'Two parallel diagonal lines with purpose, recipient, and date.',
  },
  {
    id: 'rental-pack',
    name: 'Rental / Tenancy Pack',
    styles: ['tiled', 'stamp'],
    description: 'Repeating tenancy grid plus footer metadata stamp.',
  },
  {
    id: 'bank-loan',
    name: 'Bank / Loan Submission',
    styles: ['diagonal'],
    description: 'Bold single diagonal banner for statements and payslips.',
  },
];

function isWithinBase(base: string, candidate: string): boolean {
  const rel = relative(base, candidate);
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

export function resolveSafePath(targetPath: string, rootDir: string = process.cwd()): string {
  const base = resolve(rootDir);
  const candidate = resolve(base, targetPath);
  if (!isWithinBase(base, candidate)) {
    throw new Error(`Access denied outside working directory: ${targetPath}`);
  }

  // Enforce symlink/junction containment (CWE-59) when rootDir exists on disk.
  if (existsSync(base)) {
    const realBase = realpathSync(base);
    const candidateLstat = lstatSync(candidate, { throwIfNoEntry: false });
    if (candidateLstat?.isSymbolicLink() && !existsSync(candidate)) {
      throw new Error(`Access denied outside working directory: ${targetPath}`);
    }
    if (existsSync(candidate)) {
      const realCandidate = realpathSync(candidate);
      if (!isWithinBase(realBase, realCandidate)) {
        throw new Error(`Access denied outside working directory: ${targetPath}`);
      }
    } else {
      let probe = dirname(candidate);
      while (true) {
        const probeLstat = lstatSync(probe, { throwIfNoEntry: false });
        if (probeLstat?.isSymbolicLink() && !existsSync(probe)) {
          throw new Error(`Access denied outside working directory: ${targetPath}`);
        }
        if (existsSync(probe)) {
          const realProbe = realpathSync(probe);
          if (!isWithinBase(realBase, realProbe)) {
            throw new Error(`Access denied outside working directory: ${targetPath}`);
          }
          break;
        }
        const parent = dirname(probe);
        if (parent === probe) break;
        probe = parent;
      }
    }
  }

  return candidate;
}

export interface InspectDocumentResult {
  path: string;
  bytes: number;
  fits: {
    under500KB: boolean;
    under1MB: boolean;
    under2MB: boolean;
    under5MB: boolean;
  };
}

export async function assertRegularFile(safePath: string, displayPath: string) {
  const info = await stat(safePath);
  if (!info.isFile()) {
    throw new Error(`Not a regular file: ${displayPath}`);
  }
  return info;
}

export async function inspectDocumentFile(
  inputPath: string,
  rootDir: string = process.cwd()
): Promise<InspectDocumentResult> {
  const safePath = resolveSafePath(inputPath, rootDir);
  const info = await assertRegularFile(safePath, inputPath);
  return {
    path: safePath,
    bytes: info.size,
    fits: {
      under500KB: info.size <= 500_000,
      under1MB: info.size <= 1_000_000,
      under2MB: info.size <= 2_000_000,
      under5MB: info.size <= 5_000_000,
    },
  };
}

export function isPdfBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [0.72, 0.11, 0.11];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [r, g, b];
}

export interface WatermarkPdfParams {
  inputPath: string;
  outputPath?: string;
  style: 'palang' | 'tiled' | 'diagonal';
  text: string;
  recipient?: string;
  dateText?: string;
  colorHex?: string;
  opacity?: number;
  rootDir?: string;
}

export async function watermarkPdfFile(params: WatermarkPdfParams): Promise<{
  outputPath: string;
  pagesStamped: number;
  bytes: number;
}> {
  const root = params.rootDir ?? process.cwd();
  const safeInput = resolveSafePath(params.inputPath, root);
  const safeOutput = params.outputPath
    ? resolveSafePath(params.outputPath, root)
    : join(dirname(safeInput), `${basename(safeInput, '.pdf')}.readydoc.pdf`);

  const raw = new Uint8Array(await readFile(safeInput));
  if (!isPdfBytes(raw)) {
    throw new Error('Input file does not have a valid %PDF- header.');
  }

  const pdf = await PDFDocument.load(raw);
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [r, g, b] = hexToRgbTuple(params.colorHex ?? '#b91c1c');
  const color = rgb(r, g, b);
  const opacity = Math.min(0.9, Math.max(0.05, params.opacity ?? 0.45));

  const label = [
    params.text.trim() || 'FOR VERIFICATION ONLY',
    params.recipient ? `TO: ${params.recipient.trim()}` : '',
    params.dateText ? params.dateText.trim() : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const pages = pdf.getPages();
  for (const page of pages) {
    const { width, height } = page.getSize();
    if (params.style === 'palang') {
      const cx = width * 0.3;
      const cy = height * 0.68;
      const span = Math.hypot(width, height) * 0.45;
      page.drawLine({
        start: { x: cx - span, y: cy - span - 22 },
        end: { x: cx + span, y: cy + span - 22 },
        thickness: 2.5,
        color,
        opacity,
      });
      page.drawLine({
        start: { x: cx - span, y: cy - span + 22 },
        end: { x: cx + span, y: cy + span + 22 },
        thickness: 2.5,
        color,
        opacity,
      });
      page.drawText(label, {
        x: width * 0.14,
        y: height * 0.56,
        size: 13,
        font,
        color,
        opacity,
        rotate: degrees(45),
      });
    } else if (params.style === 'tiled') {
      for (let y = 80; y < height; y += 160) {
        for (let x = 40; x < width; x += 240) {
          page.drawText(label, {
            x,
            y,
            size: 11,
            font,
            color,
            opacity: Math.min(0.35, opacity),
            rotate: degrees(32),
          });
        }
      }
    } else {
      page.drawText(label, {
        x: width * 0.16,
        y: height * 0.32,
        size: 20,
        font,
        color,
        opacity,
        rotate: degrees(35),
      });
    }
  }

  const outBytes = await pdf.save();
  await writeFile(safeOutput, outBytes);
  return {
    outputPath: safeOutput,
    pagesStamped: pages.length,
    bytes: outBytes.byteLength,
  };
}

export interface RedactPdfParams {
  inputPath: string;
  outputPath?: string;
  pageNumber: number; // 1-based
  boxes: Array<{ x: number; y: number; width: number; height: number; color?: 'black' | 'white' }>;
  rootDir?: string;
}

export async function redactPdfFile(params: RedactPdfParams): Promise<{
  outputPath: string;
  boxesApplied: number;
  bytes: number;
}> {
  const root = params.rootDir ?? process.cwd();
  const safeInput = resolveSafePath(params.inputPath, root);
  const safeOutput = params.outputPath
    ? resolveSafePath(params.outputPath, root)
    : join(dirname(safeInput), `${basename(safeInput, '.pdf')}.redacted.pdf`);

  const raw = new Uint8Array(await readFile(safeInput));
  if (!isPdfBytes(raw)) {
    throw new Error('Input file does not have a valid %PDF- header.');
  }

  const pdf = await PDFDocument.load(raw);
  const pages = pdf.getPages();
  const idx = params.pageNumber - 1;
  if (idx < 0 || idx >= pages.length) {
    throw new Error(`Invalid pageNumber ${params.pageNumber}. Document has ${pages.length} pages.`);
  }

  const page = pages[idx];
  const { width, height } = page.getSize();
  for (const box of params.boxes) {
    const bx = Math.max(0, Math.min(1, box.x)) * width;
    const bw = Math.max(0.01, Math.min(1, box.width)) * width;
    const bh = Math.max(0.01, Math.min(1, box.height)) * height;
    // Convert top-left normalized coords to PDF bottom-left origin
    const by = height - (Math.max(0, Math.min(1, box.y)) * height + bh);
    page.drawRectangle({
      x: bx,
      y: by,
      width: bw,
      height: bh,
      color: box.color === 'white' ? rgb(1, 1, 1) : rgb(0, 0, 0),
    });
  }

  const outBytes = await pdf.save();
  await writeFile(safeOutput, outBytes);
  return {
    outputPath: safeOutput,
    boxesApplied: params.boxes.length,
    bytes: outBytes.byteLength,
  };
}
