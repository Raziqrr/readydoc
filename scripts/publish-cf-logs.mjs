import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

const root = process.cwd();
const artifactsDir = join(root, 'artifacts');

function readJsonIfExists(relPath) {
  const full = join(artifactsDir, relPath);
  if (!existsSync(full)) return null;
  try {
    return JSON.parse(readFileSync(full, 'utf8'));
  } catch {
    return null;
  }
}

function summarizeVitest(raw) {
  if (!raw) return undefined;
  return {
    passed: Number(raw.numPassedTests ?? 0),
    failed: Number(raw.numFailedTests ?? 0),
    total: Number(raw.numTotalTests ?? 0),
  };
}

function summarizePlaywright(raw) {
  if (!raw?.stats) return undefined;
  const expected = Number(raw.stats.expected ?? 0);
  const unexpected = Number(raw.stats.unexpected ?? 0);
  const flaky = Number(raw.stats.flaky ?? 0);
  const skipped = Number(raw.stats.skipped ?? 0);
  return {
    passed: expected,
    flaky,
    skipped,
    failed: unexpected,
    total: expected + unexpected + flaky + skipped,
  };
}

async function main() {
  const vitest = summarizeVitest(readJsonIfExists('vitest-report.json'));
  const distAudit = readJsonIfExists('dist-audit.json');
  const bench = readJsonIfExists('bench-report.json');
  const lighthouse = readJsonIfExists('lighthouse-report.json');
  const playwright = summarizePlaywright(readJsonIfExists('playwright-report.json'));

  const jobStatus = (process.env.CI_JOB_STATUS ?? '').toLowerCase();
  const anyFailed =
    (jobStatus && jobStatus !== 'success') ||
    (vitest && vitest.failed > 0) ||
    (playwright && playwright.failed > 0) ||
    (distAudit && !distAudit.passed) ||
    (bench && bench.engineIndex < bench.minIndexThreshold);

  const summary = {
    schema: 'readydoc-ci-run-v1',
    runId: process.env.GITHUB_RUN_ID ? `gh-${process.env.GITHUB_RUN_ID}` : `local-${Date.now()}`,
    recordedAtIso: new Date().toISOString(),
    commit: process.env.GITHUB_SHA ?? 'local',
    branch: process.env.GITHUB_REF_NAME ?? 'local',
    workflowUrl:
      process.env.GITHUB_SERVER_URL && process.env.GITHUB_REPOSITORY && process.env.GITHUB_RUN_ID
        ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
        : undefined,
    status: anyFailed ? 'failed' : 'passed',
    engineIndex: bench?.engineIndex ?? null,
    lighthouse: lighthouse?.results?.map((r) => ({
      label: r.label,
      ...r.scores,
      lcpMs: r.cwv.lcpMs,
    })),
    vitest,
    playwright,
    distAudit: distAudit
      ? {
          passed: distAudit.passed,
          htmlRoutes: distAudit.htmlRoutes,
          landingJsGzipBytes: distAudit.landingJsGzipBytes,
          failures: distAudit.failures,
        }
      : undefined,
    benchmarks: bench?.benchmarks?.map((b) => ({
      name: b.name,
      opsPerSec: b.opsPerSec,
      meanMs: b.meanMs,
      p95Ms: b.p95Ms,
      rmePct: b.rmePct,
    })),
  };

  mkdirSync(dirname(join(artifactsDir, 'ci-summary.json')), { recursive: true });
  writeFileSync(join(artifactsDir, 'ci-summary.json'), JSON.stringify(summary, null, 2));

  const targetUrl = process.env.CF_CI_LOGS_URL;
  const token = process.env.CF_CI_LOGS_TOKEN;
  if (!targetUrl || !token) {
    console.log(
      'Saved artifacts/ci-summary.json locally (set CF_CI_LOGS_URL and CF_CI_LOGS_TOKEN to push logs to Cloudflare).'
    );
    return;
  }

  let res;
  try {
    res = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(summary),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`::warning::Transient failure publishing CI logs to Cloudflare (timed out/unreachable): ${msg}`);
    return;
  }

  if (res.status === 429 || res.status >= 500) {
    const body = await res.text().catch(() => '');
    console.warn(`::warning::Transient Cloudflare response (${res.status}) while publishing CI logs: ${body}`);
    return;
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error(`::error::Failed to publish CI logs to Cloudflare (${res.status}): ${body}`);
    process.exit(1);
  }

  console.log(`Published CI test & benchmark logs to Cloudflare: ${await res.text()}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
