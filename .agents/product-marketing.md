# ReadyDoc Product Marketing Context

## Product
- **Name:** ReadyDoc
- **URL:** `https://readydoc.dev/`
- **Category:** Browser-local document privacy & formatting utility (watermarking, pixel-flattened cover boxes, cropping, HEIC-to-PDF conversion, and exact KB/MB compression)
- **Pricing:** 100% free, no signups, no watermarks added by ReadyDoc, ad-supported static layout (Google AdSense `ca-pub-7069733907436353`)

## Core Architecture Facts (Verified)
- Zero file uploads: PDF/image/HEIC decoding, EXIF stripping, compositing, cover boxes, and target-byte compression execute inside volatile browser RAM (`Canvas` + `pdf.js` + `pdf-lib` + `heic-to` + `fflate`).
- Pixel-flattened redactions: both solid cover boxes (Black, White, Slate, Navy, custom color) and large-block Blur mosaic overwrite raster pixels before PDF assembly, discarding selectable vector text layers.
- Service Worker app-shell caching: `@vite-pwa/astro` registers `/sw.js` via `/registerSW.js` to cache HTML routes, UI scripts, and `pdf.worker.min.mjs` (HEIC decoder still requires online initial load; user document bytes are never cached).
- Export formats: `PDF`, `JPG`, `PNG` (individual files or bundled `.zip`) with exact KB/MB byte caps (`< 500 KB`, `< 1 MB`, `< 2 MB`, `< 5 MB`, or custom `>= 50 KB`) and automatic low-resolution legibility warnings below `900 px` long edge.

## Target Audiences (ICP)
1. **Tenants, job applicants & borrowers:** Sharing national IDs, passports, driver licenses, and bank statements with landlords, HR teams, banks, or telecom desks under strict `< 500 KB` or `< 1 MB` portal caps.
2. **Travelers & remote contractors:** Watermarking passport bio pages for hotels or car rentals without obscuring the bottom MRZ `<<<` OCR lines, or combining front + back ID photos into one PDF.
3. **Privacy-conscious mobile users:** Converting iPhone `.heic` snapshots to standard portal `.pdf` files and stripping GPS EXIF location tags without uploading to public converter websites.

## Voice & Style Rules
- Clear, plain global English; no regional slang (`palang` etc.).
- State concrete behaviors instead of hype ("Files stay on this device. Nothing is uploaded.").
- Avoid AI tells ("It's not X, it's Y", negation lists, trailing pile-ons, stock numbered `01 ·` feature grids).
- Never claim unverified stats, customer counts, or certifications.
