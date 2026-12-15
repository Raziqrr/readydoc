import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

const root = process.cwd();
const candidates = [
  join(root, 'node_modules', 'pdfjs-dist', 'build', 'pdf.worker.min.mjs'),
  join(root, 'node_modules', 'pdfjs-dist', 'legacy', 'build', 'pdf.worker.min.mjs'),
];
const target = join(root, 'public', 'pdf.worker.min.mjs');

const source = candidates.find((p) => existsSync(p));
if (!source) {
  console.warn('Warning: pdf.worker.min.mjs not found yet in node_modules/pdfjs-dist.');
  process.exit(0);
}

mkdirSync(dirname(target), { recursive: true });
copyFileSync(source, target);
console.log(`Copied PDF.js worker to ${target}`);
