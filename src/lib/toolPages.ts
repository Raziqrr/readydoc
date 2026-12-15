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
    badge: 'WATERMARK ID',
    headline: 'Watermark IDs and scans without uploading files.',
    initialTab: 'watermark',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialExportFormat: 'pdf',
    initialTargetBytes: 1_000_000,
    visual: 'cross-line',
    highlights: [
      { label: '01 · Drag to place', detail: 'Position marks clear of your portrait, date of birth, or barcode.' },
      { label: '02 · Page range rules', detail: 'Apply different watermarks to selected pages or odd/even sheets.' },
      { label: '03 · Clean EXIF pixels', detail: 'Re-encoded in browser canvas so GPS location headers never export.' },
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
    badge: 'SHRINK < 1 MB',
    headline: 'Compress PDFs and scans strictly under portal caps.',
    initialTab: 'export',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialExportFormat: 'pdf',
    initialTargetBytes: 1_000_000,
    visual: 'size-budget',
    highlights: [
      { label: '01 · Exact KB target', detail: 'Tune output size under 500 KB, 1 MB, 2 MB, or any custom KB ceiling.' },
      { label: '02 · Crop desk edges', detail: 'Trim table borders first so more bytes go toward crisp text pixels.' },
      { label: '03 · Legibility alert', detail: 'Automatic warning whenever multi-page compression drops below 900 px.' },
    ],
    faqs: [
      {
        question: 'How does ReadyDoc shrink files below 1 MB accurately?',
        answer:
          'It binary-searches JPEG quality per page toward your exact byte target first, then steps down resolution only when needed to keep digits legible.',
      },
      {
        question: 'Can I shrink multi-page PDF packs offline?',
        answer:
          'Yes. Installed PWA caching and client-side PDF workers let compression run inside your browser without network uploads.',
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
    badge: 'PERMANENT REDACT',
    headline: 'Black out private digits with zero recoverable text.',
    initialTab: 'redact',
    initialToolMode: 'redact',
    initialWatermarkStyle: 'palang',
    initialExportFormat: 'pdf',
    initialTargetBytes: 1_000_000,
    visual: 'flatten-redact',
    highlights: [
      { label: '01 · Pixel flatten', detail: 'Burns solid black, white, or custom color boxes directly into raster pixels.' },
      { label: '02 · Snipping resize', detail: 'Drag 8 handles per box or press Delete/Arrow keys for pixel-exact coverage.' },
      { label: '03 · Zero text layers', detail: 'Exported PDFs discard underlying vector characters and annotations completely.' },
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
    badge: 'HEIC → PDF',
    headline: 'Convert iPhone HEIC document photos to clean PDFs.',
    initialTab: 'export',
    initialToolMode: 'preview',
    initialWatermarkStyle: 'palang',
    initialExportFormat: 'pdf',
    initialTargetBytes: null,
    visual: 'heic-pdf',
    highlights: [
      { label: '01 · Local HEIC decode', detail: 'Converts Apple .heic and .heif shots on-device without uploading photos.' },
      { label: '02 · Crop & rotate 90°', detail: 'Straighten sideways camera shots and merge multiple pages into one PDF.' },
      { label: '03 · Wipe GPS metadata', detail: 'Strips EXIF camera model and home coordinates automatically on export.' },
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
];
