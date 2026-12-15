# ReadyDoc Growth, SEO, CRO & Distribution Kit

Applies `/site-architecture`, `/schema`, `/programmatic-seo`, `/content-strategy`, `/copywriting`, `/copy-editing`, `/link-building`, `/directory-submissions`, `/free-tools`, and `/cro` directly to `readydoc.dev`.

---

## 1. Site Architecture (Flat 3-Click Hub & Spoke)

```
Home / Full Studio (/)
├── 8 Focused Single-Intent Tool Routes (L1 — Workspace pre-configured)
│   ├── /watermark-id-online/
│   ├── /passport-watermark/
│   ├── /compress-pdf-under-1mb/
│   ├── /compress-pdf-under-500kb/
│   ├── /black-out-pdf-permanently/
│   ├── /heic-to-pdf-offline/
│   ├── /combine-id-front-and-back-pdf/
│   └── /strip-exif-gps-photos/
├── Visual Guides Hub (/guides/)
│   └── 8 Intent Guides (/guides/<slug>/) cross-linked to matching L1 tool routes
└── Trust & Legal
    ├── /about/
    ├── /privacy/
    └── /terms/
```

- Every route is reachable in `<= 2` clicks from `/` via footer and contextual guide links.
- All canonical URLs enforce trailing slashes (`https://readydoc.dev/<route>/`).

---

## 2. Schema & Rich Result Audit

- **Supported Google targets kept active:** `Organization`, `WebSite`, `WebApplication` (on `/` and every tool route), `Article` (`datePublished`, `dateModified`, `author`, `publisher`), `CollectionPage` + `ItemList` (`/guides/`), and `BreadcrumbList` (on `/guides/`, `/guides/<slug>/`, and every `/${tool}/`).
- **Retired Google features note:** Per Google's structured data updates (FAQ rich results deprecated May 2026; HowTo retired Sep 2023; Sitelinks SearchAction retired Nov 2024), `FAQPage` JSON-LD is retained purely as semantic Schema.org markup matching visible `<details>`/Q&A blocks for AI crawlers and schema consumers — not to chase retired Google FAQ rich snippets.
- **No fabricated ratings:** `aggregateRating` is omitted until real verifiable user review volume exists.

---

## 3. Programmatic SEO & Free Tool Expansion Rules

Every new L1 route must ship **all four unique elements** to stay strictly non-thin:
1. Pre-tuned `<Workspace />` defaults (`initialTab`, `initialToolMode`, `initialWatermarkEnabled`, `initialTargetBytes`, `initialExportFormat`). Never auto-apply a watermark on pure Compress/HEIC/EXIF/Redact pages.
2. Specific visual diagram (`<GuideVisual />`).
3. Task-specific technical highlights + FAQs grounded in actual compositor behavior.
4. Direct reciprocal internal links to its companion `/guides/<slug>/` article and sibling tool routes.

Next high-intent tool candidates when validated in Search Console:
- `/compress-pdf-under-200kb/` (strict government/university form caps)
- `/redact-payslip-before-renting/` (landlord income verification use case)
- `/jpg-to-pdf-no-upload/` (single-intent image-to-PDF query)

---

## 4. Content Strategy & Link-Earning Assets

1. **Maintain a citable privacy-and-document benchmark roundup (4.25× link-earning format):** Publish an annual / semi-annual **Portal File Limits & Document Privacy Reference** (e.g., government/bank portal size caps, recoverable PDF overlay statistics, smartphone EXIF GPS defaults) as clean one-line citable facts with primary source links so journalists, privacy blogs, and AI answer engines cite `readydoc.dev`.
2. **Keep every guide paired to a working tool:** Each how-to article links straight into the matching pre-configured tool state (`/compress-pdf-under-500kb/`, `/passport-watermark/`, `/black-out-pdf-permanently/`).
3. **Never add thin SEO fluff:** Keep copy declarative, omit AI contrast reveals and hype adjectives, and align every warning with actual tool controls (`Color` fill vs block-pixel `Blur`).

---

## 5. Safe Link Building Plan

- **Priority 1 — Curated privacy / "awesome-privacy" / browser-tool resource lists:** Pitch legitimate editorial privacy tool roundups and digital-hygiene guides on GitHub, consumer-rights blogs, and tenant-advice sites (why client-side RAM execution avoids upload exposure).
- **Priority 2 — "Best X" comparison & alternative roundups:** Reach out to writers maintaining "best free PDF redactor without uploading" or "how to watermark ID safely" articles that AI engines cite; request an honest review mentioning zero-upload pixel flattening.
- **Priority 3 — Broken link replacement:** Search resource pages linking to shuttered small PDF/EXIF utilities and offer the exact matching `readydoc.dev` tool page.
- **Google link-spam boundary:** Do not buy followed guest posts, footer links, or exact-match anchor packages. Any paid sponsorship must carry `rel="sponsored"` or `rel="nofollow"`.

---

## 6. Directory Submission Listing Kit (Ready to Copy)

### Pre-Submission Readiness Check
- [x] Publicly accessible with zero login wall (`https://readydoc.dev/`)
- [x] Free access clear without pricing surprises (`/about/`, Schema `price: 0`)
- [x] Accurate Privacy Policy (`/privacy/`) & Terms (`/terms/`) matching live Service Worker behavior
- [x] SVG icon (`favicon.svg`), `apple-touch-icon.png` (180x180), and OG card (`1200x630`) live
- [ ] **Owner Needed:** 5–8 clean desktop screenshots at `1920x1080` across Watermark, Hide & Crop, and Export states
- [ ] **Owner Needed:** 60–90s product walkthrough clip (before Product Hunt flagship launch)

### Copy Variants by Character Limit & Directory Tier
- **Tagline (38 chars):** `Watermark, redact & shrink PDFs locally`
- **Short (59 chars):** `Watermark, flatten cover boxes & shrink PDFs in your browser.`
- **160-char Meta / SaaS Directory:** `ReadyDoc lets you add corner or tiled watermarks, burn permanent cover boxes, crop pages, and shrink PDFs under 500 KB or 1 MB completely inside browser memory.`
- **Startup Directories (Outcome framing):**
  Upload an ID or bank statement to an unknown online PDF tool and a copy leaves your computer. ReadyDoc runs every step locally in browser RAM: drag cross-line corner watermarks or faint tiled grids around biometric photos, overwrite private numbers with pixel-flattened cover boxes, crop desk borders, convert iPhone HEIC shots, and tune output size strictly under 500 KB or 1 MB — free, with zero accounts and zero file uploads.
- **Alternative / Privacy Directories (Alternative framing):**
  A zero-upload browser alternative to server-side PDF watermarkers, reversible Acrobat boxes, and HEIC converters. Every export renders freshly through HTML Canvas pixels so underlying text layers and camera EXIF/GPS headers are completely discarded.
- **Target Batch Order:**
  - **Tier 1 (after screenshots + 60s demo video):** Product Hunt, Hacker News (Show HN), Fazier, Twelve Tools.
  - **Tier 2 (foundation backlinks):** AlternativeTo, SaaSHub, Toolify, Free-for.dev (if open/free criteria match).

---

## 7. CRO Quick Wins & Experiment Backlog

### Shipped in Current Update
- Entire dashed intake box acts as a single click target with clear trust copy (`"Files stay on this device. Nothing is uploaded."`).
- Desktop Page Rail shifted left so the active document canvas fills vertical space immediately below the top dock.
- Empty 320px ad rail gutter eliminated whenever ad slots are unconfigured.
- Pure compression/redaction/HEIC routes default `initialWatermarkEnabled` to `false` so users get clean output by default.

### High-Value Test Backlog (Once Analytics/Search Console Traffic Flows)
1. **First-use friction test:** Add an optional instant **"Try with sample ID card"** synthetic SVG blob button *only* as a subtle text link beside `"Files stay on this device"` so cautious first-time visitors can test watermarks and redaction before dropping their own ID, then compare upload->export completion rate.
2. **Guide-to-tool CTA anchor test:** Test generic `"Open ReadyDoc Studio"` vs pre-filled intent anchor (`href="/compress-pdf-under-500kb/"`, `href="/passport-watermark/"`) at the end of each guide.
3. **Export dock CTA test:** Compare `"Download PDF (< 1 MB)"` in top dock + bottom inspector vs single sticky primary download bar.
