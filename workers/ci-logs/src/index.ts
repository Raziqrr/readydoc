interface KvStore {
  get(key: string, type?: 'text' | 'json'): Promise<unknown>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  list(options?: { prefix?: string; limit?: number }): Promise<{ keys: Array<{ name: string }> }>;
}

interface Env {
  CI_LOG_INGEST_TOKEN?: string;
  CI_LOG_READ_TOKEN?: string;
  CI_LOGS_KV?: KvStore;
}

interface CiRunSummary {
  schema: string;
  runId: string;
  recordedAtIso: string;
  commit: string;
  branch: string;
  workflowUrl?: string;
  status: 'passed' | 'failed';
  engineIndex?: number | null;
  lighthouse?: Array<{
    label: string;
    performance: number;
    accessibility: number;
    bestPractices: number;
    seo: number;
    lcpMs: number;
  }>;
  vitest?: { passed: number; failed: number; total: number };
  playwright?: { passed: number; flaky?: number; skipped?: number; failed: number; total: number };
  distAudit?: { passed: boolean; htmlRoutes: number; landingJsGzipBytes: number; failures: string[] };
  benchmarks?: Array<{ name: string; opsPerSec: number; meanMs: number; p95Ms: number; rmePct: number }>;
}

const RUN_PREFIX = 'ci:run:';
const MAX_STORED_RUNS = 50;
const MAX_PAYLOAD_BYTES = 256 * 1024;
const KV_TTL_SECONDS = 60 * 60 * 24 * 60; // 60 days
const INVERT_BASE_MS = 9_999_999_999_999;

function makeRunKey(runId: string, nowMs = Date.now()): string {
  const safeId = runId.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 64) || 'run';
  const inverted = String(Math.max(0, INVERT_BASE_MS - nowMs)).padStart(13, '0');
  return `${RUN_PREFIX}${inverted}:${safeId}`;
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

async function constantTimeBearerMatch(authHeader: string | null, expectedToken: string): Promise<boolean> {
  if (!authHeader || !authHeader.startsWith('Bearer ') || !expectedToken) return false;
  const provided = authHeader.slice(7);
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(provided)),
    crypto.subtle.digest('SHA-256', enc.encode(expectedToken)),
  ]);
  const bytesA = new Uint8Array(a);
  const bytesB = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

function validateSummaryPayload(raw: unknown): CiRunSummary | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.runId !== 'string' ||
    !obj.runId.trim() ||
    typeof obj.commit !== 'string' ||
    !obj.commit.trim() ||
    typeof obj.branch !== 'string' ||
    !obj.branch.trim() ||
    (obj.status !== 'passed' && obj.status !== 'failed')
  ) {
    return null;
  }
  return {
    ...(obj as unknown as CiRunSummary),
    schema: typeof obj.schema === 'string' ? obj.schema : 'readydoc-ci-run-v1',
    recordedAtIso: typeof obj.recordedAtIso === 'string' && obj.recordedAtIso ? obj.recordedAtIso : new Date().toISOString(),
  };
}

function renderDashboardHtml(runs: CiRunSummary[], kvBound: boolean): string {
  const rows = runs
    .map((r) => {
      const badgeColor = r.status === 'passed' ? '#059669' : '#dc2626';
      const lhHome = r.lighthouse?.find((l) => l.label === 'home');
      const lhSummary = lhHome
        ? `P:${lhHome.performance} A:${lhHome.accessibility} BP:${lhHome.bestPractices} SEO:${lhHome.seo}`
        : '—';
      const unitTxt = r.vitest ? `${r.vitest.passed}/${r.vitest.total}` : '—';
      const e2eTxt = r.playwright
        ? `${r.playwright.passed}/${r.playwright.total}${r.playwright.flaky ? ` (${r.playwright.flaky} flaky)` : ''}`
        : '—';
      return `<tr>
        <td><span style="display:inline-block;padding:2px 8px;border-radius:999px;background:${badgeColor};color:#fff;font-weight:700;font-size:12px">${escapeHtml(r.status.toUpperCase())}</span></td>
        <td><code>${escapeHtml(r.commit.slice(0, 7))}</code> (${escapeHtml(r.branch)})</td>
        <td><strong>${r.engineIndex ?? '—'}</strong> / 100</td>
        <td>${escapeHtml(lhSummary)}</td>
        <td>${escapeHtml(unitTxt)}</td>
        <td>${escapeHtml(e2eTxt)}</td>
        <td>${escapeHtml(r.recordedAtIso)}</td>
      </tr>`;
    })
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>ReadyDoc CI &amp; Benchmark Logs</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 24px auto; max-width: 1040px; padding: 0 16px; color: #0f172a; background: #f8fafc; }
    h1 { font-size: 20px; margin: 0 0 6px; }
    p.meta { font-size: 13px; color: #475569; margin: 0 0 18px; }
    table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; overflow: hidden; }
    th, td { padding: 10px 12px; border-bottom: 1px solid #e2e8f0; text-align: left; font-size: 13px; }
    th { background: #eff6ff; font-weight: 700; color: #1e3a8a; }
    code { background: #f1f5f9; padding: 2px 5px; border-radius: 4px; }
  </style>
</head>
<body>
  <h1>ReadyDoc CI Test Logs &amp; Benchmark Index</h1>
  <p class="meta">Observability live logs active in Cloudflare Dashboard. History storage (<code>CI_LOGS_KV</code>): <strong>${kvBound ? 'Connected (per-run inverted keys)' : 'Logs-only mode (bind CI_LOGS_KV for persistent history)'}</strong>.</p>
  <table>
    <thead>
      <tr><th>Status</th><th>Commit / Branch</th><th>Engine Index</th><th>Lighthouse (Home)</th><th>Vitest</th><th>E2E</th><th>Timestamp</th></tr>
    </thead>
    <tbody>${rows || '<tr><td colspan="7">No CI runs recorded yet.</td></tr>'}</tbody>
  </table>
</body>
</html>`;
}

async function fetchRecentRuns(kv?: KvStore): Promise<CiRunSummary[]> {
  if (!kv) return [];
  const listed = await kv.list({ prefix: RUN_PREFIX, limit: MAX_STORED_RUNS });
  const fetched = await Promise.all(listed.keys.map((k) => kv.get(k.name, 'json')));
  return fetched.filter((v): v is CiRunSummary => validateSummaryPayload(v) !== null);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'POST' && url.pathname === '/api/ingest') {
      if (!env.CI_LOG_INGEST_TOKEN) {
        return Response.json({ error: 'CI_LOG_INGEST_TOKEN secret not configured' }, { status: 503 });
      }
      const authorized = await constantTimeBearerMatch(
        request.headers.get('Authorization'),
        env.CI_LOG_INGEST_TOKEN
      );
      if (!authorized) {
        return Response.json({ error: 'Unauthorized' }, { status: 401 });
      }

      const contentLengthHeader = request.headers.get('Content-Length');
      if (contentLengthHeader && Number(contentLengthHeader) > MAX_PAYLOAD_BYTES) {
        return Response.json({ error: 'Payload too large (max 256 KB)' }, { status: 413 });
      }

      const rawText = await request.text();
      if (new TextEncoder().encode(rawText).byteLength > MAX_PAYLOAD_BYTES) {
        return Response.json({ error: 'Payload too large (max 256 KB)' }, { status: 413 });
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return Response.json({ error: 'Invalid JSON payload' }, { status: 400 });
      }

      const entry = validateSummaryPayload(parsed);
      if (!entry) {
        return Response.json(
          { error: 'Missing required fields: runId, commit, branch, status (passed|failed)' },
          { status: 400 }
        );
      }

      // Emit structured JSON logs directly into Cloudflare Workers Observability
      const logLine = JSON.stringify({ event: 'readydoc_ci_run', ...entry });
      if (entry.status === 'failed') {
        console.error(logLine);
      } else {
        console.log(logLine);
      }

      if (env.CI_LOGS_KV) {
        const key = makeRunKey(entry.runId);
        await env.CI_LOGS_KV.put(key, JSON.stringify(entry), { expirationTtl: KV_TTL_SECONDS });
      }

      return Response.json({ ok: true, runId: entry.runId, persistedToKv: Boolean(env.CI_LOGS_KV) });
    }

    if (env.CI_LOG_READ_TOKEN) {
      const readOk = await constantTimeBearerMatch(
        request.headers.get('Authorization'),
        env.CI_LOG_READ_TOKEN
      );
      if (!readOk) {
        return Response.json({ error: 'Unauthorized' }, { status: 401 });
      }
    }

    const runs = await fetchRecentRuns(env.CI_LOGS_KV);

    if (url.pathname === '/api/runs') {
      return Response.json({ runs, kvConnected: Boolean(env.CI_LOGS_KV) });
    }

    return new Response(renderDashboardHtml(runs, Boolean(env.CI_LOGS_KV)), {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'X-Robots-Tag': 'noindex, nofollow',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  },
};
