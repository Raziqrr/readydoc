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
}

export const TOOL_LANDINGS: ToolLandingConfig[] = [
  {
    slug: 'watermark-id-online',
    title: 'Watermark ID & Documents Online Privately (Zero Uploads) — ReadyDoc',
    description:
      'Add diagonal cross-line watermarks, full-page tiled grids, or corner seals to passports, driver licenses, and IDs directly in your browser.',
    badge: 'Watermark ID',
    headline: 'Watermark IDs and scans without uploading files.',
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
    ],
    relatedGuideSlug: 'cross-line-watermark-id',
    relatedGuideTitle: 'Cross-Line Corner Watermarks for National IDs',
  },
  {
    slug: 'compress-pdf-under-1mb',
    title: 'Compress PDF & Scans Under 1 MB Offline in Browser — ReadyDoc',
    description:
      'Shrink multi-page PDFs and high-res document photos under 500 KB, 1 MB, or 2 MB upload portal caps locally without blur.',
    badge: 'Compress < 1 MB',
    headline: 'Compress PDFs and scans strictly under 1 MB.',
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
    ],
    relatedGuideSlug: 'compress-pdf-portal-limits',
    relatedGuideTitle: 'Shrink Phone Photos & PDFs Strictly Under 500 KB or 1 MB',
  },
  {
    slug: 'compress-pdf-under-500kb',
    title: 'Compress PDF & Scans Strictly Under 500 KB in Browser — ReadyDoc',
    description:
      'Shrink heavy document photos and PDF pages strictly under a 500 KB portal cap locally while preserving crisp printed text.',
    badge: 'Compress < 500 KB',
    headline: 'Fit strict 500 KB upload limits locally.',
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
    ],
    relatedGuideSlug: 'compress-pdf-portal-limits',
    relatedGuideTitle: 'Shrink Phone Photos & PDFs Strictly Under 500 KB or 1 MB',
  },
  {
    slug: 'black-out-pdf-permanently',
    title: 'Black Out PDF & Statement Digits Permanently (Flattened) — ReadyDoc',
    description:
      'Cover account numbers, salaries, or personal IDs with irreversible flattened solid cover boxes locally. Zero recoverable PDF text.',
    badge: 'Permanent Redact',
    headline: 'Black out private digits with zero recoverable text.',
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
    title: 'Convert iPhone HEIC Photos to PDF Offline (No Uploads) — ReadyDoc',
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
    title: 'Watermark a Passport Scan Without Blocking the MRZ Zone — ReadyDoc',
    description:
      'Add purpose-and-date corner watermarks to passport copies for hotels, car rentals, and landlords while keeping the bottom MRZ strip scannable.',
    badge: 'Passport Watermark',
    headline: 'Watermark passport scans without breaking the MRZ strip.',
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
    title: 'Strip EXIF & GPS Location From Document Photos Locally — ReadyDoc',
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
];
