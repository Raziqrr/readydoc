import { createGzip } from 'node:zlib';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable, Writable } from 'node:stream';

const root = process.cwd();
const distDir = join(root, 'dist');
const args = process.argv.slice(2);
const jsonOutIdx = args.indexOf('--json');
const jsonOutPath = jsonOutIdx >= 0 ? args[jsonOutIdx + 1] : null;

const MAX_LANDING_JS_GZIP_BYTES = 130_000;

async function gzipSize(buf) {
  let total = 0;
  const gz = createGzip({ level: 9 });
  const sink = new Writable({
    write(chunk, _enc, cb) {
      total += chunk.length;
      cb();
    },
  });
  await pipeline(Readable.from([buf]), gz, sink);
  return total;
}

function walkFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function resolveDistPath(urlPath, fromHtmlFile) {
  const clean = urlPath.split('#')[0].split('?')[0];
  if (!clean) return true;
  if (clean.startsWith('/')) {
    const target = join(distDir, clean.slice(1));
    if (existsSync(target) && statSync(target).isFile()) return true;
    if (existsSync(join(target, 'index.html'))) return true;
    return false;
  }
  const rel = resolve(dirname(fromHtmlFile), clean);
  if (existsSync(rel) && statSync(rel).isFile()) return true;
  if (existsSync(join(rel, 'index.html'))) return true;
  return false;
}

async function main() {
  if (!existsSync(distDir)) {
    throw new Error('dist/ directory does not exist. Run "npm run build" first.');
  }

  const failures = [];
  const warnings = [];

  const requiredFiles = [
    'index.html',
    '_headers',
    'ads.txt',
    'manifest.webmanifest',
    'pdf.worker.min.mjs',
    'robots.txt',
    'llms.txt',
    'sw.js',
    'privacy/index.html',
    'black-out-pdf-permanently/index.html',
    'compress-pdf-under-1mb/index.html',
    'check-pdf-redaction/index.html',
    'guides/watermark-id-safely/index.html',
    'licenses/sora-OFL.txt',
    'licenses/work-sans-OFL.txt',
  ];

  for (const rel of requiredFiles) {
    if (!existsSync(join(distDir, rel))) {
      failures.push(`Missing required build file: dist/${rel}`);
    }
  }

  const allFiles = walkFiles(distDir);
  const mapFiles = allFiles.filter((f) => f.endsWith('.map'));
  if (mapFiles.length > 0) {
    failures.push(`Source map files leaked into dist/: ${mapFiles.length} file(s)`);
  }

  const distWorker = join(distDir, 'pdf.worker.min.mjs');
  const srcWorker = join(root, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs');
  if (existsSync(distWorker) && existsSync(srcWorker)) {
    if (statSync(distWorker).size !== statSync(srcWorker).size) {
      failures.push('dist/pdf.worker.min.mjs size differs from installed pdfjs-dist worker.');
    }
  }

  const astroChunks = allFiles.filter((f) => f.includes(`${join('dist', '_astro')}`) || f.includes('dist/_astro'));
  const hasHeicChunk = allFiles.some((f) => f.toLowerCase().includes('heic'));
  if (!hasHeicChunk) {
    warnings.push('No heic-to chunk found in dist/_astro; verify HEIC decoding fallback bundle.');
  }

  // One missing file stops the service worker from installing, and offline use with it.
  const swPath = join(distDir, 'sw.js');
  if (existsSync(swPath)) {
    const savedUrls = [...readFileSync(swPath, 'utf8').matchAll(/url:`([^`]+)`/g)].map((m) => m[1]);
    if (!savedUrls.includes('offline/')) {
      failures.push('dist/sw.js does not save the offline page.');
    }
    for (const url of savedUrls) {
      const file = join(distDir, url.endsWith('/') ? `${url}index.html` : url);
      if (!existsSync(file)) failures.push(`dist/sw.js saves a missing file: ${url}`);
    }
  }

  // Audit _headers CSP and security directives
  const headersPath = join(distDir, '_headers');
  if (existsSync(headersPath)) {
    const headersText = readFileSync(headersPath, 'utf8');
    const requiredHeaderPatterns = [
      /X-Frame-Options:\s*DENY/i,
      /X-Content-Type-Options:\s*nosniff/i,
      /Content-Security-Policy:/i,
      /worker-src[^;\n]*'self'[^;\n]*blob:/i,
      /object-src\s+'none'/i,
      /frame-ancestors\s+'none'/i,
    ];
    for (const pat of requiredHeaderPatterns) {
      if (!pat.test(headersText)) {
        failures.push(`_headers missing required security policy matching ${pat}`);
      }
    }
  }

  // Audit landing initial JS bundle weight
  const indexHtmlPath = join(distDir, 'index.html');
  let landingJsRawBytes = 0;
  let landingJsGzipBytes = 0;
  const landingScripts = [];
  if (existsSync(indexHtmlPath)) {
    const indexHtml = readFileSync(indexHtmlPath, 'utf8');
    const scriptMatches = [
      ...indexHtml.matchAll(/(?:<script[^>]+src|component-url|renderer-url)=["']([^"']+\.(?:m?js))["']/gi),
    ];
    const seen = new Set();
    for (const m of scriptMatches) {
      const src = m[1];
      if (!src.startsWith('/') || seen.has(src)) continue;
      seen.add(src);
      const file = join(distDir, src.slice(1));
      if (!existsSync(file)) {
        failures.push(`dist/index.html references missing script ${src}`);
        continue;
      }
      const buf = readFileSync(file);
      const gz = await gzipSize(buf);
      landingJsRawBytes += buf.length;
      landingJsGzipBytes += gz;
      landingScripts.push({ path: src, rawBytes: buf.length, gzipBytes: gz });
    }
    if (landingJsGzipBytes > MAX_LANDING_JS_GZIP_BYTES) {
      failures.push(
        `Landing initial JS gzipped weight (${landingJsGzipBytes} B) exceeds ${MAX_LANDING_JS_GZIP_BYTES} B budget.`
      );
    }
  }

  // Crawl built HTML routes for broken internal links/assets & invalid JSON-LD
  const htmlFiles = allFiles.filter((f) => f.endsWith('.html'));
  let jsonLdCount = 0;
  let checkedRefCount = 0;

  for (const htmlFile of htmlFiles) {
    const content = readFileSync(htmlFile, 'utf8');

    if (/<link\b[^>]*\brel=["']?stylesheet\b/i.test(content)) {
      failures.push(
        `External stylesheet in ${htmlFile.replace(distDir, 'dist')}: styles must be inlined to avoid layout jumps.`
      );
    }

    for (const m of content.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      jsonLdCount += 1;
      try {
        const parsed = JSON.parse(m[1]);
        if (!parsed['@context'] && !parsed['@graph']) {
          failures.push(`Invalid JSON-LD structure in ${htmlFile}`);
        }
      } catch (err) {
        failures.push(`Malformed JSON-LD in ${htmlFile}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    for (const m of content.matchAll(/\b(?:href|src)=["']([^"']+)["']/gi)) {
      const ref = m[1].trim();
      if (
        !ref ||
        ref.startsWith('#') ||
        ref.startsWith('http://') ||
        ref.startsWith('https://') ||
        ref.startsWith('mailto:') ||
        ref.startsWith('tel:') ||
        ref.startsWith('data:') ||
        ref.startsWith('blob:')
      ) {
        continue;
      }
      checkedRefCount += 1;
      if (!resolveDistPath(ref, htmlFile)) {
        failures.push(`Broken internal reference "${ref}" inside ${htmlFile.replace(distDir, 'dist')}`);
      }
    }
  }

  const report = {
    schema: 'readydoc-dist-audit-v1',
    generatedAtIso: new Date().toISOString(),
    passed: failures.length === 0,
    htmlRoutes: htmlFiles.length,
    astroChunkCount: astroChunks.length,
    checkedRefCount,
    jsonLdCount,
    landingJsRawBytes,
    landingJsGzipBytes,
    landingJsBudgetGzipBytes: MAX_LANDING_JS_GZIP_BYTES,
    landingScripts,
    warnings,
    failures,
  };

  if (jsonOutPath) {
    mkdirSync(dirname(resolve(root, jsonOutPath)), { recursive: true });
    writeFileSync(resolve(root, jsonOutPath), JSON.stringify(report, null, 2));
  }

  console.log(
    `Dist audit: ${htmlFiles.length} routes, ${checkedRefCount} internal refs, ${jsonLdCount} JSON-LD blocks, landing JS ${(landingJsGzipBytes / 1024).toFixed(1)} KB gzip.`
  );
  for (const w of warnings) console.warn(`WARN: ${w}`);
  if (failures.length > 0) {
    for (const f of failures) console.error(`FAIL: ${f}`);
    process.exit(1);
  }
  console.log('Dist audit passed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
