# ReadyDoc CI Logs Worker (Cloudflare Observability + Test Dashboard)

Isolated Cloudflare Worker that receives structured CI test, file-matrix, Playwright E2E, Lighthouse, and ReadyDoc Engine Benchmark logs without exposing internal test telemetry on `readydoc.dev`.

## One-Time Setup

1. Create a KV namespace (optional for persistent 50-run web history; Workers Observability logs work even without KV):
   ```sh
   npx wrangler kv namespace create CI_LOGS_KV --config workers/ci-logs/wrangler.jsonc
   ```
   Paste the returned binding into `workers/ci-logs/wrangler.jsonc`.
   *(Uses inverted numeric timestamp keys `ci:run:<invMs>:<runId>` with 60-day TTL so ascending `list({ limit: 50 })` always returns the 50 newest runs without read-modify-write races. Each dashboard view performs up to 50 KV reads.)*

2. Set a shared ingest bearer token secret (and optionally `CI_LOG_READ_TOKEN` to require bearer auth on `/` and `GET /api/runs`):
   ```sh
   npx wrangler secret put CI_LOG_INGEST_TOKEN --config workers/ci-logs/wrangler.jsonc
   # optional:
   npx wrangler secret put CI_LOG_READ_TOKEN --config workers/ci-logs/wrangler.jsonc
   ```

3. Deploy the Worker:
   ```sh
   npx wrangler deploy --config workers/ci-logs/wrangler.jsonc
   ```

4. Add GitHub Actions Repository Secrets so CI uploads test & benchmark summaries automatically:
   - `CF_CI_LOGS_URL`: `https://readydoc-ci-logs.<your-subdomain>.workers.dev/api/ingest`
   - `CF_CI_LOGS_TOKEN`: same value set in step 2 (`CI_LOG_INGEST_TOKEN`)

5. View live structured logs in Cloudflare Dashboard:
   **Workers & Pages → `readydoc-ci-logs` → Logs / Observability**, or open the Worker URL for the historical table.
