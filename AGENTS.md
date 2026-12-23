# ReadyDoc Agent Instructions

Follow these repo rules whenever working in ReadyDoc (`readydoc.dev`).

## Working Setup
- Branch from **`origin/main`** in a separate git worktree when other branches or `.claude/worktrees/*` are active. Keep local planning docs in gitignored `docs/` (do not commit root `*plan.md`, `*report.md`, or `*summary.md` files).
- If `docs/WEBSITE_AUDIT_GROWTH_PLAN.md` or `docs/GROWTH_DISTRIBUTION_KIT.md` exists locally in the main repo's `docs/` folder, read it before starting SEO, UX, or growth tasks.

## Route Inventory & Doc Sync (No Hand-Typed Counts)
- Never hand-type tool or guide counts in markdown docs or indexes; derive them from `src/lib/toolPages.ts` (`TOOL_LANDINGS`), `src/lib/guides.ts` (`GUIDES`), and `dist/sitemap.xml`.
- Whenever you add, rename, or remove a tool, utility, or guide route:
  1. Update `public/llms.txt` (two-way parity enforced by CI via `scripts/verify-dist.mjs`).
  2. Run `npm run build && npm run verify:dist -- --sync-docs` (pass `--docs-dir <main-repo>/docs` if running from a sibling worktree) so the `AUTO-INVENTORY` block in `docs/GROWTH_DISTRIBUTION_KIT.md` stays accurate.

## Privacy & Architecture Boundaries
- All user document decoding, watermarking, redaction, EXIF stripping, and compression must stay 100% in browser memory (zero file uploads).
- Do not pass user-entered text, file names, or document bytes to analytics (`trackToolEvent`).
- Avoid adding new third-party `<img>`, `<source>`, SVG `<image>`, or icon requests; `scripts/verify-dist.mjs` warns on external HTML media URLs (while `public/_headers` CSP owns `script-src`/`connect-src` for configurable tags).
- When documenting `"Zero uploads"`, scope the claim clearly to document bytes whenever GA4 or AdSense tags can load.

## Required Verification Before Claiming Done
Use Node **`24`** (see `.node-version`; older system Node/npm versions fail `astro check` and can hit rolldown optional-dependency issues on Windows).
```bash
npm run hygiene
npm run check
npm run test
npm run build
npm run verify:dist
```
Do not hardcode a publisher ID in `public/ads.txt`; `.github/workflows/deploy.yml` generates `dist/ads.txt` automatically when `PUBLIC_AD_PROVIDER == 'adsense'` and `PUBLIC_ADSENSE_CLIENT_ID` is set.
