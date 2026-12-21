import { chromium } from '@playwright/test';
import lighthouse from 'lighthouse';
import { existsSync, mkdirSync, appendFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, resolve } from 'node:path';
import { startStaticDistServer } from './lib/staticDistServer.mjs';

const root = process.cwd();
const args = process.argv.slice(2);
const jsonIdx = args.indexOf('--json');
const jsonOut = jsonIdx >= 0 ? args[jsonIdx + 1] : 'artifacts/lighthouse-report.json';

function findLocalBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return chromium.executablePath();
}

function getFreePort() {
  return new Promise((resolvePort, rejectPort) => {
    const srv = net.createServer();
    srv.unref();
    srv.once('error', rejectPort);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolvePort(port));
    });
  });
}

async function main() {
  const distDir = resolve(root, 'dist');
  const distServer = await startStaticDistServer(distDir, { applyHeadersFile: true, port: 0 });
  const debugPort = await getFreePort();
  const executablePath = findLocalBrowser();
  const browser = await chromium.launch({
    executablePath: executablePath && existsSync(executablePath) ? executablePath : undefined,
    args: [
      `--remote-debugging-port=${debugPort}`,
      '--headless=new',
      '--no-sandbox',
      '--disable-dev-shm-usage',
    ],
  });

  try {
    const urls = [
      { label: 'home', url: `${distServer.baseUrl}/` },
      { label: 'redact', url: `${distServer.baseUrl}/black-out-pdf-permanently/` },
    ];

    const results = [];
    for (const target of urls) {
      const runnerResult = await lighthouse(target.url, {
        port: debugPort,
        output: 'json',
        logLevel: 'error',
        onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
        formFactor: 'desktop',
        screenEmulation: { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false },
      });

      const lhr = runnerResult.lhr;
      const scores = {
        performance: Math.round((lhr.categories.performance?.score ?? 0) * 100),
        accessibility: Math.round((lhr.categories.accessibility?.score ?? 0) * 100),
        bestPractices: Math.round((lhr.categories['best-practices']?.score ?? 0) * 100),
        seo: Math.round((lhr.categories.seo?.score ?? 0) * 100),
      };
      const cwv = {
        fcpMs: Math.round(lhr.audits['first-contentful-paint']?.numericValue ?? 0),
        lcpMs: Math.round(lhr.audits['largest-contentful-paint']?.numericValue ?? 0),
        cls: Number((lhr.audits['cumulative-layout-shift']?.numericValue ?? 0).toFixed(4)),
        tbtMs: Math.round(lhr.audits['total-blocking-time']?.numericValue ?? 0),
      };
      results.push({ label: target.label, url: target.url, scores, cwv });
    }

    const report = {
      schema: 'readydoc-lighthouse-v1',
      generatedAtIso: new Date().toISOString(),
      results,
    };

    mkdirSync(dirname(resolve(root, jsonOut)), { recursive: true });
    writeFileSync(resolve(root, jsonOut), JSON.stringify(report, null, 2));

    const mdLines = [
      '## Google Lighthouse Standardized Scores (0–100)',
      '',
      '| Route | Perf | A11y | Best Practices | SEO | FCP | LCP | CLS | TBT |',
      '| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
      ...results.map(
        (r) =>
          `| \`${r.label}\` | ${r.scores.performance} | ${r.scores.accessibility} | ${r.scores.bestPractices} | ${r.scores.seo} | ${r.cwv.fcpMs} ms | ${r.cwv.lcpMs} ms | ${r.cwv.cls} | ${r.cwv.tbtMs} ms |`
      ),
    ];

    console.log(mdLines.join('\n'));
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${mdLines.join('\n')}\n\n`);
    }

    for (const r of results) {
      if (r.scores.accessibility < 85 || r.scores.seo < 85 || r.scores.bestPractices < 85) {
        console.error(`Lighthouse gate failed on ${r.label}: ${JSON.stringify(r.scores)}`);
        process.exit(1);
      }
    }
  } finally {
    await browser.close();
    await distServer.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
