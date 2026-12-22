import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { containsSecret } from '../secrets';
import { hasCommand, pythonCommand, pythonEnv, runCommand } from '../support/tools';
import { legacyPdfJsLoader } from '../support/env';
import { leak, pass, skipped, type Attack, type Finding } from '../types';

const GROUP = 'text extractors';

function verdictFor(id: string, text: string, how: string): Finding {
  return containsSecret(text) ? leak(id, `${how} returned the secret`) : pass(id, `${how} found no secret`);
}

/** pdf.js: the engine behind Firefox and the app's own scanner, including annotation and form text. */
const pdfJs: Attack = {
  id: 'extract.pdfjs',
  group: GROUP,
  applies: (a) => a.format === 'pdf',
  async run(artifact) {
    const pdfjs = await legacyPdfJsLoader();
    const task = pdfjs.getDocument({ data: artifact.bytes.slice(), verbosity: 0 });
    try {
      const doc = await task.promise;
      const parts: string[] = [];
      for (let n = 1; n <= doc.numPages; n += 1) {
        const page = await doc.getPage(n);
        const content = await page.getTextContent({ includeMarkedContent: true });
        parts.push(...content.items.map((item) => ('str' in item ? item.str : '')));
        for (const annot of (await page.getAnnotations()) as Array<{ contents?: string; fieldValue?: unknown }>) {
          parts.push(String(annot.contents ?? ''), String(annot.fieldValue ?? ''));
        }
      }
      return [verdictFor('extract.pdfjs', parts.join(' '), 'pdf.js text + annotations')];
    } finally {
      await task.destroy();
    }
  },
};

/** The extractors typical Node services use. */
const unpdf: Attack = {
  id: 'extract.unpdf',
  group: GROUP,
  applies: (a) => a.format === 'pdf',
  async run(artifact) {
    try {
      const { extractText, getDocumentProxy } = await import('unpdf');
      const doc = await getDocumentProxy(new Uint8Array(artifact.bytes));
      const { text } = await extractText(doc, { mergePages: true });
      return [verdictFor('extract.unpdf', text, 'unpdf')];
    } catch (error) {
      return [skipped('extract.unpdf', `unpdf could not run: ${String(error).slice(0, 100)}`)];
    }
  },
};

const pdf2json: Attack = {
  id: 'extract.pdf2json',
  group: GROUP,
  applies: (a) => a.format === 'pdf',
  async run(artifact) {
    try {
      const { default: PDFParser } = await import('pdf2json');
      const text = await new Promise<string>((resolve, reject) => {
        const parser = new PDFParser(null, true);
        parser.on('pdfParser_dataError', (error: unknown) => reject(error));
        parser.on('pdfParser_dataReady', () => resolve(parser.getRawTextContent()));
        parser.parseBuffer(Buffer.from(artifact.bytes));
      });
      return [verdictFor('extract.pdf2json', text, 'pdf2json')];
    } catch (error) {
      return [skipped('extract.pdf2json', `pdf2json could not run: ${String(error).slice(0, 100)}`)];
    }
  },
};

/** One Python process, ten independent libraries (see python/extract_text.py). */
const pythonBridge: Attack = {
  id: 'extract.python',
  group: GROUP,
  applies: (a) => a.format === 'pdf',
  async run(artifact) {
    const script = join(process.cwd(), 'tests', 'redteam', 'python', 'extract_text.py');
    const python = pythonCommand();
    if (!hasCommand(python, ['-c', 'pass'])) return [skipped('extract.python', 'python is not installed')];
    const run = runCommand(python, [script, artifact.path], 120_000, pythonEnv());
    if (run.status !== 0) return [skipped('extract.python', `bridge failed: ${run.stderr.slice(0, 120)}`)];
    const report = JSON.parse(run.stdout) as Record<string, { status: string; text: string; reason?: string }>;
    return Object.entries(report).map(([name, result]) => {
      const id = `extract.${name}`;
      if (result.status === 'skipped') return skipped(id, result.reason ?? 'not installed');
      if (result.status === 'error') return pass(id, `${name} could not parse the file (${result.reason})`);
      return verdictFor(id, result.text, name);
    });
  },
};

function cliAttack(id: string, command: string, probeArgs: string[], args: (file: string) => string[]): Attack {
  return {
    id,
    group: GROUP,
    applies: (a) => a.format === 'pdf',
    async run(artifact) {
      if (!hasCommand(command, probeArgs)) return [skipped(id, `${command} is not installed`)];
      const result = runCommand(command, args(artifact.path));
      return [verdictFor(id, `${result.stdout}\n${result.stderr}`, command)];
    },
  };
}

/** Command-line tools an investigator would reach for; missing ones are reported as skipped. */
const cliExtractors: Attack[] = [
  cliAttack('extract.pdftotext-raw', 'pdftotext', ['-v'], (f) => ['-raw', f, '-']),
  cliAttack('extract.pdftotext-layout', 'pdftotext', ['-v'], (f) => ['-layout', f, '-']),
  cliAttack('extract.pdftotext-bbox', 'pdftotext', ['-v'], (f) => ['-bbox-layout', f, '-']),
  cliAttack('extract.mutool-text', 'mutool', ['-v'], (f) => ['draw', '-F', 'txt', '-o', '-', f]),
  cliAttack('extract.ghostscript-txtwrite', 'gs', ['-v'], (f) => ['-q', '-dNOPAUSE', '-dBATCH', '-sDEVICE=txtwrite', '-sOutputFile=-', f]),
  cliAttack('extract.qpdf-qdf', 'qpdf', ['--version'], (f) => ['--qdf', '--object-streams=disable', f, '-']),
];

/** Writes the artifact to disk so command-line tools can open it. */
export function writeArtifactFile(directory: string, name: string, bytes: Uint8Array): string {
  const path = join(directory, name);
  writeFileSync(path, bytes);
  return path;
}

export const TEXT_EXTRACTOR_ATTACKS: Attack[] = [pdfJs, unpdf, pdf2json, pythonBridge, ...cliExtractors];
