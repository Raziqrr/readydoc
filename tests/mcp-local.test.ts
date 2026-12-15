import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  READYDOC_PRESETS,
  redactPdfFile,
  resolveSafePath,
  watermarkPdfFile,
} from '../packages/mcp-local/src/core';

describe('Local stdio MCP package (@readydoc/mcp)', () => {
  it('lists ReadyDoc presets and blocks path traversal', () => {
    expect(READYDOC_PRESETS.length).toBeGreaterThanOrEqual(4);
    expect(() => resolveSafePath('../../secret.pdf', '/tmp/readydoc-work')).toThrow(/Access denied/);
  });

  it('watermarks and redacts a local PDF without network calls', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'readydoc-mcp-'));
    try {
      const pdf = await PDFDocument.create();
      pdf.addPage([600, 800]);
      const inputPath = join(dir, 'sample.pdf');
      await writeFile(inputPath, await pdf.save());

      const stamped = await watermarkPdfFile({
        inputPath: 'sample.pdf',
        style: 'palang',
        text: 'FOR TENANCY ONLY',
        recipient: 'Landlord',
        dateText: '15 Dec 2026',
        rootDir: dir,
      });
      expect(stamped.pagesStamped).toBe(1);
      const stampedBytes = await readFile(stamped.outputPath);
      expect(new TextDecoder().decode(stampedBytes.subarray(0, 5))).toBe('%PDF-');

      const redacted = await redactPdfFile({
        inputPath: 'sample.readydoc.pdf',
        pageNumber: 1,
        boxes: [{ x: 0.2, y: 0.2, width: 0.3, height: 0.1, color: 'black' }],
        rootDir: dir,
      });
      expect(redacted.boxesApplied).toBe(1);
      expect(redacted.bytes).toBeGreaterThan(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
