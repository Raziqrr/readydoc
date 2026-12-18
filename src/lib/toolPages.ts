import type { ExportFormat, WatermarkStyle } from './types';
import type { GuideVisualKind } from './guides';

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
  /** ISO date this landing's copy last changed; used as sitemap lastmod. */
  updatedAt?: string;
}

export const TOOL_LANDINGS: ToolLandingConfig[] = [
  {
    slug: 'watermark-id-online',
    title: 'Watermark ID Card Online Free (No Uploads) — ReadyDoc',
    description:
      'Watermark an ID card copy free in your browser: add the recipient, purpose and date with a cross-line, tiled or corner mark. No uploads, no sign-up.',
    badge: 'Watermark ID Card',
    headline: 'Watermark an ID card copy without uploading it.',
    updatedAt: '2026-12-18',
    stepsHeading: 'How to watermark an ID card',
    steps: [
      'Tap Choose files and pick a photo or PDF of your ID card (JPG, PNG, HEIC or PDF). It opens in your browser and is never uploaded.',
      'In the Watermark tab, pick a style: Cross-line, Tiled grid, Diagonal banner or Corner seal.',
      'Type who the copy is for, why, and today\'s date, for example "TENANCY APPLICATION ONLY · ACME REALTY · 18 DEC 2026".',
      'Drag the mark so it crosses the card but leaves your photo, name and ID number readable.',
      'Open the Export tab, keep the 1 MB target or pick another size, and press Download.',
    ],
    initialTab: 'watermark',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: true,
    initialExportFormat: 'pdf',
    initialTargetBytes: 1_000_000,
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
          'No. Every file is decoded, watermarked, redacted, and exported locally in volatile browser memory.',
      },
      {
        question: 'Can I customize watermark text, recipient, opacity, and angle?',
        answer:
          'Yes. Switch between Cross-line, Tiled grid, Diagonal banner, and Corner seal, drag marks directly on the canvas, or type custom purpose text and dates.',
      },
      {
        question: 'What should I write on an ID card watermark?',
        answer:
          'Write who the copy is for, what it is for, and the date, such as "BANK ACCOUNT OPENING ONLY · METRO BANK · 18 DEC 2026". A named, dated mark is much harder to reuse than a generic word like CONFIDENTIAL.',
      },
      {
        question: 'Can I watermark an ID card on my phone?',
        answer:
          'Yes. Open this page in your phone browser, tap Choose files and pick the photo of your card. The steps are the same as on a computer, and the photo stays on your phone.',
      },
    ],
    relatedGuideSlug: 'watermark-id-safely',
    relatedGuideTitle: 'How to Watermark an ID Card Copy Without Hiding Key Fields',
  },
  {
    slug: 'compress-pdf-under-1mb',
    title: 'Compress PDF Under 1 MB Free Offline — ReadyDoc',
    description:
      'Shrink multi-page PDFs and high-res document photos under 500 KB, 1 MB, or 2 MB upload portal caps locally without blur.',
    badge: 'Compress < 1 MB',
    headline: 'Compress PDFs and scans strictly under 1 MB.',
    updatedAt: '2026-12-18',
    stepsHeading: 'How to compress a PDF under 1 MB',
    steps: [
      'Tap Choose files and pick your PDF or document photos. Several files become one PDF.',
      'Optional: in the Hide & Crop tab, crop away desk edges and empty margins so more of the size goes to the text.',
      'Open the Export tab. Under 1 MB is already selected; pick 500 KB or 2 MB, or type your own KB target, if the portal asks for that.',
      'Press Download. If ReadyDoc warns that a page got too small to read, crop tighter or allow a larger size.',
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
      { label: 'Crop desk edges', detail: 'Trim table borders first so more bytes go toward crisp text pixels.' },
      { label: 'Legibility alert', detail: 'Automatic warning whenever multi-page compression drops below 900 px.' },
    ],
    faqs: [
      {
        question: 'How does ReadyDoc shrink files below 1 MB accurately?',
        answer:
          'It binary-searches JPEG quality per page toward your exact byte target first, then steps down resolution only when needed to keep digits legible.',
      },
      {
        question: 'Can I shrink multi-page PDF packs without uploading?',
        answer:
          'Yes. After loading the page, a registered Service Worker caches core UI scripts and the PDF worker so compression runs directly in browser memory without network uploads.',
      },
      {
        question: 'Will the text still be selectable after compressing?',
        answer:
          'No. ReadyDoc rebuilds each page as a compressed image to hit the size target, so the text looks the same but can no longer be selected or searched. Keep your original if you need that.',
      },
    ],
    relatedGuideSlug: 'compress-pdf-portal-limits',
    relatedGuideTitle: 'How to Compress a PDF Under 500 KB or 1 MB Without Blurry Text',
  },
  {
    slug: 'compress-pdf-under-500kb',
    title: 'Compress PDF Under 500 KB Free — ReadyDoc',
    description:
      'Shrink heavy document photos and PDF pages strictly under a 500 KB portal cap locally while preserving crisp printed text.',
    badge: 'Compress < 500 KB',
    headline: 'Fit strict 500 KB upload limits locally.',
    updatedAt: '2026-12-18',
    stepsHeading: 'How to compress a PDF under 500 KB',
    steps: [
      'Tap Choose files and pick your PDF or document photos.',
      'In the Hide & Crop tab, crop away desk edges and empty margins first. At 500 KB every byte matters.',
      'Open the Export tab. Under 500 KB is already selected; type a custom KB target (down to 50 KB) if the portal asks for less.',
      'Press Download and check the size shown on the button before you upload.',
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
      { label: 'Private PDF build', detail: 'Pages decode and recompress completely inside browser RAM.' },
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
          'Type any exact KB target (down to 50 KB) into the Custom KB field inside the Export tab.',
      },
      {
        question: 'Will the text still be selectable after compressing?',
        answer:
          'No. ReadyDoc rebuilds each page as a compressed image to hit the size target, so the text looks the same but can no longer be selected or searched. Keep your original if you need that.',
      },
    ],
    relatedGuideSlug: 'compress-pdf-portal-limits',
    relatedGuideTitle: 'How to Compress a PDF Under 500 KB or 1 MB Without Blurry Text',
  },
  {
    slug: 'black-out-pdf-permanently',
    title: 'Black Out & Redact PDF Permanently — ReadyDoc',
    description:
      'Cover account numbers, salaries, or personal IDs with irreversible flattened solid cover boxes locally. Zero recoverable PDF text.',
    badge: 'Permanent Redact',
    headline: 'Black out private digits with zero recoverable text.',
    updatedAt: '2026-12-18',
    stepsHeading: 'How to black out text in a PDF permanently',
    steps: [
      'Tap Choose files and pick your PDF, statement or scan.',
      'In the Hide & Crop tab, keep Fill on Color (Black, White, Slate, or Navy) and draw a box over each number or name you want gone.',
      'Open the Export tab and press Download. Every page is rebuilt as a flat image, so the text under each box is removed, not just hidden.',
      'Note that the exported PDF has no selectable text at all. Run it through Check PDF Redaction on this site if you want to confirm nothing leaked.',
    ],
    initialTab: 'redact',
    initialToolMode: 'redact',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: false,
    initialExportFormat: 'pdf',
    initialTargetBytes: 1_000_000,
    visual: 'flatten-redact',
    highlights: [
      { label: 'Pixel flatten', detail: 'Burns solid black, white, or custom color boxes directly into raster pixels.' },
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
  },
  {
    slug: 'heic-to-pdf-offline',
    title: 'Convert HEIC to PDF Offline Free — ReadyDoc',
    description:
      'Turn Apple HEIC and HEIF document snapshots into cropped, upright, watermarked PDFs or JPGs directly inside your browser.',
    badge: 'HEIC to PDF',
    headline: 'Convert iPhone HEIC document photos to clean PDFs.',
    initialTab: 'export',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: false,
    initialExportFormat: 'pdf',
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
  },
  {
    slug: 'passport-watermark',
    title: 'Watermark Passport Scan Safely Free — ReadyDoc',
    description:
      'Add purpose-and-date corner watermarks to passport copies for hotels, car rentals, and landlords while keeping the bottom MRZ strip scannable.',
    badge: 'Passport Watermark',
    headline: 'Watermark passport scans without breaking the MRZ strip.',
    updatedAt: '2026-12-18',
    stepsHeading: 'How to watermark a passport copy',
    steps: [
      'Tap Choose files and pick a photo, scan or PDF of your passport bio page.',
      'In the Watermark tab, keep Cross-line or pick Corner seal, then type the recipient, purpose and date.',
      'Drag the mark into the upper margin, clear of your face photo and the two lines of <<< text at the bottom (the MRZ).',
      'If you attached visa pages too, mute the mark on pages that do not need it.',
      'Open the Export tab and press Download. The copy is built on your device.',
    ],
    initialTab: 'watermark',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: true,
    initialExportFormat: 'pdf',
    initialTargetBytes: 1_000_000,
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
  },
  {
    slug: 'combine-id-front-and-back-pdf',
    title: 'Combine Front and Back of an ID Card Into One PDF — ReadyDoc',
    description:
      'Merge front and back ID snapshots onto ordered pages, trim desk clutter, optionally watermark one or both sides, and export one compact PDF.',
    badge: 'Combine ID PDF',
    headline: 'Combine front and back ID photos into one PDF.',
    initialTab: 'watermark',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: true,
    initialExportFormat: 'pdf',
    initialTargetBytes: 1_000_000,
    visual: 'front-back',
    highlights: [
      { label: 'Drop & reorder', detail: 'Upload front, back, or supporting PDFs together and swap page order in one click.' },
      { label: 'Mute back barcodes', detail: 'Toggle the eye icon on page 2 to keep rear magnetic stripes or QR codes clear.' },
      { label: 'Single PDF cap', detail: 'Packs all pages into one upload-ready PDF under 1 MB or 500 KB.' },
    ],
    faqs: [
      {
        question: 'Can I upload a JPG front and a PNG or HEIC back together?',
        answer:
          'Yes. ReadyDoc accepts mixed JPG, PNG, HEIC, and PDF files in one batch and exports them together as a single PDF.',
      },
      {
        question: 'How do I remove watermarks from only the back side?',
        answer:
          'Click the eye icon on the page card for side 2 inside the Pages rail to mute watermarks on that specific page.',
      },
    ],
    relatedGuideSlug: 'combine-front-back-id-one-pdf',
    relatedGuideTitle: 'Combine Front and Back ID Photos Into One Clean PDF',
  },
  {
    slug: 'strip-exif-gps-photos',
    title: 'Strip EXIF & GPS From Photos Free — ReadyDoc',
    description:
      'Wipe hidden home GPS coordinates, camera serial numbers, and timestamps from phone document photos before sending scans online.',
    badge: 'Strip EXIF / GPS',
    headline: 'Wipe GPS location and camera EXIF headers privately.',
    initialTab: 'export',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'stamp',
    initialWatermarkEnabled: false,
    initialExportFormat: 'jpg',
    initialTargetBytes: null,
    visual: 'exif-strip',
    highlights: [
      { label: 'Canvas re-encode', detail: 'Redraws only pixel colors onto a clean HTML Canvas buffer so EXIF headers disappear.' },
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
          'Yes. Leave File Size on Original (or pick PNG) for lossless pixel clarity with all camera headers removed.',
      },
    ],
    relatedGuideSlug: 'strip-exif-gps-from-id-photos',
    relatedGuideTitle: 'Strip Hidden GPS Coordinates & Camera EXIF From Document Photos',
  },
  {
    slug: 'png-to-pdf',
    title: 'PNG to PDF: Convert PNG & JPG to PDF Free — ReadyDoc',
    description:
      'Convert PNG, JPG, and WebP images to one PDF for free in your browser. Reorder pages, crop, rotate, and shrink the file. No uploads, no sign-up.',
    badge: 'PNG to PDF',
    headline: 'Convert PNG and JPG images to one PDF.',
    initialTab: 'export',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: false,
    initialExportFormat: 'pdf',
    initialTargetBytes: null,
    visual: 'image-pdf',
    highlights: [
      { label: 'PNG, JPG, WebP & HEIC', detail: 'Drop one image or a whole batch; each image becomes its own PDF page.' },
      { label: 'Reorder & tidy pages', detail: 'Drag pages into order, rotate sideways shots, and crop away desk edges.' },
      { label: 'Optional size cap', detail: 'Turn on File Size to fit the PDF under 1 MB, 500 KB, or any KB limit.' },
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
  },
  {
    slug: 'rotate-pdf',
    title: 'Rotate PDF Pages Free in Your Browser — ReadyDoc',
    description:
      'Rotate PDF pages 90 degrees left or right, one page at a time, then save a fixed PDF. Free, private, and nothing is uploaded.',
    badge: 'Rotate PDF',
    headline: 'Rotate sideways PDF pages and save them upright.',
    initialTab: 'redact',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: false,
    initialExportFormat: 'pdf',
    initialTargetBytes: null,
    visual: 'rotate-crop',
    highlights: [
      { label: 'Per-page rotation', detail: 'Pick a page in the strip and turn it -90° or +90° under Rotate & Crop.' },
      { label: 'Mix files', detail: 'Rotate pages from PDFs and phone photos together, then save one PDF.' },
      { label: 'Stays on your device', detail: 'Pages are rendered and rotated in browser memory, never on a server.' },
    ],
    faqs: [
      {
        question: 'How do I rotate just one page of a PDF?',
        answer:
          'Open the PDF, select the page in the page strip, press -90° or +90° under Rotate & Crop, then export. Other pages stay as they were.',
      },
      {
        question: 'Will the text in my rotated PDF still be selectable?',
        answer:
          'No. ReadyDoc rebuilds each page as an image, so the PDF looks the same but its text can no longer be selected or searched. Keep your original if you need that.',
      },
    ],
    relatedGuideSlug: 'heic-iphone-photo-to-pdf',
    relatedGuideTitle: 'Turn iPhone HEIC Document Photos Into Standard Portal PDFs',
  },
  {
    slug: 'crop-pdf',
    title: 'Crop PDF Pages Free in Your Browser — ReadyDoc',
    description:
      'Crop PDF pages and scanned documents to remove margins, desk edges, and clutter. Free, private, in-browser, and nothing is uploaded.',
    badge: 'Crop PDF',
    headline: 'Crop PDF pages and scans without uploading them.',
    initialTab: 'redact',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: false,
    initialExportFormat: 'pdf',
    initialTargetBytes: null,
    visual: 'rotate-crop',
    highlights: [
      { label: 'Drag the crop box', detail: 'Press Crop under Rotate & Crop, then drag the handles around the part you keep.' },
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
        question: 'Will the text in my cropped PDF still be selectable?',
        answer:
          'No. ReadyDoc rebuilds each page as an image, so the text can no longer be selected or searched. Keep your original if you need that.',
      },
    ],
    relatedGuideSlug: 'compress-pdf-portal-limits',
    relatedGuideTitle: 'How to Compress a PDF Under 500 KB or 1 MB Without Blurry Text',
  },
  {
    slug: 'reduce-pdf-file-size',
    title: 'Reduce PDF File Size Free, No Uploads — ReadyDoc',
    description:
      'Reduce PDF file size to the exact KB or MB limit you need, right in your browser. Resize heavy PDFs and scans for email and upload forms.',
    badge: 'Reduce PDF Size',
    headline: 'Reduce PDF file size to the limit you need.',
    initialTab: 'export',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialWatermarkEnabled: false,
    initialExportFormat: 'pdf',
    initialTargetBytes: 1_000_000,
    visual: 'size-budget',
    highlights: [
      { label: 'Pick a target', detail: 'Choose 500 KB, 1 MB, 2 MB, or type any size from 50 KB upward.' },
      { label: 'Sharpness first', detail: 'Lowers image quality step by step and only cuts resolution when it must.' },
      { label: 'Readability warning', detail: 'Warns you when pages get small enough that fine print may blur.' },
    ],
    faqs: [
      {
        question: 'Does resizing a PDF here change the paper size?',
        answer:
          'No. It shrinks the file size in KB or MB. To change what is on the page, use Crop under Rotate & Crop before you export.',
      },
      {
        question: 'Will the text in my smaller PDF still be selectable?',
        answer:
          'No. ReadyDoc rebuilds each page as a compressed image, which is how it hits an exact size. The text looks the same but can no longer be selected or searched.',
      },
    ],
    relatedGuideSlug: 'compress-pdf-portal-limits',
    relatedGuideTitle: 'How to Compress a PDF Under 500 KB or 1 MB Without Blurry Text',
  },
  {
    slug: 'flatten-pdf',
    title: 'Flatten PDF Free, No Uploads — ReadyDoc',
    description:
      'Flatten a PDF so filled form fields, comments, stamps, and signatures become part of the page and can no longer be edited. Free and private.',
    badge: 'Flatten PDF',
    headline: 'Flatten PDF forms and comments into the page.',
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
  },
  {
    slug: 'watermark-pdf',
    title: 'Watermark PDF: Add a Watermark to PDF Free — ReadyDoc',
    description:
      'Add a text watermark to every page of a PDF, or only some pages. Choose diagonal, tiled, or corner styles. Free, in your browser, no uploads.',
    badge: 'Watermark PDF',
    headline: 'Add a text watermark to any PDF.',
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
      { label: 'Tune it', detail: 'Change opacity, angle, size, and color, and drag the mark into place.' },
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
    relatedGuideTitle: 'How to Watermark an ID Card Copy Without Hiding Key Fields',
  },
  {
    slug: 'compress-pdf-to-200kb',
    title: 'Compress PDF to 200KB Free in Your Browser — ReadyDoc',
    description:
      'Compress a PDF or scan to under 200 KB for upload forms with strict limits. Free, in-browser, and nothing is uploaded.',
    badge: 'Compress to 200 KB',
    headline: 'Compress a PDF to under 200 KB.',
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
        question: 'Will the text still be selectable after compressing?',
        answer:
          'No. ReadyDoc rebuilds each page as a compressed image to hit the size exactly. The text looks the same but can no longer be selected.',
      },
    ],
    relatedGuideSlug: 'compress-pdf-portal-limits',
    relatedGuideTitle: 'How to Compress a PDF Under 500 KB or 1 MB Without Blurry Text',
  },
  {
    slug: 'compress-pdf-to-100kb',
    title: 'Compress PDF to 100KB Free in Your Browser — ReadyDoc',
    description:
      'Compress a PDF or document scan to under 100 KB for strict upload limits. Free, in-browser, and nothing is uploaded.',
    badge: 'Compress to 100 KB',
    headline: 'Compress a PDF to under 100 KB.',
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
  },
  {
    slug: 'watermark-photo',
    title: 'Watermark Photo Online: Free Watermark Maker — ReadyDoc',
    description:
      'Add a text watermark to photos for free in your browser. Tiled, diagonal, or corner marks, then save as JPG or PNG. No uploads, no sign-up.',
    badge: 'Watermark Photo',
    headline: 'Add a text watermark to your photos.',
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
          'Not yet. ReadyDoc adds text watermarks only. You can set the text, font size, color, opacity, and angle.',
      },
      {
        question: 'Does the watermark maker add its own branding?',
        answer:
          'No. Only your watermark is added, and the photos never leave your browser.',
      },
    ],
    relatedGuideSlug: 'strip-exif-gps-from-id-photos',
    relatedGuideTitle: 'Strip Hidden GPS Coordinates & Camera EXIF From Document Photos',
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
  { slug: 'watermark-id-online', label: 'Watermark ID Card' },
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
  { href: '/compress-pdf-under-1mb/', label: 'Compress PDF Under 1 MB' },
  { href: '/compress-pdf-under-500kb/', label: 'Compress PDF Under 500 KB' },
  { href: '/heic-to-pdf-offline/', label: 'HEIC to PDF' },
  { href: '/png-to-pdf/', label: 'PNG & JPG to PDF' },
  { href: '/combine-id-front-and-back-pdf/', label: 'Combine ID PDF' },
  { href: '/crop-pdf/', label: 'Crop PDF' },
  { href: '/rotate-pdf/', label: 'Rotate PDF' },
];
