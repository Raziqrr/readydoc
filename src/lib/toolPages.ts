import type { ExportFormat, WatermarkStyle } from './types';
import type { GuideVisualKind } from './guides';

export interface ToolEditorialTable {
  caption?: string;
  headers: string[];
  rows: string[][];
}

export interface ToolEditorialSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  table?: ToolEditorialTable;
}

export interface ToolVerificationTip {
  heading: string;
  text: string;
}

export interface ToolLandingConfig {
  slug: string;
  title: string;
  description: string;
  badge: string;
  headline: string;
  initialTab: 'watermark' | 'redact' | 'export';
  initialToolMode: 'preview' | 'redact' | 'crop';
  initialWatermarkStyle: WatermarkStyle;
  initialWatermarkEnabled: boolean;
  initialExportFormat: Exclude<ExportFormat, 'zip'>;
  lockExportFormat?: boolean;
  initialTargetBytes: number | null;
  visual: GuideVisualKind;
  highlights: Array<{ label: string; detail: string }>;
  faqs: Array<{ question: string; answer: string }>;
  relatedGuideSlug: string;
  relatedGuideTitle: string;
  /** Optional heading for the numbered how-to steps (e.g. "How to watermark an ID card"). */
  stepsHeading?: string;
  /** Optional numbered how-to steps shown under the tool highlights. */
  steps?: string[];
  /** Optional practical explainer sections rendered statically below the fold. */
  editorialSections?: ToolEditorialSection[];
  /** Optional concise, tool-specific verification strip replacing the duplicated offline card. */
  verificationTip?: ToolVerificationTip;
  /** ISO date this landing's copy last changed; used as sitemap lastmod. */
  updatedAt?: string;
}

export const TOOL_LANDINGS: ToolLandingConfig[] = [
  {
    slug: 'watermark-id-online',
    title: 'Watermark ID Card Online Free (No Uploads) — ReadyDoc',
    description:
      'Watermark an ID card copy free in your browser: add the recipient, purpose, and date with a cross-line, tiled, or corner mark. No uploads, no sign-up.',
    badge: 'Watermark ID Card',
    headline: 'Watermark an ID card copy without uploading it.',
    updatedAt: '2026-12-26',
    stepsHeading: 'How to watermark an ID card',
    steps: [
      'Choose files and pick a photo or PDF of your ID card (JPG, PNG, HEIC, or PDF). It opens in your browser and is never uploaded.',
      'In the Watermark tab, pick a style: Cross-line, Tiled grid, Diagonal banner, or Corner seal.',
      'Type who the copy is for, why, and today\'s date, for example "TENANCY APPLICATION ONLY · ACME REALTY · [DATE]".',
      'Drag the mark so it crosses the card but leaves your photo, name, and ID number readable.',
      'Open the Export tab, leave File size on Original or pick a size limit, and select Download.',
    ],
    initialTab: 'watermark',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: true,
    initialExportFormat: 'pdf',
    initialTargetBytes: null,
    visual: 'cross-line',
    highlights: [
      { label: 'Drag to place', detail: 'Position marks clear of your portrait, date of birth, or barcode.' },
      { label: 'Page range rules', detail: 'Apply different watermarks to selected pages or odd/even sheets.' },
      { label: 'Clean EXIF pixels', detail: 'Re-encoded in browser canvas so GPS location headers never export.' },
    ],
    faqs: [
      {
        question: 'Does ReadyDoc upload my passport or national ID to a server?',
        answer:
          'No. Every file is decoded, watermarked, redacted, and exported locally in browser memory.',
      },
      {
        question: 'Can I customize watermark text, recipient, opacity, and angle?',
        answer:
          'Yes. Switch between Cross-line, Tiled grid, Diagonal banner, and Corner seal, drag marks directly on the canvas, or type custom purpose text and dates.',
      },
      {
        question: 'What should I write on an ID card watermark?',
        answer:
          'Write who the copy is for, what it is for, and the date, such as "BANK ACCOUNT OPENING ONLY · METRO BANK · [DATE]". A named, dated mark is much harder to reuse than a generic word like CONFIDENTIAL.',
      },
      {
        question: 'Can I watermark an ID card on my phone?',
        answer:
          'Yes. Open this page in your phone browser, tap Choose files and pick the photo of your card. The steps are the same as on a computer, and the photo stays on your phone.',
      },
    ],
    relatedGuideSlug: 'cross-line-watermark-id',
    relatedGuideTitle: 'Cross-Line Corner Watermarks for National IDs',
    editorialSections: [
      {
        heading: 'What makes an ID watermark actually deter reuse',
        paragraphs: [
          'Generic stamps like "COPY" or "CONFIDENTIAL" leave a leaked ID just as usable anywhere else. A traceable watermark names the recipient, states the exact purpose, and fixes the date, so if that scan ever turns up somewhere unexpected, you know which submission it came from.',
          'Placement matters as much as wording. Keep your portrait, full name, date of birth, and document number clearly legible so verification staff do not reject the file and ask for a blank copy.',
        ],
        table: {
          caption: 'Watermark styles for identity cards',
          headers: ['Style', 'Best placement', 'Why it works'],
          rows: [
            ['Cross-line', 'Upper-left or upper-right corner diagonally across the card edge', 'Hard to crop away cleanly without trimming part of the card itself'],
            ['Corner seal', 'Quiet margin or light area above the portrait', 'Very easy for automated readers and human reviewers to inspect'],
            ['Diagonal banner', 'Low-opacity band across the centre body', 'Covers background textures while keeping dark printed characters sharp'],
            ['Tiled grid', 'Full card at gentle opacity', 'Useful when forwarding to an unknown third party over email or chat'],
          ],
        },
      },
      {
        heading: 'Why local browser watermarking stays safer',
        paragraphs: [
          'Adding a protective stamp defeats the point if you first transmit the blank card to an unknown web server. ReadyDoc paints your text directly onto the card canvas inside browser memory, strips embedded camera GPS and EXIF tags during re-encoding, and writes a fresh PDF or image straight to your downloads folder.',
        ],
      },
      {
        heading: 'Quick pre-export check for identity copies',
        paragraphs: [
          'Zoom into the preview at 100% before saving. Confirm your recipient name and date match the exact request, verify zero strokes obscure your portrait or ID serial number, and keep the unmarked original saved safely on your device.',
        ],
      },
    ],
  },
  {
    slug: 'compress-pdf-under-1mb',
    title: 'Compress PDF Under 1 MB Free Offline — ReadyDoc',
    description:
      'Shrink multi-page PDFs and photos strictly under 1 MB, 500 KB, or 2 MB upload caps in your browser. Crop edges first, zero file uploads.',
    badge: 'Compress < 1 MB',
    headline: 'Compress PDFs and scans strictly under 1 MB.',
    updatedAt: '2026-12-26',
    stepsHeading: 'How to compress a PDF under 1 MB',
    steps: [
      'Choose files and pick your PDF or document photos. Several files become one PDF.',
      'Optional: in the Hide & Crop tab, crop away desk edges and empty margins so more of the size goes to the text.',
      'Open the Export tab. Under 1 MB is already selected; pick 500 KB or 2 MB, or type your own KB target, if the portal asks for that.',
      'Select Download. If ReadyDoc warns that a page got too small to read, crop tighter or allow a larger size.',
    ],
    initialTab: 'export',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: false,
    initialExportFormat: 'pdf',
    initialTargetBytes: 1_000_000,
    visual: 'size-budget',
    highlights: [
      { label: 'Exact KB target', detail: 'Tune output size under 500 KB, 1 MB, 2 MB, or any custom KB ceiling.' },
      { label: 'Crop desk edges', detail: 'Trim table borders first so more bytes go towards crisp text pixels.' },
      { label: 'Legibility alert', detail: 'Automatic warning whenever multi-page compression drops below 900 px.' },
    ],
    faqs: [
      {
        question: 'How does ReadyDoc shrink files below 1 MB accurately?',
        answer:
          'It binary-searches JPEG quality per page towards your exact byte target first, then steps down resolution only when needed to keep digits legible.',
      },
      {
        question: 'Can I shrink multi-page PDF packs without uploading?',
        answer:
          'Yes. After loading the page, a registered Service Worker caches core UI scripts and the PDF worker so compression runs directly in browser memory without network uploads.',
      },
    ],
    relatedGuideSlug: 'compress-pdf-portal-limits',
    relatedGuideTitle: 'How to Compress a PDF Under 500 KB or 1 MB Without Blurry Text',
    editorialSections: [
      {
        heading: 'Why a "980 KB" file still gets rejected as too large',
        paragraphs: [
          'Operating systems often measure megabytes in binary powers of 1,024 (1 MiB = 1,048,576 bytes), while many upload forms enforce a strict decimal limit of 1,000,000 bytes. Form wrappers also add a small amount of container overhead around each uploaded file.',
          'ReadyDoc uses decimal bytes for its Under 1 MB preset (1,000,000 bytes) and holds back an 8% container reserve on PDF and ZIP exports (2% on JPG and PNG exports) so the saved document clears strict byte checks on the first attempt.',
        ],
        table: {
          caption: 'How a 1 MB decimal budget splits across pages',
          headers: ['Total pages', 'Approx. per page (after 8% PDF reserve)', 'Recommended prep before export'],
          rows: [
            ['1 page', '~920 KB', 'Usually fits at crisp quality with light margin cropping'],
            ['2 pages', '~460 KB', 'Crop desk backgrounds so both sides stay sharp'],
            ['4 pages', '~230 KB', 'Drop blank pages and tighten edges before downloading'],
            ['6+ pages', '~153 KB or less', 'Split non-essential attachments or watch for the 900 px warning'],
          ],
        },
      },
      {
        heading: 'Quality search before shrinking dimensions',
        paragraphs: [
          'To hit 1,000,000 bytes without blurring small numbers prematurely, ReadyDoc first runs a 5-step binary search across JPEG quality from 0.92 down to 0.35 at full scale. Only when the lowest quality pass still exceeds your page budget does it step down dimensions along a fixed ladder (1.0, 0.85, 0.72, 0.58, 0.45, 0.34, and 0.25), triggering a legibility alert if any page long edge falls below 900 px.',
          'Always double-check the final byte count shown on the saved file rather than relying on rounded desktop labels like "1.0 MB", which can hide an extra 30 KB above the decimal cap.',
        ],
      },
    ],
  },
  {
    slug: 'compress-pdf-under-500kb',
    title: 'Compress PDF Under 500 KB Free — ReadyDoc',
    description:
      'Shrink heavy document photos and PDFs strictly under a 500 KB portal cap inside your browser. Crop margins first and keep text crisp.',
    badge: 'Compress < 500 KB',
    headline: 'Fit strict 500 KB upload limits locally.',
    updatedAt: '2026-12-26',
    stepsHeading: 'How to compress a PDF under 500 KB',
    steps: [
      'Choose files and pick your PDF or document photos.',
      'In the Hide & Crop tab, crop away desk edges and empty margins first. At 500 KB every byte matters.',
      'Open the Export tab. Under 500 KB is already selected; type a custom KB target (down to 10 KB) if the portal asks for less.',
      'Select Download and check the size shown on the button before you upload.',
    ],
    initialTab: 'export',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: false,
    initialExportFormat: 'pdf',
    initialTargetBytes: 500_000,
    visual: 'size-budget',
    highlights: [
      { label: '500 KB pre-tuned', detail: 'Starts directly with a 500 KB export cap ready for tight visa or HR portals.' },
      { label: 'Trim blank margins', detail: 'Crop outer desk surfaces first so digits keep full sharpness.' },
      { label: 'Private PDF build', detail: 'Pages decode and recompress completely inside browser memory.' },
    ],
    faqs: [
      {
        question: 'Can a two-page ID fit cleanly under 500 KB?',
        answer:
          'Yes. Cropping tight margins around front and back cards lets both pages compress under 500 KB without unreadable numbers.',
      },
      {
        question: 'What if I need 300 KB or 400 KB instead?',
        answer:
          'Type any exact KB target (from 10 KB to 50,000 KB) into the Custom KB field inside the Export tab.',
      },
    ],
    relatedGuideSlug: 'compress-pdf-portal-limits',
    relatedGuideTitle: 'How to Compress a PDF Under 500 KB or 1 MB Without Blurry Text',
    editorialSections: [
      {
        heading: 'Getting sharp text inside a 500,000-byte ceiling',
        paragraphs: [
          'Half a megabyte sounds tiny next to modern phone photos, which regularly weigh 3 to 5 MB each. Most of those bytes go towards camera sensor grain, wooden table edges, and soft shadows around the paper — none of which help a reviewer verify your document.',
          'Cropping tightly around the four corners of each card or statement immediately removes wasted pixels. After cropping, your entire 500 KB budget goes towards dark printed text, portraits, and official seals rather than background clutter.',
        ],
      },
      {
        heading: 'Choosing between 500 KB and a custom cushion',
        paragraphs: [
          'Some forms silently convert uploaded files or measure total request size including HTTP headers, which is why entering 460 KB or 470 KB in the Custom KB field can save a repeat upload when a strict form rejects 498 KB.',
          'On multi-page bundles, ReadyDoc divides the remaining byte budget across unfinished pages, leaving 8% reserved for PDF wrapper overhead. Removing blank rear pages or duplicate terms-and-conditions sheets improves sharpness faster than any encoder tweak.',
        ],
        bullets: [
          'Use bright, even daylight when photographing glossy cards so compression does not amplify flash glare.',
          'Keep text pages upright before cropping so tight rectangular frames waste zero space on angled corners.',
          'Review the exported PDF at 100% zoom whenever ReadyDoc displays a warning that a page long edge fell under 900 px.',
        ],
        table: {
          caption: 'Typical sharpness under 500 KB (460 KB usable after 8% PDF reserve)',
          headers: ['Document size', 'Usable per page', 'Practical expectation'],
          rows: [
            ['1 to 2 cropped ID sides', '~230 to 460 KB', 'Crisp fine print, barcodes, and portrait details'],
            ['3 to 4 A4 pages', '~115 to 153 KB', 'Readable printed statements when background is clean white'],
            ['5+ dense scans', '~92 KB or less', 'Consider splitting optional appendix pages into a separate file'],
          ],
        },
      },
    ],
  },
  {
    slug: 'black-out-pdf-permanently',
    title: 'Black Out & Redact PDF Permanently — ReadyDoc',
    description:
      'Cover account numbers, salaries, or personal IDs with irreversible flattened solid cover boxes locally. Zero recoverable PDF text.',
    badge: 'Permanent Redact',
    headline: 'Black out private digits with zero recoverable text.',
    updatedAt: '2026-12-26',
    stepsHeading: 'How to black out text in a PDF permanently',
    steps: [
      'Choose files and pick your PDF, statement, or scan.',
      'In the Hide & Crop tab, keep Fill on Colour (Black, White, Slate, or Navy) and draw a box over each number or name you want gone.',
      'Open the Export tab and select Download. Every page is rebuilt as a flat image, so the text under each box is removed, not just hidden.',
      'Note that the exported PDF has no copyable text at all. Run it through Check PDF Redaction on this site if you want to confirm nothing leaked.',
    ],
    initialTab: 'redact',
    initialToolMode: 'redact',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: false,
    initialExportFormat: 'pdf',
    initialTargetBytes: null,
    visual: 'flatten-redact',
    highlights: [
      { label: 'Pixel flatten', detail: 'Burns solid black, white, or custom colour boxes directly into raster pixels.' },
      { label: 'Snipping resize', detail: 'Drag 8 handles per box or press Delete/Arrow keys for pixel-exact coverage.' },
      { label: 'Zero text layers', detail: 'Exported PDFs discard underlying vector characters and annotations completely.' },
    ],
    faqs: [
      {
        question: 'Can anyone reveal or copy text underneath a ReadyDoc redaction box?',
        answer:
          'No. Covered areas are burned into fresh canvas pixels and reassembled as flat pages with zero embedded text layers.',
      },
      {
        question: 'Should I use solid fill or blur for sensitive numbers?',
        answer:
          'Use solid cover boxes (Black, White, Slate, or Navy) for digits and text; reserve Blur only for non-sensitive visual context.',
      },
    ],
    relatedGuideSlug: 'redact-bank-statement-safely',
    relatedGuideTitle: 'Black Out Bank Account Numbers Permanently',
    editorialSections: [
      {
        heading: 'Why drawing a black box in a viewer still leaks text',
        paragraphs: [
          'Standard annotation tools stack a dark rectangle on top of an existing PDF text stream. It looks completely opaque on screen, yet anyone can drag a cursor across the hidden zone, press Ctrl+C, or run Ctrl+F to extract account digits, salaries, and home addresses intact.',
          'ReadyDoc eliminates that failure mode by painting your solid cover boxes directly onto a raster canvas, discarding every original vector text operator, form field, and movable annotation, and assembling fresh pages with updateMetadata turned off.',
        ],
      },
      {
        heading: 'Solid cover boxes vs. blur for sensitive records',
        paragraphs: [
          'Blurring scrambles nearby pixels, which can still preserve character shapes and line lengths on crisp digital screenshots or high-contrast bank fonts. Reserve blur for visual context like faces in background scenery, and always place opaque Black, White, Slate, or Navy boxes over account numbers, tax references, and signatures.',
          'If you also want to lock who can open the redacted file, turn on password protection inside the Export tab. ReadyDoc encrypts the finished PDF with ISO 32000-2 AES-256-CBC encryption using your UTF-8 password (up to 127 bytes) and a random 32-byte owner secret that is zeroed immediately afterwards.',
        ],
        bullets: [
          'Check running headers and footers on page 2 onward, where account numbers often repeat in small print.',
          'Cover QR codes and barcodes that encode the same sensitive reference number shown in plain text above.',
          'Re-check total counts, running balances, and summary lines if you intend to hide individual transactions.',
        ],
      },
    ],
    verificationTip: {
      heading: 'Verify your redacted PDF locally',
      text: 'Before emailing the exported file, confirm in DevTools that 0 bytes of your document left the device, then drop the saved PDF into Leak Checker to confirm 0 copyable characters and 0 overlay annotations remain.',
    },
  },
  {
    slug: 'heic-to-pdf-offline',
    title: 'Convert HEIC to PDF Offline Free — ReadyDoc',
    description:
      'Convert iPhone HEIC and HEIF document photos to clean PDFs in your browser. Fix rotation, crop edges, strip GPS, and export with no uploads.',
    badge: 'HEIC to PDF',
    headline: 'Convert iPhone HEIC document photos to clean PDFs.',
    updatedAt: '2026-12-26',
    initialTab: 'export',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: false,
    initialExportFormat: 'pdf',
    lockExportFormat: true,
    initialTargetBytes: null,
    visual: 'heic-pdf',
    highlights: [
      { label: 'Local HEIC decode', detail: 'Converts Apple .heic and .heif shots on-device without uploading photos.' },
      { label: 'Crop & rotate 90°', detail: 'Straighten sideways camera shots and merge multiple pages into one PDF.' },
      { label: 'Wipe GPS metadata', detail: 'Strips EXIF camera model and home coordinates automatically on export.' },
    ],
    faqs: [
      {
        question: 'Why convert HEIC photos inside ReadyDoc instead of normal converters?',
        answer:
          'Public file converters upload photos to remote servers. ReadyDoc decodes HEIC frames inside browser memory so IDs and statements stay private.',
      },
      {
        question: 'Can I combine HEIC photos with existing PDFs?',
        answer:
          'Yes. Drop HEIC, JPG, PNG, and PDF files together, reorder pages in the strip, and export as one PDF or individual images.',
      },
    ],
    relatedGuideSlug: 'heic-iphone-photo-to-pdf',
    relatedGuideTitle: 'Turn iPhone HEIC Document Photos Into Standard Portal PDFs',
    editorialSections: [
      {
        heading: 'Why HEIC photos get rejected on upload portals',
        paragraphs: [
          'Modern iPhones save camera shots in High Efficiency Image Container (HEIC) format to save storage space. While Apple apps open them smoothly, many government, HR, and banking upload forms accept only PDF, JPG, or PNG — leaving applicants stuck with cryptic format errors.',
          'Turning HEIC frames into a single PDF solves both compatibility and page-ordering problems at once, especially when combining multi-page letters with front-and-back ID photos.',
        ],
      },
      {
        heading: 'Native browser decoding vs. the offline fallback',
        paragraphs: [
          'ReadyDoc attempts your browser native createImageBitmap decoder first, which handles HEIC files immediately with zero extra download on Safari and other supported devices. On browsers lacking built-in HEIC decoding, ReadyDoc lazily loads a CSP-safe heic-to/csp decoder module inside your browser memory.',
        ],
        table: {
          caption: 'HEIC decoding behaviour by browser capability',
          headers: ['Decoder path', 'Extra download?', 'Works with Wi-Fi off?'],
          rows: [
            ['Native createImageBitmap (Safari / supported OS)', 'None', 'Yes — works immediately after page load'],
            ['Fallback heic-to/csp decoder (other browsers)', 'Loaded lazily on first HEIC file', 'Needs a connection or cached chunk (excluded from Service Worker precache)'],
          ],
        },
      },
      {
        heading: 'Handling high-resolution iPhone shots and mixed batches',
        paragraphs: [
          'Modern 48 MP smartphone captures consume substantial memory once unpacked into raw pixels. ReadyDoc enforces a 100,000,000-pixel safety guard per raster image and steps rendering down along a fixed edge ladder (3200, 2400, 1800, 1400, and 1000 px) if a device tab gets tight on memory, keeping multi-photo exports responsive.',
          'When converting a batch of HEIC utility bills alongside an existing PDF letter, drop everything into the studio together. Drag page thumbnails into reading order, apply any needed 90-degree rotations, and turn on a 1 MB or 500 KB limit in Export before downloading a single standard PDF that any portal accepts.',
          'Remember that camera originals often include GPS coordinates captured at home; redrawing each frame to canvas leaves location tags and camera headers behind automatically.',
        ],
      },
    ],
    verificationTip: {
      heading: 'Confirm your HEIC conversion stayed local',
      text: 'After switching Wi-Fi off (on Safari or after the fallback chunk has loaded), convert a sample photo and inspect the exported PDF in Leak Checker to confirm camera model and GPS tags were stripped.',
    },
  },
  {
    slug: 'passport-watermark',
    title: 'Watermark Passport Scan Safely Free — ReadyDoc',
    description:
      'Add purpose-and-date corner watermarks to passport copies for hotels, car rentals, and landlords while keeping the bottom MRZ strip scannable.',
    badge: 'Passport Watermark',
    headline: 'Watermark passport scans without breaking the MRZ strip.',
    updatedAt: '2026-12-26',
    stepsHeading: 'How to watermark a passport copy',
    steps: [
      'Choose files and pick a photo, scan, or PDF of your passport bio page.',
      'In the Watermark tab, keep Cross-line or pick Corner seal, then type the recipient, purpose, and date.',
      'Drag the mark into the upper margin, clear of your face photo and the two lines of <<< text at the bottom (the MRZ).',
      'If you attached visa pages too, mute the mark on pages that do not need it.',
      'Open the Export tab and select Download. The copy is built on your device.',
    ],
    initialTab: 'watermark',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: true,
    initialExportFormat: 'pdf',
    initialTargetBytes: null,
    visual: 'passport-mrz',
    highlights: [
      { label: 'Keep <<< lines clear', detail: 'Drag watermarks smoothly into upper margins away from the bottom MRZ strip.' },
      { label: 'Add recipient & date', detail: 'Stamp the hotel, rental counter, or landlord name directly on the band.' },
      { label: 'No server trail', detail: 'Sensitive passport bio pages never cross a remote server.' },
    ],
    faqs: [
      {
        question: 'Where should a watermark sit on a passport bio page?',
        answer:
          'Place it across empty corner margins or lightly over upper borders, avoiding both your face photo and the two-line bottom MRZ text.',
      },
      {
        question: 'Can I apply a watermark only to page 1 if I attach extra visa pages?',
        answer:
          'Yes. Mute watermarks on individual page cards or enter a specific page range such as "1" in the Pages section.',
      },
    ],
    relatedGuideSlug: 'passport-copy-watermark',
    relatedGuideTitle: 'Watermark a Passport Bio Page Without Blocking the MRZ Zone',
    editorialSections: [
      {
        heading: 'Keeping the bottom MRZ strip readable for automated checks',
        paragraphs: [
          'Those two rows of chevrons (<<<) and uppercase letters at the bottom of a passport bio page form the Machine Readable Zone (MRZ). Hotels, car rental counters, and airline verification apps scan that exact strip with optical character recognition to pull your passport number, nationality, and expiry date.',
          'Even a light diagonal stroke across a single digit or chevron can cause an automated reader to misread a checksum and reject your copy. Place your purpose-and-date mark in the upper header zone or across a quiet side edge, keeping both your portrait and the bottom two lines completely unobstructed.',
        ],
      },
      {
        heading: 'Handling multi-page passport and visa packets',
        paragraphs: [
          'When attaching entry stamps or residence permits behind the bio page, you rarely need heavy text across every sheet. Use the page range selector (such as "1") or mute individual page thumbnails with the eye toggle so supporting visa stamps stay spotless.',
          'Exporting through ReadyDoc also leaves behind original camera EXIF and GPS tags from your phone photo, preventing a hotel check-in scan from revealing the exact street address where you photographed your passport.',
        ],
        table: {
          caption: 'Example passport watermark wording by situation',
          headers: ['Recipient', 'Sample text to stamp', 'Keep completely clear'],
          rows: [
            ['Hotel check-in', 'CHECK-IN ONLY · [HOTEL NAME] · [DATE]', 'Portrait face, passport number, and bottom MRZ strip'],
            ['Car rental desk', 'RENTAL VERIFICATION · [AGENCY] · [DATE]', 'Expiry date, issuing country, and bottom <<< rows'],
            ['Landlord or agent', 'TENANCY CHECK · [AGENCY] · [DATE]', 'Full name, date of birth, and document serial'],
          ],
        },
      },
    ],
  },
  {
    slug: 'combine-id-front-and-back-pdf',
    title: 'Combine Front and Back of an ID Card Into One PDF — ReadyDoc',
    description:
      'Merge front and back ID snapshots onto ordered pages, trim desk clutter, optionally watermark one or both sides, and export one compact PDF.',
    badge: 'Combine ID PDF',
    headline: 'Combine front and back ID photos into one PDF.',
    updatedAt: '2026-12-26',
    initialTab: 'watermark',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: false,
    initialExportFormat: 'pdf',
    lockExportFormat: true,
    initialTargetBytes: null,
    visual: 'front-back',
    highlights: [
      { label: 'Drop & reorder', detail: 'Choose front, back, or supporting PDFs together and swap page order easily.' },
      { label: 'Mute back barcodes', detail: 'Toggle the eye icon on page 2 to keep rear magnetic stripes or QR codes clear.' },
      { label: 'Single PDF cap', detail: 'Packs all pages into one upload-ready PDF under 1 MB or 500 KB.' },
    ],
    faqs: [
      {
        question: 'Can I add a JPG front and a PNG or HEIC back together?',
        answer:
          'Yes. ReadyDoc accepts mixed JPG, PNG, HEIC, and PDF files in one batch and exports them together as a single PDF.',
      },
      {
        question: 'How do I remove watermarks from only the back side?',
        answer:
          'Select the eye icon on the page card for side 2 inside the Pages rail to mute watermarks on that specific page.',
      },
    ],
    relatedGuideSlug: 'combine-front-back-id-one-pdf',
    relatedGuideTitle: 'Combine Front and Back ID Photos Into One Clean PDF',
    editorialSections: [
      {
        heading: 'Why verification portals ask for both sides in one file',
        paragraphs: [
          'Many identity upload slots accept exactly one attachment, even though national IDs and driving licences split critical details across front and back surfaces. Merging both photos into a single two-page PDF avoids having to overwrite one side with the other or email the missing back photo separately.',
          'ReadyDoc handles mixed formats in the same queue — you can combine an iPhone HEIC front shot, a PNG screenshot, and an existing address-proof PDF, drag thumbnails into the required order, and produce one uniform PDF with zero Creator or Producer metadata.',
        ],
      },
      {
        heading: 'Tips for tidy front-and-back scans',
        paragraphs: [
          'Before exporting, rotate any sideways shot upright and trim away excess table surface so both cards appear at balanced proportions. Keep watermarks out of rear barcodes, QR codes, and magnetic stripe areas by toggling the eye icon on page 2 if needed.',
        ],
        bullets: [
          'Put the photo side on page 1 and the address or barcode side on page 2 unless the recipient specifies otherwise.',
          'Switch on a 500 KB or 1 MB size cap inside the Export tab when pairing high-resolution camera originals.',
          'Keep your untouched original photos saved locally in case a future application asks for a different date or recipient stamp.',
        ],
      },
      {
        heading: 'Adding supporting proof-of-address sheets',
        paragraphs: [
          'Many onboarding forms ask for your national ID or driving licence plus one recent utility bill or bank letter in a single upload slot. Drop that PDF right into the same ReadyDoc queue so it lands on page 3 behind your front and back card images.',
          'If you need to hide an account number on page 3 while keeping the ID watermarked on page 1, switch to Hide & Crop for solid cover boxes on the bill and scope your watermark rule to "1" so page 3 stays easy for verification staff to read. Exporting produces one clean PDF without embedded Creator, Producer, or GPS headers, ready for immediate upload.',
          'When finished, open the exported PDF once to verify page order, confirm every corner of both card sides survived cropping, and check total size against the form requirement.',
        ],
      },
    ],
  },
  {
    slug: 'strip-exif-gps-photos',
    title: 'Strip EXIF & GPS From Photos Free — ReadyDoc',
    description:
      'Wipe hidden GPS coordinates, camera info, and timestamps from phone photos in your browser. Redraw clean JPG, PNG, or PDF files locally.',
    badge: 'Strip EXIF / GPS',
    headline: 'Wipe GPS location and camera EXIF headers privately.',
    updatedAt: '2026-12-26',
    initialTab: 'export',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'stamp',
    initialWatermarkEnabled: false,
    initialExportFormat: 'jpg',
    initialTargetBytes: null,
    visual: 'exif-strip',
    highlights: [
      { label: 'Canvas re-encode', detail: 'Redraws only pixel colours onto a clean HTML Canvas buffer so EXIF headers disappear.' },
      { label: 'Keep portrait upright', detail: 'Applies camera orientation before wiping EXIF tags so vertical photos stay straight.' },
      { label: 'Export JPG, PNG, or PDF', detail: 'Download cleaned individual photos, a single PDF, or a ZIP archive.' },
    ],
    faqs: [
      {
        question: 'Are GPS coordinates removed from every export format?',
        answer:
          'Yes. PDF, JPG, and PNG exports all originate from freshly rendered canvas bitmaps with zero original metadata tags carried forward.',
      },
      {
        question: 'Does ReadyDoc preserve readable sharpness after stripping metadata?',
        answer:
          'Yes. Leave File size on Original (or pick PNG) for lossless pixel clarity with all camera headers removed.',
      },
    ],
    relatedGuideSlug: 'strip-exif-gps-from-id-photos',
    relatedGuideTitle: 'Strip Hidden GPS Coordinates & Camera EXIF From Document Photos',
    editorialSections: [
      {
        heading: 'What hidden photo metadata actually reveals',
        paragraphs: [
          'Every time a phone captures a photo of a document, receipt, or item for sale, it embeds structured metadata right inside the file header. Recipients never see those fields inside a normal image viewer, yet any script or inspection tool can pull them out in milliseconds.',
        ],
        table: {
          caption: 'Metadata blocks removed when redrawing to canvas',
          headers: ['Container', 'Common embedded headers', 'What ReadyDoc keeps'],
          rows: [
            ['JPEG / JPG', 'APP1 EXIF, TIFF GPSInfo (0x8825), XMP streams, 0xFE COM comments', 'Fresh pixel data only, baked upright before saving'],
            ['PNG', 'eXIf chunks and embedded tEXt, zTXt, or iTXt text chunks', 'Clean RGBA pixels with transparency preserved in PNG mode'],
            ['PDF wrapper', 'Creator, Producer, Author, and creation timestamps', 'Blank metadata dictionary (updateMetadata: false)'],
          ],
        },
      },
      {
        heading: 'Baking rotation before wiping orientation flags',
        paragraphs: [
          'Smartphone cameras often store landscape pixels alongside an EXIF orientation tag telling viewers to spin the image 90 degrees. Naively deleting EXIF bytes leaves portraits lying sideways. ReadyDoc applies the orientation transform first while redrawing onto an HTML canvas, then exports clean, upright pixels with zero location headers carried forward.',
        ],
      },
      {
        heading: 'Why chat apps strip some tags while email keeps everything',
        paragraphs: [
          'Messaging apps routinely recompress attachments for speed, which accidentally removes most camera EXIF fields — though not every platform handles PNG text chunks or document attachments consistently. Sending an original JPG, PNG, or HEIC through email, shared cloud folders, or a web portal usually delivers the full metadata header intact, including latitude, longitude, capture time, and device model.',
          'Redrawing through ReadyDoc removes those headers deterministically on your own device before the file ever leaves your browser, whether you export standalone JPG, lossless PNG, or a multi-page PDF. Keep File size on Original for maximum legibility, since metadata stripping requires zero extra compression.',
        ],
      },
    ],
    verificationTip: {
      heading: 'Check the cleaned photo before sharing',
      text: 'Drop your exported JPG, PNG, or PDF into Leak Checker to confirm 0 GPSInfo (0x8825), XMP, comment, or PNG text chunks survived. While online, analytics or ad scripts never receive your image bytes.',
    },
  },
  {
    slug: 'png-to-pdf',
    title: 'PNG to PDF: Convert PNG & JPG to PDF Free — ReadyDoc',
    description:
      'Convert PNG, JPG, and WebP images to one PDF for free in your browser. Reorder pages, crop, rotate, and shrink the file. No uploads, no sign-up.',
    badge: 'PNG to PDF',
    headline: 'Convert PNG and JPG images to one PDF.',
    updatedAt: '2026-12-26',
    initialTab: 'export',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: false,
    initialExportFormat: 'pdf',
    lockExportFormat: true,
    initialTargetBytes: null,
    visual: 'image-pdf',
    highlights: [
      { label: 'PNG, JPG, WebP & HEIC', detail: 'Drop one image or a whole batch; each image becomes its own PDF page.' },
      { label: 'Reorder & tidy pages', detail: 'Drag pages into order, rotate sideways shots, and crop away desk edges.' },
      { label: 'Optional size cap', detail: 'Turn on File size to fit the PDF under 1 MB, 500 KB, or any KB limit.' },
    ],
    faqs: [
      {
        question: 'Is this PNG to PDF converter free and private?',
        answer:
          'Yes. It is free with no sign-up, and images are converted inside your browser, so they are never uploaded to a server.',
      },
      {
        question: 'Can I combine several PNG and JPG files into one PDF?',
        answer:
          'Yes. Add all the images together, put the pages in the order you want, then export a single PDF.',
      },
    ],
    relatedGuideSlug: 'combine-front-back-id-one-pdf',
    relatedGuideTitle: 'Combine Front and Back ID Photos Into One Clean PDF',
    editorialSections: [
      {
        heading: 'How transparency behaves across export formats',
        paragraphs: [
          'PNG screenshots, signatures, and graphics often include transparent backgrounds. When ReadyDoc builds a PDF, JPG, or ZIP archive, it encodes each page as JPEG and paints transparent areas onto a clean white (#ffffff) backdrop so signatures never turn dark grey or black in older PDF readers.',
          'Only standalone PNG export keeps the original alpha channel intact. If you need to preserve transparency for web overlays or design work, switch the output format to PNG inside the Export tab.',
        ],
        table: {
          caption: 'ReadyDoc export encoding and transparency behaviour',
          headers: ['Export format', 'Internal page encoding', 'Transparent PNG background'],
          rows: [
            ['PDF', 'JPEG (with 8% container reserve)', 'Flattened onto solid white (#ffffff)'],
            ['JPG', 'JPEG (with 2% container reserve)', 'Flattened onto solid white (#ffffff)'],
            ['ZIP', 'JPEG per page (fflate deflate level 6)', 'Flattened onto solid white (#ffffff)'],
            ['PNG', 'Lossless PNG (with 2% container reserve)', 'Transparency preserved intact'],
          ],
        },
      },
      {
        heading: 'Mixing screenshots, scans, and camera shots',
        paragraphs: [
          'You can drop PNG receipts, JPG photos, WebP web captures, and Apple HEIC files into the same session without converting them one by one beforehand. Drag thumbnails in the page strip to arrange the reading order, crop uneven edges, and export one tidy PDF directly from your browser memory.',
        ],
      },
      {
        heading: 'Avoiding common screenshot-to-PDF layout surprises',
        paragraphs: [
          'Phone screenshots are tall and narrow, while scanned A4 receipts are wider and shorter. Combining both in one PDF gives each page dimensions matched to its own image aspect ratio rather than stretching text horizontally across blank margins.',
          'If a web capture contains fine tabular figures, export with File size left on Original (high JPEG quality at 0.92, up to 3,200 px on the long edge) so thin horizontal borders stay sharp. When a portal requires a strict byte limit, crop off phone status bars, navigation chrome, and empty bottom padding first so the compression budget focuses purely on the receipt text.',
          'Before downloading, verify the page count and thumbnail order in the Pages rail so chronological receipts or front-and-back captures appear in the exact sequence the reviewer expects.',
        ],
      },
    ],
  },
  {
    slug: 'rotate-pdf',
    title: 'Rotate PDF Pages Free in Your Browser — ReadyDoc',
    description:
      'Rotate sideways PDF pages 90 degrees left or right in your browser, one page at a time, then save a fixed PDF. Free, with no file uploads.',
    badge: 'Rotate PDF',
    headline: 'Rotate sideways PDF pages and save them upright.',
    updatedAt: '2026-12-26',
    initialTab: 'redact',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: false,
    initialExportFormat: 'pdf',
    initialTargetBytes: null,
    visual: 'rotate-crop',
    highlights: [
      { label: 'Per-page rotation', detail: 'Pick a page in the strip and turn it -90° or +90° under Rotate & crop.' },
      { label: 'Mix files', detail: 'Rotate pages from PDFs and phone photos together, then save one PDF.' },
      { label: 'Stays on your device', detail: 'Pages are rendered and rotated in browser memory, never on a server.' },
    ],
    faqs: [
      {
        question: 'How do I rotate just one page of a PDF?',
        answer:
          'Open the PDF, select the page in the page strip, select -90° or +90° under Rotate & crop, then export. Other pages stay as they were.',
      },
      {
        question: 'Can I still copy text after rotating pages here?',
        answer:
          'No. Each rotated page is exported as a flat image so the orientation sticks in every viewer, which removes embedded text layers. Keep your source file if you need searchable text.',
      },
    ],
    relatedGuideSlug: 'heic-iphone-photo-to-pdf',
    relatedGuideTitle: 'Turn iPhone HEIC Document Photos Into Standard Portal PDFs',
    editorialSections: [
      {
        heading: 'Baking rotation into pixels vs. viewer rotate flags',
        paragraphs: [
          'Some quick PDF tools only edit a lightweight /Rotate flag in the page dictionary. Desktop viewers obey it, yet older upload forms, printing kiosks, and thumbnail generators occasionally ignore that flag and display your passport or bank statement sideways again.',
          'ReadyDoc redraws the rotated page straight onto an HTML canvas at the corrected upright orientation, then saves a brand-new PDF. Every PDF reader and previewer displays the upright image consistently without relying on viewer-specific rotation flags.',
        ],
      },
      {
        heading: 'Rotating single sheets inside a mixed scan pack',
        paragraphs: [
          'When you scan a stack through a feeder or photograph documents in a rush, often just one landscape table or rear ID card ends up rotated 90 degrees. Select that single thumbnail inside the Pages strip, apply -90° or +90°, and leave every other page untouched.',
        ],
        bullets: [
          'Pair a 90° turn with Crop on the same Hide & Crop tab to strip desk borders right after straightening.',
          'Combine sideways phone photos and PDFs in a single pass rather than fixing each file separately.',
          'Check any tight size cap after rotating, because upright text crops far more neatly when desk triangles disappear.',
        ],
      },
      {
        heading: 'Fixing upside-down scans caused by EXIF camera tilt',
        paragraphs: [
          'Photographing a flat document straight down often tricks a phone accelerometer into recording the wrong orientation tag. Your laptop might auto-rotate the preview, yet an upload portal renders the photo upside down or sideways.',
          'Rotating the page inside ReadyDoc permanently updates the pixel buffer itself and omits EXIF orientation flags from the exported JPG, PNG, or PDF. Every reviewer sees the document right-side up on Windows, macOS, Linux, iOS, and Android without depending on viewer heuristics, and turning a 180-degree inverted page takes selecting +90° twice.',
          'Before saving a multi-page pack, glance down every thumbnail inside the Pages strip to verify headings face the top edge consistently. If a page also carries unwanted desk edges around a tilted scan, apply Crop immediately after turning it upright so the saved PDF stays crisp and compact.',
        ],
      },
    ],
  },
  {
    slug: 'crop-pdf',
    title: 'Crop PDF Pages Free in Your Browser — ReadyDoc',
    description:
      'Crop PDF pages and scanned documents to remove margins, desk edges, and clutter. Free, private, in-browser, and nothing is uploaded.',
    badge: 'Crop PDF',
    headline: 'Crop PDF pages and scans without uploading them.',
    updatedAt: '2026-12-26',
    initialTab: 'redact',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: false,
    initialExportFormat: 'pdf',
    initialTargetBytes: null,
    visual: 'rotate-crop',
    highlights: [
      { label: 'Drag the crop box', detail: 'Select Crop under Rotate & crop, then drag the handles around the part you keep.' },
      { label: 'Page by page', detail: 'Each page keeps its own crop, so front and back scans can be trimmed separately.' },
      { label: 'Smaller files too', detail: 'Cutting away empty margins leaves more of the file size for sharp text.' },
    ],
    faqs: [
      {
        question: 'Does cropping a PDF here actually remove the hidden edges?',
        answer:
          'Yes. The exported page is redrawn from only the area inside your crop box, so the trimmed edges are gone rather than just hidden.',
      },
      {
        question: 'Does cropping convert the PDF into flat images?',
        answer:
          'Yes. ReadyDoc saves only the pixels inside your crop frame, so removed borders cannot be recovered and embedded text is replaced by flat pixels. Hold onto your original for editable archives.',
      },
    ],
    relatedGuideSlug: 'compress-pdf-portal-limits',
    relatedGuideTitle: 'How to Compress a PDF Under 500 KB or 1 MB Without Blurry Text',
    editorialSections: [
      {
        heading: 'Why a normal PDF crop does not actually delete trimmed edges',
        paragraphs: [
          'Standard PDF editors frequently adjust a page CropBox while leaving the full original MediaBox image or text sitting quietly behind the border. Anyone who expands the frame in a different editor — or extracts embedded page objects — can see sticky notes, desk items, or confidential lines you thought were cut out.',
          'ReadyDoc paints only the exact rectangle inside your crop selection onto a fresh canvas buffer. Pixels outside that boundary are never written to the exported PDF, JPG, or PNG.',
        ],
      },
      {
        heading: 'The hidden file-size payoff of cropping first',
        paragraphs: [
          'Empty margins, dark wooden desks, and camera vignettes eat surprising amounts of JPEG data. Trimming a wide phone photo down to the paper borders before setting a 500 KB or 1 MB target lets the encoder spend every available byte on fine print, signatures, and ID numbers.',
        ],
        bullets: [
          'Every page stores its own independent crop box, so tight ID cards and full A4 letters can share one PDF.',
          'Unapplied crop drafts reset cleanly if you switch tabs without pressing Apply, preventing accidental trims.',
          'Straighten skewed 90-degree pages first so your rectangular crop frame fits flush against the document edges.',
        ],
      },
      {
        heading: 'Practical margin checklist before you select Apply',
        paragraphs: [
          'Cutting too close can clip official letterheads, page numbers ("Page 1 of 3"), or embossed card borders that reviewers check to verify a copy is genuine. Leave a thin, even white edge around all four sides of printed paper and include every rounded corner of a plastic ID or passport bio page.',
          'On multi-page bank statements where only one side has extra whitespace, adjust each sheet individually in the Page strip rather than forcing one frame across mismatched layouts. Always keep the original PDF saved separately in case a recipient asks for an uncropped full-page copy later.',
          'When cropping removes sensitive sticky notes or visible desk items near a card border, run the saved file through Leak Checker afterwards to confirm those cropped pixels and embedded annotations are truly gone.',
        ],
      },
    ],
  },
  {
    slug: 'reduce-pdf-file-size',
    title: 'Reduce PDF File Size Free, No Uploads — ReadyDoc',
    description:
      'Reduce PDF file size to the exact KB or MB limit you need, right in your browser. Resize heavy PDFs and scans for email and upload forms.',
    badge: 'Reduce PDF Size',
    headline: 'Reduce PDF file size to the limit you need.',
    updatedAt: '2026-12-26',
    initialTab: 'export',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: false,
    initialExportFormat: 'pdf',
    initialTargetBytes: 1_000_000,
    visual: 'size-budget',
    highlights: [
      { label: 'Pick a target', detail: 'Choose 500 KB, 1 MB, 2 MB, or type any custom size from 10 KB to 50,000 KB.' },
      { label: 'Sharpness first', detail: 'Lowers image quality step by step and only cuts resolution when it must.' },
      { label: 'Readability warning', detail: 'Warns you when pages get small enough that fine print may blur.' },
    ],
    faqs: [
      {
        question: 'Does resizing a PDF here change the paper size?',
        answer:
          'No. It shrinks the file size in KB or MB. To change what is on the page, use Crop under Rotate & crop before you export.',
      },
      {
        question: 'Why does my resized PDF lose copyable text?',
        answer:
          'Hit-the-number compression rebuilds each page as a compressed image inside a clean PDF container, which gives predictable file sizes at the cost of searchable text layers.',
      },
    ],
    relatedGuideSlug: 'compress-pdf-portal-limits',
    relatedGuideTitle: 'How to Compress a PDF Under 500 KB or 1 MB Without Blurry Text',
    editorialSections: [
      {
        heading: 'How ReadyDoc aims for any custom KB or MB limit',
        paragraphs: [
          'Generic compression presets force you to guess between "Low", "Medium", and "High" until the output finally fits. In ReadyDoc you type the exact limit your email server or upload form specifies (from 10 KB up to 50,000 KB), and the encoder tunes each page towards that ceiling inside browser memory.',
          'JPEG output searches five quality steps between 0.92 and 0.35 at full canvas resolution before stepping dimensions down along the scale ladder (0.85, 0.72, 0.58, 0.45, 0.34, and 0.25). Standalone PNG output is lossless, so it preserves crisp pixels and transparency while scaling dimensions down until the budget fits.',
        ],
        table: {
          caption: 'How export choices affect custom size targets',
          headers: ['Setting', 'Overhead reserved', 'Compression method'],
          rows: [
            ['PDF', '8% reserved for PDF wrapper', '5-step JPEG quality search, then pixel scale ladder'],
            ['JPG', '2% reserved', '5-step JPEG quality search, then pixel scale ladder'],
            ['ZIP', '8% reserved (fflate deflate level 6)', 'Per-page JPEG budget before archive packing'],
            ['PNG', '2% reserved', 'Lossless dimension scaling (alpha channel preserved)'],
          ],
        },
      },
      {
        heading: 'When to leave File size on Original',
        paragraphs: [
          'If you only want to strip metadata, flatten forms, or combine two files without a strict portal cap, keep File size on Original. ReadyDoc encodes at high JPEG quality (0.92) without shrinking dimensions, keeping scans crisp up to the default 3,200 px long-edge ceiling.',
        ],
      },
      {
        heading: 'Why a PDF can grow larger after quick edits in other apps',
        paragraphs: [
          'Many PDF viewers append incremental revisions onto the end of a file instead of replacing deleted objects, meaning a "smaller" redacted or commented copy can weigh more than the original. Vector-heavy statements converted to high-resolution bitmaps can also increase if you leave compression uncapped on a tiny original PDF.',
          'Using ReadyDoc with a specific KB ceiling forces a fresh, single-revision PDF container with zero leftover history, zero Creator/Producer metadata, and predictable byte sizing matched directly to your target input.',
        ],
      },
    ],
  },
  {
    slug: 'flatten-pdf',
    title: 'Flatten PDF Free in Your Browser — ReadyDoc',
    description:
      'Flatten a PDF so filled form fields, comments, stamps, and signatures become part of the page and can no longer be edited. Free and private.',
    badge: 'Flatten PDF',
    headline: 'Flatten PDF forms and comments into the page.',
    updatedAt: '2026-12-26',
    initialTab: 'export',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: false,
    initialExportFormat: 'pdf',
    initialTargetBytes: null,
    visual: 'flatten-redact',
    highlights: [
      { label: 'Every page flattened', detail: 'Each exported page is a single image, so nothing on it can be edited later.' },
      { label: 'Forms & comments kept', detail: 'Filled form values, notes, and stamps are drawn into the page as they look now.' },
      { label: 'No upload needed', detail: 'The PDF is opened and rebuilt in your browser, never on a server.' },
    ],
    faqs: [
      {
        question: 'What does flattening a PDF do?',
        answer:
          'It merges form fields, comments, and other layers into the page itself, so the PDF looks the same everywhere and nobody can change the filled values.',
      },
      {
        question: 'Can I still select or search the text after flattening?',
        answer:
          'No. ReadyDoc flattens fully, turning each page into an image. That is safest for sharing, but keep your original if you need editable text.',
      },
    ],
    relatedGuideSlug: 'redact-bank-statement-safely',
    relatedGuideTitle: 'Black Out Bank Account Numbers Permanently',
    editorialSections: [
      {
        heading: 'What stays editable until a PDF is flattened',
        paragraphs: [
          'Completed contracts, tax forms, and reviewed agreements often carry live AcroForm input fields, sticky-note comments, stamps, and floating signature graphics. Opening those files in another reader can let someone accidentally wipe a filled answer, move a signature, or read draft review comments you assumed were hidden.',
          'Flattening bakes the rendered appearance of every page into a single bitmap image inside a fresh PDF container. Nothing remains editable, interactive fields disappear completely, and every recipient sees the exact same visual layout regardless of viewer software.',
        ],
      },
      {
        heading: 'Flattened appearance vs. searchable archives',
        paragraphs: [
          'Because ReadyDoc rebuilds every sheet as flat pixels with updateMetadata turned off, it also strips Author, Creator, Producer, and creation timestamps automatically. The trade-off is that text can no longer be selected or searched with Ctrl+F, so save a master copy before flattening legal filings or editable templates you may need to revise later.',
        ],
        bullets: [
          'Ideal for signed tenancy forms, expense claims, completed applications, and reviewed PDF proofs.',
          'Preview every page after flattening to ensure typed form text fits cleanly inside field borders.',
          'Optional: turn on AES-256 open-password encryption in the Export tab if the recipient needs password-gated access.',
        ],
        table: {
          caption: 'Editable PDF vs. ReadyDoc flattened export',
          headers: ['Property', 'Standard editable PDF', 'ReadyDoc flattened PDF'],
          rows: [
            ['Form fields & checkboxes', 'Can still be edited or cleared', 'Baked permanently into page image'],
            ['Comments & stamps', 'Movable, deletable, or recoverable', 'Rendered flat with overlay objects removed'],
            ['Copyable / Ctrl+F text', 'Yes', 'No (keep master copy if needed)'],
            ['Info / XMP metadata', 'Often keeps software and timestamps', 'Blank dictionary (updateMetadata: false)'],
            ['Viewer consistency', 'Fonts and widgets may shift across apps', 'Identical visual appearance in every PDF viewer'],
          ],
        },
      },
    ],
    verificationTip: {
      heading: 'Confirm interactive layers are gone',
      text: 'Drop the flattened PDF into Leak Checker to confirm 0 AcroForm fields, 0 annotation overlays, and 0 copyable characters remain in the saved file. Document bytes stay strictly on your device.',
    },
  },
  {
    slug: 'watermark-pdf',
    title: 'Watermark PDF: Add a Watermark to PDF Free — ReadyDoc',
    description:
      'Add a text watermark to every page of a PDF, or only some pages. Choose cross-line, diagonal, tiled, or corner styles. Free, in your browser, no uploads.',
    badge: 'Watermark PDF',
    headline: 'Add a text watermark to any PDF.',
    updatedAt: '2026-12-26',
    initialTab: 'watermark',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'diagonal',
    initialWatermarkEnabled: true,
    initialExportFormat: 'pdf',
    initialTargetBytes: null,
    visual: 'layers',
    highlights: [
      { label: 'Four styles', detail: 'Diagonal banner, tiled grid, corner seal, or cross-line, with your own text.' },
      { label: 'Choose pages', detail: 'Watermark every page, or set a range like 1-3 and skip the rest.' },
      { label: 'Tune it', detail: 'Change opacity, angle, size, and colour, and drag the mark into place.' },
    ],
    faqs: [
      {
        question: 'How do I add a watermark to a PDF for free?',
        answer:
          'Drop your PDF here, type your watermark text, pick a style, and export. There is no sign-up and no ReadyDoc mark added to your file.',
      },
      {
        question: 'Can someone remove the watermark afterwards?',
        answer:
          'Not easily. The watermark is drawn into each page image, so it cannot be deleted as a separate layer. The page text is no longer selectable either.',
      },
    ],
    relatedGuideSlug: 'watermark-id-safely',
    relatedGuideTitle: 'Watermark & Redact an ID Copy Without Hiding Key Fields',
    editorialSections: [
      {
        heading: 'Why layer-based PDF watermarks are trivial to delete',
        paragraphs: [
          'Most office editors save watermarks as a separate annotation layer or named Optional Content Group floating above the document. Anyone opening that file in a PDF editor can select the stamp and hit Delete in two seconds, leaving an unmarked copy ready for reuse.',
          'ReadyDoc paints your text directly into the page canvas before exporting fresh raster PDF pages. Because there is no separate watermark layer object inside the saved file, removing it requires altering the underlying page image pixels directly.',
        ],
      },
      {
        heading: 'Using page rules across multi-page packs',
        paragraphs: [
          'Contracts, bank packets, and application bundles rarely need identical stamps on every sheet. Enter expressions like "1-3, 5", "odd", or "even" in the Pages scope control to target specific sheets, or layer a gentle tiled grid over summary pages while keeping signature blocks legible.',
          'Over bright white stationery, muted slate or blue marks around low-to-medium opacity discourage casual reuse while leaving body copy effortless to read. Over dark scanned headings or stamped receipts, lighter text or a quiet corner seal prevents fine figures from disappearing. Always inspect one finished page at 100% zoom before sharing a watermarked contract or bank pack, and keep an unmarked master PDF saved separately.',
        ],
        bullets: [
          'Add multiple independent watermark layers when you want both a corner date stamp and a faint diagonal banner.',
          'Set opacity gently over dark tables so fine decimals and invoice totals stay unmistakable.',
          'Exporting removes PDF Creator and Producer metadata automatically, keeping the finished pack tidy.',
        ],
        table: {
          caption: 'Page-range expressions supported by ReadyDoc',
          headers: ['Rule input', 'Pages stamped in a 6-page PDF', 'Common use case'],
          rows: [
            ['all (or blank)', '1, 2, 3, 4, 5, 6', 'Marking an entire bank statement or tenancy pack'],
            ['1-3, 5', '1, 2, 3, 5', 'Skipping blank separators or rear reference sheets'],
            ['odd', '1, 3, 5', 'Stamping only front faces in front-and-back scans'],
            ['even', '2, 4, 6', 'Adding a secondary note to reverse sides only'],
          ],
        },
      },
    ],
  },
  {
    slug: 'compress-pdf-to-200kb',
    title: 'Compress PDF to 200 KB Free in Your Browser — ReadyDoc',
    description:
      'Compress a PDF or scan to under 200 KB for strict upload forms. Crop desk edges, check readability, and export in your browser with no uploads.',
    badge: 'Compress to 200 KB',
    headline: 'Compress a PDF to under 200 KB.',
    updatedAt: '2026-12-26',
    initialTab: 'export',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: false,
    initialExportFormat: 'pdf',
    initialTargetBytes: 200_000,
    visual: 'size-budget',
    highlights: [
      { label: '200 KB preset', detail: 'Opens with a 200 KB target already set in the Export tab.' },
      { label: 'Crop first', detail: 'Trim empty margins so the small budget goes to the text you need.' },
      { label: 'Readability warning', detail: 'Warns you when pages shrink enough that fine print may blur.' },
    ],
    faqs: [
      {
        question: 'Can a multi-page PDF fit under 200 KB?',
        answer:
          'Short documents usually can. Every page shares the 200 KB budget, so a long PDF gets lower resolution per page. Crop margins and remove pages you do not need first.',
      },
      {
        question: 'Does a 200 KB export stay sharp enough to read?',
        answer:
          'Single pages and clean two-page cards usually stay sharp. On longer packs, each sheet gets a smaller slice of the 200,000-byte target, so trimming blank margins and extra pages helps far more than lowering quality blindly.',
      },
    ],
    relatedGuideSlug: 'compress-pdf-portal-limits',
    relatedGuideTitle: 'How to Compress a PDF Under 500 KB or 1 MB Without Blurry Text',
    editorialSections: [
      {
        heading: 'Managing a 200,000-byte budget per sheet',
        paragraphs: [
          'At 200 KB total, PDF wrapper overhead (8% held back by ReadyDoc) leaves roughly 184 KB for actual image content. That is generous for a crisp single-page certificate or payment receipt, workable for a cropped two-page ID, and tight once you pass four full A4 scans.',
          'If a portal refuses 198 KB after wrapping your upload, try typing 180 KB into the Custom KB field so there is room to spare.',
        ],
        table: {
          caption: 'Expected headroom under a 200 KB PDF target',
          headers: ['Pages', 'Approx. per page (after 8% reserve)', 'Best approach'],
          rows: [
            ['1 sheet', '~184 KB', 'Crop margins and export directly'],
            ['2 sheets', '~92 KB', 'Remove shadows and keep bright, even lighting'],
            ['3 to 4 sheets', '~46 to 61 KB', 'Drop cover letters or split optional attachments'],
          ],
        },
      },
      {
        heading: 'Avoiding blurry fine print at 200 KB',
        paragraphs: [
          'Colour backgrounds, desk grain, and folded creases consume JPEG bits quickly without adding any useful detail. Before exporting, trim outer borders tightly in Hide & Crop and re-inspect any page where ReadyDoc flags a long edge dropping below 900 px.',
        ],
      },
      {
        heading: 'Deciding when to split a PDF instead of squeezing harder',
        paragraphs: [
          'If a five-page bank packet starts looking fuzzy at 200 KB, the bytes per sheet have dropped below what small printed digits comfortably need. Check whether the portal gives you separate upload slots for page 1 summary, statements, and ID copies — uploading two crisp 180 KB PDFs beats sending one unreadable 199 KB bundle that gets rejected during manual review.',
          'Where only one file slot is available, removing cover sheets, marketing flyers, and blank terms-and-conditions reverse sides often doubles the effective clarity of every remaining page without lowering resolution at all. For single-sheet uploads that accept JPG, switching format cuts container reserve from 8% down to 2%.',
        ],
      },
    ],
  },
  {
    slug: 'compress-pdf-to-100kb',
    title: 'Compress PDF to 100 KB Free in Your Browser — ReadyDoc',
    description:
      'Compress a PDF or scan to under 100 KB for strict upload forms. Crop margins, tune quality in your browser, and download with no file uploads.',
    badge: 'Compress to 100 KB',
    headline: 'Compress a PDF to under 100 KB.',
    updatedAt: '2026-12-26',
    initialTab: 'export',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: false,
    initialExportFormat: 'pdf',
    initialTargetBytes: 100_000,
    visual: 'size-budget',
    highlights: [
      { label: '100 KB preset', detail: 'Opens with a 100 KB target already set in the Export tab.' },
      { label: 'Best for 1 to 2 pages', detail: 'A single ID, certificate, or form page fits this budget best.' },
      { label: 'Readability warning', detail: 'Warns you when pages shrink enough that fine print may blur.' },
    ],
    faqs: [
      {
        question: 'Can every PDF be compressed to 100 KB?',
        answer:
          'One or two pages usually can. Longer PDFs get very low resolution per page at 100 KB, so split them or remove pages first if the text starts to blur.',
      },
      {
        question: 'What if the text looks blurry at 100 KB?',
        answer:
          'Crop away empty margins and remove pages you do not need, then export again. Each change leaves more of the 100 KB for the text that matters.',
      },
    ],
    relatedGuideSlug: 'compress-pdf-portal-limits',
    relatedGuideTitle: 'How to Compress a PDF Under 500 KB or 1 MB Without Blurry Text',
    editorialSections: [
      {
        heading: 'What actually fits cleanly inside 100,000 bytes',
        paragraphs: [
          'A 100 KB PDF leaves roughly 92 KB for page imagery after ReadyDoc holds back an 8% container reserve. That works reliably for one cropped signature card, receipt, passport bio page, or single-page certificate, provided the original scan has bright contrast and minimal background noise.',
          'Trying to squeeze a dense multi-page contract under 100 KB forces the encoder down the scale ladder quickly, shrinking resolution below the 900 px legibility warning threshold. When a form sets a 100 KB cap on a long document, check whether it provides separate upload fields per page or split non-essential pages out first.',
        ],
      },
      {
        heading: 'Why bright scans compress far smaller than dim photos',
        paragraphs: [
          'JPEG encoders spend minimal data on flat white paper and compact crisp edges cleanly, while dim indoor photos force the encoder to model grain across every shadowed corner. Reshooting a glossy card next to a window and cropping flush to the edges often cuts file size in half before compression even starts.',
        ],
        bullets: [
          'Avoid flash glare and patterned tabletops behind thin white paper.',
          'For single-image forms that accept JPG instead of PDF, switching Export format to JPG cuts container reserve from 8% down to 2%.',
          'Zoom into the finished file at 100% before submitting to verify every account digit and expiry date stays clear.',
        ],
        table: {
          caption: 'Quick ways to stay readable at 100 KB',
          headers: ['Problem seen at 100 KB', 'Likely cause', 'Practical fix'],
          rows: [
            ['Blocky edges around text', 'Heavy indoor photo noise or shadows', 'Re-take in even daylight and crop flush to the page'],
            ['900 px warning shown', 'Too many pages sharing 92 KB usable', 'Split extra pages or check if JPG single upload is allowed'],
            ['Portal still rejects 99 KB', 'Wrapper overhead or strict 95 KB margin', 'Enter 90 KB in the Custom KB field and re-export'],
          ],
        },
      },
    ],
  },
  {
    slug: 'watermark-photo',
    title: 'Watermark Photo Online: Free Watermark Maker — ReadyDoc',
    description:
      'Add a text watermark to photos for free in your browser. Tiled, diagonal, or corner marks, then save as JPG or PNG. No uploads, no sign-up.',
    badge: 'Watermark Photo',
    headline: 'Add a text watermark to your photos.',
    updatedAt: '2026-12-26',
    initialTab: 'watermark',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'tiled',
    initialWatermarkEnabled: true,
    initialExportFormat: 'jpg',
    initialTargetBytes: null,
    visual: 'layers',
    highlights: [
      { label: 'Text watermarks', detail: 'Type your name, handle, or purpose, then pick tiled, diagonal, or corner style.' },
      { label: 'Batch photos', detail: 'Drop several photos and export each one, or download them together as a ZIP.' },
      { label: 'GPS removed', detail: 'Saved photos are redrawn fresh, so camera EXIF and location tags are left out.' },
    ],
    faqs: [
      {
        question: 'Can I add a logo or image as the watermark?',
        answer:
          'No. ReadyDoc currently adds text watermarks only. You can set the text, font size, colour, opacity, and angle.',
      },
      {
        question: 'Does the watermark maker add its own branding?',
        answer:
          'No. Only your watermark is added, and the photos never leave your browser.',
      },
    ],
    relatedGuideSlug: 'strip-exif-gps-from-id-photos',
    relatedGuideTitle: 'Strip Hidden GPS Coordinates & Camera EXIF From Document Photos',
    editorialSections: [
      {
        heading: 'Protecting photos shared on listings, proofs, and chat apps',
        paragraphs: [
          'Sellers, freelancers, and photographers often need to stamp a handle, draft label, or purpose text across images before posting previews online. ReadyDoc draws tiled grids, diagonal banners, corner seals, or cross-line stamps directly onto the image canvas without appending any ReadyDoc logo or requiring an account.',
          'Batch processing runs right inside your browser: drop a group of camera photos together, apply one shared watermark configuration across the set, and download clean individual files or one ZIP bundle (compressed with fflate at deflate level 6).',
        ],
      },
      {
        heading: 'Automatic privacy cleanup on every saved photo',
        paragraphs: [
          'Raw camera JPEGs and PNGs routinely carry GPS location coordinates (TIFF GPSInfo 0x8825), lens serial hints, capture timestamps, and software tags. ReadyDoc bakes camera orientation into the pixels first and exports freshly rendered images, so shared proofs leave hidden home addresses and camera metadata behind automatically.',
          'Keep Output on PNG when exporting graphics with transparent backgrounds, or choose JPG for smaller file sizes and a solid white backdrop. If you want to watermark a whole album for a client review, apply one shared style, check readability on a single thumbnail, and download the finished set as one ZIP archive with zero ReadyDoc branding.',
          'Before posting watermarked previews publicly, zoom in on one exported copy to check font size, contrast over bright highlights, and legibility across both dark shadows and light backgrounds. Keep your clean originals stored safely offline in case you later need to export a higher-resolution print copy or prepare a version for another recipient.',
        ],
        table: {
          caption: 'Choosing the right photo watermark style',
          headers: ['Style', 'Recommended use', 'Opacity & colour advice'],
          rows: [
            ['Tiled grid', 'Client preview proofs, marketplaces, and sample designs', 'Keep opacity light so main subject detail stays visible'],
            ['Diagonal banner', 'Event photos, product shots, or draft flyers', 'Mid-opacity white or slate works cleanly across mixed backgrounds'],
            ['Corner seal', 'Subtle credit tags or dated listing notices', 'High contrast inside a quiet lower or upper corner margin'],
            ['Cross-line', 'Single-purpose verification snapshots', 'Cross a corner edge without covering key labels or numbers'],
          ],
        },
      },
    ],
  },
];

export interface ToolPresetLink {
  slug: string;
  label: string;
}

export const COMPRESS_PRESET_LINKS: ToolPresetLink[] = [
  { slug: 'compress-pdf-to-100kb', label: 'Under 100 KB' },
  { slug: 'compress-pdf-to-200kb', label: 'Under 200 KB' },
  { slug: 'compress-pdf-under-500kb', label: 'Under 500 KB' },
  { slug: 'compress-pdf-under-1mb', label: 'Under 1 MB' },
  { slug: 'reduce-pdf-file-size', label: 'Custom Size' },
];

export const WATERMARK_PRESET_LINKS: ToolPresetLink[] = [
  { slug: 'watermark-id-online', label: 'Personal ID' },
  { slug: 'passport-watermark', label: 'Passport MRZ' },
  { slug: 'watermark-pdf', label: 'Any PDF' },
  { slug: 'watermark-photo', label: 'Photos' },
];

export const FOOTER_PROTECT_LINKS: Array<{ href: string; label: string }> = [
  { href: '/watermark-id-online/', label: 'Watermark ID Card' },
  { href: '/black-out-pdf-permanently/', label: 'Redact PDF' },
  { href: '/check-pdf-redaction/', label: 'Check PDF Redaction' },
  { href: '/strip-exif-gps-photos/', label: 'Strip EXIF / GPS' },
  { href: '/flatten-pdf/', label: 'Flatten PDF' },
];

export const FOOTER_CONVERT_LINKS: Array<{ href: string; label: string }> = [
  { href: '/compress-pdf-under-1mb/', label: 'Compress PDF' },
  { href: '/compress-pdf-under-500kb/', label: 'Under 500 KB' },
  { href: '/heic-to-pdf-offline/', label: 'HEIC to PDF' },
  { href: '/png-to-pdf/', label: 'PNG & JPG to PDF' },
  { href: '/combine-id-front-and-back-pdf/', label: 'Combine ID PDF' },
  { href: '/crop-pdf/', label: 'Crop PDF' },
  { href: '/rotate-pdf/', label: 'Rotate PDF' },
];
