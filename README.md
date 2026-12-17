# ReadyDoc

[![As seen on Open Source Alternatives](https://www.opensourcealternatives.to/badge-osa.svg)](https://www.opensourcealternatives.to)

**[ReadyDoc](https://readydoc.dev/)** prepares sensitive documents (`JPG`, `PNG`, `WebP`, `HEIC`, and `PDF`) directly in your browser at **[readydoc.dev](https://readydoc.dev/)**. Zero files upload to any server.

## Capabilities

- **Modular Diagonal Watermarks:** Stack **Cross-line Corner (`//`)**, **Tiled Grid**, **Single Diagonal**, and **Metadata Stamp** layers with custom text, recipient, date, color, opacity, angle, spacing, and thickness.
- **Flattened Redaction:** Draw, move, and resize `Solid Black`, `Solid White`, or `Pixelate` boxes per page. Export burns redactions into flat pixels so viewers cannot copy hidden text.
- **PDF Redaction & EXIF Leak Checker ([`/check-pdf-redaction/`](https://readydoc.dev/check-pdf-redaction/)):** Inspect PDFs and camera photos in volatile browser memory for selectable text left behind under redactions, annotations, PDF metadata, and GPS EXIF tags—then flatten and strip them in one click.
- **Photo Prep:** Auto-orient photos, rotate in `90°` steps, and crop edges before export.
- **Target-Size Compression:** Shrink outputs below `100 KB`, `200 KB`, `500 KB`, `1 MB`, `2 MB`, or `5 MB` for strict upload portals.
- **Multi-Format Export:** Download a Combined PDF, individual `JPG`/`PNG` images, or a `ZIP` archive.
- **Local `stdio` MCP (`@readydoc/mcp`):** Run [`packages/mcp-local`](./packages/mcp-local/README.md) (`cd packages/mcp-local && npm run build && npm start`) to watermark, redact, and inspect local documents from AI assistants without cloud uploads.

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

1. Add `PUBLIC_AD_PROVIDER`, `PUBLIC_ADSENSE_CLIENT_ID`, `PUBLIC_AD_SLOT_*`, and `PUBLIC_GA4_MEASUREMENT_ID` in `.env` or repository variables when ready.
2. Build static output into `./dist` with `npm run build`.
3. Deploy with `npx wrangler deploy` (or `cf` CLI if preferred).
