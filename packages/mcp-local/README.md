# @readydoc/mcp

Local `stdio` Model Context Protocol (MCP) server for **ReadyDoc**. Process local PDFs without uploading documents to external servers.

## Tools

- `list_presets` — List modular watermark presets and portal byte caps.
- `watermark_pdf` — Apply `palang`, `tiled`, or `diagonal` watermarks to a local PDF.
- `redact_pdf` — Draw opaque redaction boxes on a local PDF page.
- `inspect_document` — Check local file size against `500 KB`, `1 MB`, `2 MB`, and `5 MB` portal limits.

## Usage

```bash
npm run build
node dist/index.js
```
