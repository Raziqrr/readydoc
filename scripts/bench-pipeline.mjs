import { createServer } from 'vite';
import { existsSync, mkdirSync, readdirSync, readFileSync, appendFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createGzip } from 'node:zlib';
import { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const root = process.cwd();
const args = process.argv.slice(2);
const jsonIdx = args.indexOf('--json');
const jsonOut = jsonIdx >= 0 ? args[jsonIdx + 1] : null;
const minIndexIdx = args.indexOf('--min-index');
const minIndex = minIndexIdx >= 0 ? Number(args[minIndexIdx + 1]) : 60;

// Scanning every page for secrets must stay fast enough to run in the background on load.
// Baseline measured on a dev machine (100 text pages): ~110 ms sequential, ~80 ms concurrent.
// The gates below leave roughly 10x headroom for slow CI runners while still catching a regression.
const SCAN_BENCH_PAGES = 100;
const SCAN_MAX_P95_MS = 1000;
const SCAN_CONCURRENT_MAX_SLOWDOWN = 1.25;

// 95% two-tailed t-table for common sample counts (Tinybench / Benchmark.js style RME)
const T_CRIT_95 = {
  5: 2.571,
  8: 2.306,
  10: 2.262,
  15: 2.131,
  20: 2.093,
  30: 2.042,
};

/**
 * Complementary error function (Abramowitz & Stegun 7.1.26) for Google Lighthouse
 * log-normal CDF scoring: Score(p10) = 90, Score(median) = 50.
 */
function erfc(x) {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))
    );
  return x >= 0 ? r : 2 - r;
}

/**
 * Official Google Lighthouse log-normal CDF curve mapped 0..100.
 * Lower metric value = better (`p10` good threshold scores 90, `median` scores 50).
 */
function logNormalScore(value, p10, median) {
  if (value <= 0) return 100;
  const lnVal = Math.log(value);
  const lnMed = Math.log(median);
  const lnP10 = Math.log(p10);
  // Z-score at p10 for cumulative upper tail 0.90 is -1.28155
  const sigma = Math.abs(lnP10 - lnMed) / 1.2815515655;
  const z = (lnVal - lnMed) / Math.max(1e-9, sigma);
  const quantile = 0.5 * erfc(z / Math.SQRT2);
  return Math.round(Math.min(100, Math.max(0, quantile * 100)));
}

function summarizeSamples(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const n = sorted.length;
  const mean = sorted.reduce((s, v) => s + v, 0) / n;
  const variance = sorted.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, n - 1);
  const stddev = Math.sqrt(variance);
  const tCrit = T_CRIT_95[n] ?? 2.093;
  const rmePct = mean > 0 ? ((tCrit * (stddev / Math.sqrt(n))) / mean) * 100 : 0;
  const p50 = sorted[Math.floor((n - 1) * 0.5)];
  const p95 = sorted[Math.floor((n - 1) * 0.95)];
  return {
    samples: n,
    meanMs: Number(mean.toFixed(3)),
    p50Ms: Number(p50.toFixed(3)),
    p95Ms: Number(p95.toFixed(3)),
    opsPerSec: mean > 0 ? Number((1000 / mean).toFixed(1)) : 0,
    rmePct: Number(rmePct.toFixed(2)),
  };
}

async function measureBench(name, warmupRuns, timedRuns, fn) {
  for (let i = 0; i < warmupRuns; i += 1) {
    await fn();
  }
  const samples = [];
  for (let i = 0; i < timedRuns; i += 1) {
    const t0 = performance.now();
    await fn();
    samples.push(performance.now() - t0);
  }
  return { name, ...summarizeSamples(samples) };
}

function makeMockCanvasFactory() {
  const createCtx = () => ({
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    imageSmoothingEnabled: true,
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    stroke: () => {},
    fillRect: () => {},
    strokeRect: () => {},
    clearRect: () => {},
    fillText: () => {},
    measureText: (t) => ({ width: t.length * 8 }),
    drawImage: () => {},
  });
  return {
    create: (width, height) => ({ width, height, getContext: () => createCtx() }),
  };
}

async function measureLandingJsGzipKb() {
  const distIndex = join(root, 'dist', 'index.html');
  if (!existsSync(distIndex)) return null;
  const html = readFileSync(distIndex, 'utf8');
  let gzipBytes = 0;
  const seen = new Set();
  for (const m of html.matchAll(/(?:<script[^>]+src|component-url|renderer-url)=["']([^"']+\.(?:m?js))["']/gi)) {
    const src = m[1];
    if (!src.startsWith('/') || seen.has(src)) continue;
    seen.add(src);
    const f = join(root, 'dist', src.slice(1));
    if (!existsSync(f)) continue;
    const buf = readFileSync(f);
    let gz = 0;
    await pipeline(
      Readable.from([buf]),
      createGzip({ level: 9 }),
      new Writable({
        write(c, _e, cb) {
          gz += c.length;
          cb();
        },
      })
    );
    gzipBytes += gz;
  }
  return Number((gzipBytes / 1024).toFixed(2));
}

async function main() {
  const vite = await createServer({
    root,
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
    logLevel: 'silent',
  });

  try {
    const [compositor, compressor, exporter, verifyExport, piiScanner, fixtures] = await Promise.all([
      vite.ssrLoadModule('/src/lib/compositor.ts'),
      vite.ssrLoadModule('/src/lib/compressor.ts'),
      vite.ssrLoadModule('/src/lib/exporter.ts'),
      vite.ssrLoadModule('/src/lib/verifyExport.ts'),
      vite.ssrLoadModule('/src/lib/pii/pdfTextScanner.ts'),
      vite.ssrLoadModule('/tests/helpers/fixtures.ts'),
    ]);

    const factory = makeMockCanvasFactory();
    const legacyPdfJsLoader = () => import('pdfjs-dist/legacy/build/pdf.mjs');
    const tinyPng = fixtures.buildSyntheticPng();
    const cleanJpg = fixtures.buildSyntheticJpeg();

    const sourceCanvas1200 = factory.create(1200, 800);
    const sourceCanvas3200 = factory.create(3200, 2200);
    const sampleLayer = {
      id: 'wm-1',
      name: 'Palang',
      enabled: true,
      style: 'palang',
      text: 'FOR BANK KYC ONLY',
      recipient: 'Acme Bank',
      dateText: '18 Dec 2026',
      includeDate: true,
      fontSize: 22,
      color: '#1e3a8a',
      opacity: 0.45,
      angle: -35,
      spacing: 1.8,
      lineWidth: 2,
      bandGap: 56,
      palangSpan: 'full',
      posX: 0.5,
      posY: 0.5,
    };
    const samplePage = {
      id: 'p1',
      sourceName: 'id.jpg',
      sourceType: 'image',
      sourceBlob: new Blob([tinyPng]),
      width: 3200,
      height: 2200,
      thumbnailUrl: '',
      prep: { rotation: 90, crop: { x: 0.05, y: 0.05, width: 0.9, height: 0.9 } },
      redactions: [
        { id: 'r1', x: 0.1, y: 0.2, width: 0.3, height: 0.05, mode: 'solid-black' },
        { id: 'r2', x: 0.5, y: 0.7, width: 0.25, height: 0.06, mode: 'solid-white' },
      ],
      applyWatermark: true,
    };

    const compositor1200 = await measureBench('compositor.1200px', 5, 30, () => {
      compositor.renderPageToCanvas(sourceCanvas1200, samplePage, [sampleLayer], 1200, factory, 0, 1);
    });

    const compositor3200 = await measureBench('compositor.3200px', 5, 30, () => {
      compositor.renderPageToCanvas(sourceCanvas3200, samplePage, [sampleLayer], 3200, factory, 0, 1);
    });

    const compressorJpeg = await measureBench('compressor.jpeg_search', 5, 30, async () => {
      await compressor.compressCanvasToBudget(
        sourceCanvas3200,
        'image/jpeg',
        250_000,
        (src, scale) => factory.create(Math.round(src.width * scale), Math.round(src.height * scale)),
        async (canvas, _mime, quality) => {
          const bytes = Math.max(10_000, Math.round(canvas.width * canvas.height * 0.09 * quality));
          return new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });
        }
      );
    });

    const compressorPng = await measureBench('compressor.png_scale', 5, 20, async () => {
      await compressor.compressCanvasToBudget(
        sourceCanvas3200,
        'image/png',
        200_000,
        (src, scale) => factory.create(Math.round(src.width * scale), Math.round(src.height * scale)),
        async (canvas) => {
          const bytes = Math.max(20_000, Math.round(canvas.width * canvas.height * 0.08));
          return new Blob([new Uint8Array(bytes)], { type: 'image/png' });
        }
      );
    });

    // 10-page synthetic batch export + verification benchmark
    const origCreateImageBitmap = globalThis.createImageBitmap;
    globalThis.createImageBitmap = async () => ({ width: 1200, height: 800, close: () => {} });
    let pdfPack10p;
    try {
      const tenPages = Array.from({ length: 10 }, (_, idx) => ({
        ...samplePage,
        id: `pg-${idx}`,
        sourceName: `doc-${idx + 1}.jpg`,
        prep: { rotation: 0, crop: null },
      }));
      pdfPack10p = await measureBench('export.pdf_10p_verified', 2, 8, async () => {
        await exporter.exportDocumentPack(
          tenPages,
          [sampleLayer],
          { format: 'pdf', imageMime: 'image/jpeg', targetBytes: 500_000, baseFilename: 'bench' },
          undefined,
          factory,
          legacyPdfJsLoader,
          async (canvas, _mime, quality) => {
            const sz = Math.max(5_000, Math.round(canvas.width * canvas.height * 0.015 * quality));
            const buf = new Uint8Array(sz);
            buf.set(cleanJpg, 0);
            return new Blob([buf], { type: 'image/jpeg' });
          }
        );
      });
    } finally {
      globalThis.createImageBitmap = origCreateImageBitmap;
    }

    const piiPdfBytes = await fixtures.buildSyntheticPdf({
      pageTexts: Array.from(
        { length: 10 },
        (_, i) =>
          `Statement p.${i + 1} Name: Alex Morgan Email: alex${i}@example.com Card: 4111-1111-1111-1111 Phone: +65 9123 4567`
      ),
    });
    const piiAndVerify10p = await measureBench('pii_leak.scan_and_verify_10p', 2, 8, async () => {
      piiScanner.buildPiiMatchesFromRuns([
        {
          text: 'Alex Morgan alex@example.com 4111-1111-1111-1111 +65 9123 4567 S1234567A',
          rawRect: { x: 0.1, y: 0.1, width: 0.7, height: 0.03 },
        },
      ]);
      await verifyExport.verifyExportArtifact(
        {
          filename: 'scan.pdf',
          blob: new Blob([new Uint8Array(piiPdfBytes)], { type: 'application/pdf' }),
          mime: 'application/pdf',
          totalBytes: piiPdfBytes.length,
          lowResolutionWarning: false,
          usedMaxEdge: 1200,
        },
        legacyPdfJsLoader,
        10
      );
    });

    const scanPdfBytes = await fixtures.buildSyntheticPdf({
      pageTexts: Array.from(
        { length: SCAN_BENCH_PAGES },
        (_, i) =>
          `Statement p.${i + 1} Email: alex${i}@example.com Card: 4111-1111-1111-1111 Phone: +65 9123 4567 ${'lorem ipsum dolor sit amet '.repeat(8)}`
      ),
    });
    const scanBlob = new Blob([new Uint8Array(scanPdfBytes)], { type: 'application/pdf' });
    const scanPages = Array.from({ length: SCAN_BENCH_PAGES }, (_, i) => ({
      id: `scan-${i}`,
      sourceName: 'bench.pdf',
      sourceType: 'pdf',
      sourceBlob: scanBlob,
      pdfPageNumber: i + 1,
      width: 612,
      height: 792,
      thumbnailUrl: '',
      prep: { rotation: 0, crop: null },
      redactions: [],
      applyWatermark: true,
    }));
    const scanSequential = await measureBench('pii.scan_100p_sequential', 1, 5, () =>
      piiScanner.scanDocumentPagesForPii(scanPages, legacyPdfJsLoader, undefined, { concurrency: 1 })
    );
    const scanConcurrent = await measureBench('pii.scan_100p_concurrent', 1, 5, () =>
      piiScanner.scanDocumentPagesForPii(scanPages, legacyPdfJsLoader)
    );

    const landingJsGzipKb = await measureLandingJsGzipKb();

    // Weighted Standardized ReadyDoc Engine Index (0..100, Lighthouse log-normal CDF calibration)
    const weightedMetrics = [
      {
        id: compositor3200.name,
        weight: 0.2,
        value: compositor3200.p95Ms,
        unit: 'ms',
        score: logNormalScore(compositor3200.p95Ms, 8, 25),
      },
      {
        id: compressorJpeg.name,
        weight: 0.2,
        value: compressorJpeg.p95Ms,
        unit: 'ms',
        score: logNormalScore(compressorJpeg.p95Ms, 10, 40),
      },
      {
        id: pdfPack10p.name,
        weight: 0.3,
        value: pdfPack10p.p95Ms,
        unit: 'ms',
        score: logNormalScore(pdfPack10p.p95Ms, 350, 1200),
      },
      {
        id: piiAndVerify10p.name,
        weight: 0.2,
        value: piiAndVerify10p.p95Ms,
        unit: 'ms',
        score: logNormalScore(piiAndVerify10p.p95Ms, 180, 700),
      },
      ...(landingJsGzipKb !== null
        ? [
            {
              id: 'bundle.landing_js_gzip',
              weight: 0.1,
              value: landingJsGzipKb,
              unit: 'KB',
              score: logNormalScore(landingJsGzipKb, 90, 220),
            },
          ]
        : []),
    ];

    const totalWeight = weightedMetrics.reduce((s, m) => s + m.weight, 0);
    const engineIndex = Math.round(
      weightedMetrics.reduce((s, m) => s + (m.score * m.weight) / totalWeight, 0)
    );

    const benches = [
      compositor1200,
      compositor3200,
      compressorJpeg,
      compressorPng,
      pdfPack10p,
      piiAndVerify10p,
      scanSequential,
      scanConcurrent,
    ];

    const report = {
      schema: 'readydoc-bench-v1',
      methodology: 'Tinybench/Benchmark.js stats (mean, p50, p95, ops/s, ±RME%) + Lighthouse log-normal CDF index (0-100)',
      generatedAtIso: new Date().toISOString(),
      environment: {
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
      },
      engineIndex,
      minIndexThreshold: minIndex,
      landingJsGzipKb,
      subScores: weightedMetrics,
      benchmarks: benches,
    };

    if (jsonOut) {
      mkdirSync(dirname(resolve(root, jsonOut)), { recursive: true });
      writeFileSync(resolve(root, jsonOut), JSON.stringify(report, null, 2));
    }

    const mdLines = [
      `## ReadyDoc Engine Benchmark Index: **${engineIndex} / 100**`,
      '',
      '| Benchmark | ops/sec | Mean (ms) | p95 (ms) | ±RME |',
      '| :--- | ---: | ---: | ---: | ---: |',
      ...benches.map(
        (b) => `| \`${b.name}\` | ${b.opsPerSec} | ${b.meanMs} | ${b.p95Ms} | ±${b.rmePct}% |`
      ),
      '',
      `Sub-scores (Lighthouse log-normal CDF): ${weightedMetrics
        .map((m) => `${m.id}=${m.score}`)
        .join(' · ')}`,
    ];

    console.log(mdLines.join('\n'));
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${mdLines.join('\n')}\n\n`);
    }

    const gateFailures = [];
    if (engineIndex < minIndex) {
      gateFailures.push(`Benchmark Engine Index ${engineIndex} fell below threshold ${minIndex}.`);
    }
    if (scanConcurrent.p95Ms > SCAN_MAX_P95_MS) {
      gateFailures.push(
        `Scanning ${SCAN_BENCH_PAGES} pages took ${scanConcurrent.p95Ms} ms (p95), above the ${SCAN_MAX_P95_MS} ms gate.`
      );
    }
    if (scanConcurrent.meanMs > scanSequential.meanMs * SCAN_CONCURRENT_MAX_SLOWDOWN) {
      gateFailures.push(
        `Concurrent scanning (${scanConcurrent.meanMs} ms) is slower than sequential (${scanSequential.meanMs} ms).`
      );
    }
    if (gateFailures.length > 0) {
      for (const failure of gateFailures) console.error(failure);
      process.exit(1);
    }
  } finally {
    await vite.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
