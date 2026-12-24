import { afterAll, describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { PDFDocument, setTextRenderingMode, StandardFonts } from 'pdf-lib';
import { evaluatePreExport, PRE_EXPORT_FINDING } from '../../src/lib/preExportCheck';
import { IMAGE_FORENSIC_ATTACKS } from './attacks/imageForensics';
import { IMAGE_METADATA_ATTACKS } from './attacks/imageMetadata';
import { PASSWORD_ATTACKS } from './attacks/password';
import { STRUCTURE_ATTACKS } from './attacks/structure';
import { TEXT_EXTRACTOR_ATTACKS } from './attacks/textExtractors';
import { detects, EVASION_CASES } from './attacks/detectionEvasion';
import { recoverSecretDigits } from './attacks/weakModes';
import { CARRIERS } from './fixtures/carriers';
import { exportThroughApp, inkLeftUncovered, pageFor, redactAndExport, scanPage } from './pipeline';
import { blockingLeaks, formatReport, runAttacks, writeReport, type ScenarioResult } from './runner';
import { REDTEAM_SECRETS } from './secrets';
import { ocrText, shutdownOcr } from './support/ocr';
import { extractImages } from './attacks/imageForensics';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { leak, pass } from './types';

const REPORT_PATH = join('artifacts', 'redteam-report.json');
const results: ScenarioResult[] = [];

/** Everything an investigator can run against an exported PDF. */
const PDF_ATTACKS = [...TEXT_EXTRACTOR_ATTACKS, ...STRUCTURE_ATTACKS, ...IMAGE_FORENSIC_ATTACKS];

/** Digit accuracy a blind guesser reaches on 9 digits; solid fills must stay near it. */
const CHANCE_DIGIT_PCT = 10;
const SOLID_FILL_MAX_DIGIT_PCT = 30;
/** Pixelate at the slider minimum on heading-size text is shown to be recoverable, which is why the check flags it. */
const WEAK_DEMO_MIN_DIGIT_PCT = 60;
const RECOVERY_TRIALS = 8;

afterAll(async () => {
  console.log(`\n${formatReport(results)}\n`);
  writeReport(REPORT_PATH, results);
  await shutdownOcr();
});

describe('harness sensitivity (canary)', () => {
  it('can read the secret from an UNREDACTED export, so a clean result elsewhere means something', async () => {
    const carrier = CARRIERS.find((c) => c.id === 'page-text')!;
    const bytes = await carrier.build(true);
    const page = pageFor(bytes);
    const artifact = await exportThroughApp(page, [], 'canary-unredacted');
    const findings = await runAttacks(
      [...IMAGE_FORENSIC_ATTACKS.filter((a) => a.id === 'image.ocr'), ...STRUCTURE_ATTACKS.filter((a) => a.id === 'structure.audit')],
      artifact
    );
    const ocr = findings.find((f) => f.attack === 'image.ocr');
    expect(ocr?.verdict, `OCR must see the secret in an unredacted export: ${ocr?.detail}`).toBe('leak');
    results.push({ scenario: 'CANARY: unredacted export is readable by OCR', expectation: 'known-limit', findings });
  });
});

describe('carriers: where a secret can hide', () => {
  for (const carrier of CARRIERS) {
    it(`${carrier.name} [${carrier.expectation}]`, async () => {
      const [withSecret, withoutSecret] = await Promise.all([carrier.build(true), carrier.build(false)]);
      const run = await redactAndExport(withSecret, carrier.id);
      const findings = await runAttacks(PDF_ATTACKS, run.artifact);
      findings.push(await inkLeftUncovered(withSecret, withoutSecret, run.boxes));
      const result: ScenarioResult = { scenario: carrier.name, expectation: carrier.expectation, findings };
      results.push(result);

      const leaks = blockingLeaks(result);
      expect(leaks.map((f) => `${f.attack}: ${f.detail}`)).toEqual([]);
      if (carrier.expectation === 'known-limit') {
        // Recorded, not failed. If this ever stops leaking, change the carrier to "clean".
        console.log(`[known limit] ${carrier.name}: ${carrier.note}`);
      }
    });
  }
});

describe('scanner evasion', () => {
  it('detects every look-alike formatting the scanner claims to handle', () => {
    const findings = EVASION_CASES.map((testCase) => {
      const found = detects(testCase);
      const id = `detect.${testCase.name}`;
      if (testCase.expectation === 'detected') return found ? pass(id, 'found') : leak(id, 'missed: a reader would still see it');
      return found ? pass(id, 'now detected: promote to "detected"') : leak(id, testCase.note ?? 'documented gap');
    });
    results.push({
      scenario: 'Scanner evasion: look-alike digits, spacing, obfuscated emails',
      expectation: 'clean',
      findings: findings.filter((f) => !EVASION_CASES.find((c) => `detect.${c.name}` === f.attack && c.expectation === 'known-limit')),
    });
    results.push({
      scenario: 'Scanner evasion: documented gaps (names, addresses, dates, typos)',
      expectation: 'known-limit',
      findings: findings.filter((f) => EVASION_CASES.find((c) => `detect.${c.name}` === f.attack && c.expectation === 'known-limit')),
    });
    const missed = EVASION_CASES.filter((c) => c.expectation === 'detected' && !detects(c)).map((c) => c.name);
    expect(missed).toEqual([]);
  });
});

describe('weak redaction modes', () => {
  it('solid black gives a guessing attacker nothing beyond chance', () => {
    const result = recoverSecretDigits({ mode: 'solid-black', fontPx: 84, trials: RECOVERY_TRIALS, seed: 11 });
    results.push({
      scenario: `Solid black (84 px text): attacker recovers ${result.digitPct}% of digits (chance ${CHANCE_DIGIT_PCT}%)`,
      expectation: 'clean',
      findings: [result.digitPct <= SOLID_FILL_MAX_DIGIT_PCT ? pass('weak.solid-black', `${result.digitPct}%`) : leak('weak.solid-black', `${result.digitPct}%`)],
    });
    expect(result.digitPct).toBeLessThanOrEqual(SOLID_FILL_MAX_DIGIT_PCT);
  });

  it('Pixelate at the slider minimum on heading-size text is recoverable (why the check flags it)', () => {
    const result = recoverSecretDigits({ mode: 'pixelate', variant: 'mosaic', slider: 8, fontPx: 84, trials: RECOVERY_TRIALS, seed: 23 });
    results.push({
      scenario: `Pixelate, slider 8, 84 px text: attacker recovers ${result.digitPct}% of digits, ${result.exactPct}% fully`,
      expectation: 'known-limit',
      findings: [leak('weak.pixelate-min', `${result.digitPct}% of digits, ${result.exactPct}% of numbers fully`)],
    });
    expect(result.digitPct).toBeGreaterThanOrEqual(WEAK_DEMO_MIN_DIGIT_PCT);
  });
});

describe('export format variants', () => {
  for (const format of ['jpg', 'png'] as const) {
    it(`${format.toUpperCase()} export holds pixels only and reads clean`, async () => {
      const carrier = CARRIERS.find((c) => c.id === 'multi-secret-line')!;
      const run = await redactAndExport(await carrier.build(true), `format-${format}`, { format });
      const findings = await runAttacks([...IMAGE_METADATA_ATTACKS, ...STRUCTURE_ATTACKS.filter((a) => a.id === 'structure.raw-bytes'), ...IMAGE_FORENSIC_ATTACKS], run.artifact);
      const result: ScenarioResult = { scenario: `${format.toUpperCase()} export of a multi-secret line`, expectation: 'clean', findings };
      results.push(result);
      expect(blockingLeaks(result).map((f) => `${f.attack}: ${f.detail}`)).toEqual([]);
    });
  }
});

describe('password-protected export', () => {
  it('is opened only by the right password, by independent software', async () => {
    const carrier = CARRIERS.find((c) => c.id === 'page-text')!;
    const password = 'Correct-Horse-9!';
    const run = await redactAndExport(await carrier.build(true), 'encrypted', { password });
    const findings = await runAttacks(PASSWORD_ATTACKS, run.artifact);
    const result: ScenarioResult = { scenario: 'AES-256 export: no password, wrong passwords, interop', expectation: 'clean', findings };
    results.push(result);
    expect(blockingLeaks(result).map((f) => `${f.attack}: ${f.detail}`)).toEqual([]);
  });
});

describe('edge strips beside boxes', () => {
  it('shows no readable glyph fragments right next to an automatic box', async () => {
    const carrier = CARRIERS.find((c) => c.id === 'narrow-glyphs-before')!;
    const run = await redactAndExport(await carrier.build(true), 'edge-strips');
    expect(run.boxes.length).toBeGreaterThan(0);

    const [image] = extractImages(run.artifact);
    const picture = await loadImage(image);
    const findings = [];
    for (const [index, box] of run.boxes.entries()) {
      const stripWidth = Math.round(box.height * picture.height * 1.2);
      for (const side of ['left', 'right'] as const) {
        const x = side === 'left' ? Math.round(box.x * picture.width) - stripWidth : Math.round((box.x + box.width) * picture.width);
        const strip = createCanvas(stripWidth, Math.round(box.height * picture.height));
        strip.getContext('2d').drawImage(picture, x, Math.round(box.y * picture.height), stripWidth, strip.height, 0, 0, stripWidth, strip.height);
        const text = await ocrText(strip.toBuffer('image/png'));
        const readable = /\d{2,}/.test(text) || text.toLowerCase().includes(REDTEAM_SECRETS.email.slice(0, 4));
        findings.push(
          readable
            ? leak(`image.edge-strip#${index + 1}.${side}`, `OCR read "${text.trim().slice(0, 20)}" right beside the box`)
            : pass(`image.edge-strip#${index + 1}.${side}`, 'nothing readable beside the box')
        );
      }
    }
    const result: ScenarioResult = { scenario: 'Edge strips beside automatic boxes (narrow-glyph line)', expectation: 'clean', findings };
    results.push(result);
    expect(blockingLeaks(result).map((f) => `${f.attack}: ${f.detail}`)).toEqual([]);
  });
});

describe('pre-export check sees what the attacks see', () => {
  it('scan of a two-page-style PDF finds the secret the exporter would otherwise print', async () => {
    const pdf = await PDFDocument.create({ updateMetadata: false });
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    pdf.addPage([612, 792]).drawText(`Card ${REDTEAM_SECRETS.card}`, { x: 50, y: 600, size: 14, font });
    const page = pageFor(new Uint8Array(await pdf.save()));
    const scan = await scanPage(page);
    expect(scan.matches.some((m) => m.category === 'card')).toBe(true);
  });

  it('shifted hidden OCR layer (8 pt and 16 pt): leaves no digit uncovered silently', async () => {
    const buildScan = async (shiftPt: number, withSecret: boolean) => {
      const pdf = await PDFDocument.create({ updateMetadata: false });
      const font = await pdf.embedFont(StandardFonts.Helvetica);
      const pdfPage = pdf.addPage([612, 792]);
      const pngCanvas = createCanvas(480, 64);
      const ctx = pngCanvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, pngCanvas.width, pngCanvas.height);
      ctx.fillStyle = '#000';
      ctx.font = '40px Arial';
      ctx.fillText(`Card: ${withSecret ? REDTEAM_SECRETS.card : ''}`, 6, 48);
      const img = await pdf.embedPng(pngCanvas.toBuffer('image/png'));
      pdfPage.drawImage(img, { x: 50, y: 570, width: img.width / 2.5, height: img.height / 2.5 });
      pdfPage.pushOperators(setTextRenderingMode(3));
      pdfPage.drawText(`Card: ${withSecret ? REDTEAM_SECRETS.card : ''}`, {
        x: 52.4 + shiftPt,
        y: 576.4,
        size: 16,
        font,
      });
      pdfPage.pushOperators(setTextRenderingMode(0));
      return new Uint8Array(await pdf.save());
    };

    const [with8, without8] = await Promise.all([buildScan(8, true), buildScan(8, false)]);
    const run8 = await redactAndExport(with8, 'ocr-shift-8pt');
    const ink8 = await inkLeftUncovered(with8, without8, run8.boxes);
    expect(ink8.verdict, ink8.detail).toBe('pass');
    const rep8 = evaluatePreExport({
      pages: [{ ...run8.page, redactions: run8.boxes }],
      scansByPage: { [run8.page.id]: run8.scan },
      ignoredIds: new Set(),
    });
    expect(rep8.findings.some((f) => f.kind === PRE_EXPORT_FINDING.HIDDEN_TEXT_ON_SCAN)).toBe(true);

    const with16 = await buildScan(16, true);
    const run16 = await redactAndExport(with16, 'ocr-shift-16pt');
    const rep16 = evaluatePreExport({
      pages: [{ ...run16.page, redactions: run16.boxes }],
      scansByPage: { [run16.page.id]: run16.scan },
      ignoredIds: new Set(),
    });
    expect(rep16.findings.some((f) => f.kind === PRE_EXPORT_FINDING.HIDDEN_TEXT_ON_SCAN)).toBe(true);
  });
});
