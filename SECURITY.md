# Security Policy

## Browser-Local Processing Model

ReadyDoc processes every document strictly in volatile browser memory:

- ReadyDoc never uploads files, filenames, redaction coordinates, or watermark strings to any server.
- ReadyDoc stores zero document data in `localStorage`, `sessionStorage`, `IndexedDB`, or Service Worker caches.
- Exported PDFs contain rasterized pages so recipients cannot strip redaction boxes or extract hidden text layers.
- Re-encoded images strip original EXIF and GPS metadata.

## Client-Side Hardening

1. **Magic-Byte Validation:** File ingestion verifies binary headers (`JPEG`, `PNG`, `WebP`, `HEIC ftyp`, `%PDF-`) before decoding.
2. **XSS Prevention:** Watermark text renders only through Canvas 2D `fillText()` calls. Exported filenames strip unsafe characters.
3. **Edge Headers:** `public/_headers` sets `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and a strict `Content-Security-Policy`.
4. **Memory Resilience:** Sequential 1-page streaming calls `purgeCanvas()`, `page.cleanup()`, and automatic resolution step-down retries on device memory limits.

## Reporting a Vulnerability

If you find a security issue or accidental secret exposure:

1. Use GitHub **Private Vulnerability Reporting** (**Security → Advisories → Report a vulnerability** on `Raziqrr/readydoc`), or email `hello@readydoc.dev` before public disclosure.
2. Do not open a public GitHub issue for unpatched security bugs, and never attach real personal IDs or financial statements to bug reports.
