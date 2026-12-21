import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  inspectDocumentFile,
  READYDOC_PRESETS,
  redactPdfFile,
  resolveSafePath,
  watermarkPdfFile,
} from '../packages/mcp-local/src/core';

describe('Local stdio MCP package (@readydoc/mcp)', () => {
  it('lists ReadyDoc presets and enforces root directory containment', () => {
    expect(READYDOC_PRESETS.length).toBeGreaterThanOrEqual(4);
    expect(() => resolveSafePath('../../secret.pdf', '/tmp/readydoc-work')).toThrow(/Access denied/);
    expect(() => resolveSafePath('../readydoc-work-evil/x.pdf', '/tmp/readydoc-work')).toThrow(
      /Access denied/
    );
    expect(() => resolveSafePath('..', '/tmp/readydoc-work')).toThrow(/Access denied/);
    expect(() => resolveSafePath('/etc/passwd', '/tmp/readydoc-work')).toThrow(/Access denied/);
    expect(resolveSafePath('..notes.pdf', '/tmp/readydoc-work')).toBe(
      resolve('/tmp/readydoc-work', '..notes.pdf')
    );
    if (process.platform === 'win32') {
      expect(() => resolveSafePath('D:\\secret.pdf', 'C:\\tmp\\readydoc-work')).toThrow(
        /Access denied/
      );
    }
  });

  it('blocks symlink and junction escapes and rejects non-regular files', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'readydoc-mcp-sec-'));
    try {
      const workDir = join(parent, 'work');
      const outsideDir = join(parent, 'outside');
      await mkdir(workDir, { recursive: true });
      await mkdir(outsideDir, { recursive: true });
      await writeFile(join(outsideDir, 'secret.pdf'), 'secret');

      const linkPath = join(workDir, 'escape-dir');
      await symlink(outsideDir, linkPath, process.platform === 'win32' ? 'junction' : 'dir');

      expect(() => resolveSafePath('escape-dir/secret.pdf', workDir)).toThrow(/Access denied/);
      expect(() => resolveSafePath('escape-dir/new-out.pdf', workDir)).toThrow(/Access denied/);

      const subdir = join(workDir, 'subdir');
      await mkdir(subdir, { recursive: true });
      await expect(inspectDocumentFile('subdir', workDir)).rejects.toThrow(/Not a regular file/);
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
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
