# ReadyDoc

ReadyDoc prepares sensitive documents (`JPG`, `PNG`, `WebP`, `HEIC`, and `PDF`) directly in your browser. Zero files upload to any server.

## Capabilities

- **Modular Diagonal Watermarks:** Stack **Palang (`//`)**, **Tiled Grid**, **Single Diagonal**, and **Metadata Stamp** layers with custom text, recipient, date, color, opacity, angle, spacing, and thickness.
- **Flattened Redaction:** Draw, move, and resize `Solid Black`, `Solid White`, or `Pixelate` boxes per page. Export burns redactions into flat pixels so viewers cannot copy hidden text.
- **Photo Prep:** Auto-orient photos, rotate in `90°` steps, and crop edges before export.
- **Target-Size Compression:** Shrink outputs below `500 KB`, `1 MB`, `2 MB`, or `5 MB` for strict upload portals.
- **Multi-Format Export:** Download a Combined PDF, individual `JPG`/`PNG` images, or a `ZIP` archive.
- **Local `stdio` MCP:** Run `packages/mcp-local` to watermark, redact, and compress local documents from AI assistants without cloud uploads.

## Quick Start

```bash
npm install
npm run dev
```

## Verification Commands

```bash
npm run hygiene
npm run check
npm run test
npm run build
```

## Deploy to Cloudflare Workers Static Assets

1. Add `PUBLIC_AD_PROVIDER` and `PUBLIC_ADSENSE_CLIENT_ID` in `.env` or repository variables when ready.
2. Build static output into `./dist` with `npm run build`.
3. Deploy with `npx wrangler deploy` (or `cf` CLI if preferred).
