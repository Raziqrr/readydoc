import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createWorker, type Worker } from 'tesseract.js';
import { REPO_ROOT } from './env';

let workerPromise: Promise<Worker> | null = null;

/** One shared OCR engine. Language data ships in devDependencies, so nothing is downloaded. */
function getWorker(): Promise<Worker> {
  workerPromise ??= createWorker('eng', 1, {
    langPath: join(REPO_ROOT, 'node_modules', '@tesseract.js-data', 'eng', '4.0.0_best_int'),
    gzip: true,
    cachePath: join(tmpdir(), 'readydoc-redteam-ocr'),
  });
  return workerPromise;
}

/** Text an OCR engine reads from a PNG image. */
export async function ocrText(png: Buffer): Promise<string> {
  const worker = await getWorker();
  const { data } = await worker.recognize(png);
  return data.text;
}

export async function shutdownOcr(): Promise<void> {
  if (!workerPromise) return;
  const worker = await workerPromise;
  workerPromise = null;
  await worker.terminate();
}
