export type GuideVisualKind =
  | 'layers'
  | 'size-budget'
  | 'cross-line'
  | 'flatten-redact'
  | 'passport-mrz'
  | 'heic-pdf'
  | 'exif-strip'
  | 'front-back'
  | 'image-pdf'
  | 'rotate-crop';

export interface GuideSection {
  heading: string;
  summary: string;
  bullets?: string[];
  copyTemplate?: string;
}

export interface GuideFaq {
  question: string;
  answer: string;
}

export interface GuideEntry {
  slug: string;
  category: string;
  visual: GuideVisualKind;
  title: string;
  seoTitle: string;
  description: string;
  publishedAt: string;
  updatedAt: string;
  readMinutes: number;
  sections: GuideSection[];
  faqs: GuideFaq[];
  ctaLabel: string;
}

export const GUIDES: GuideEntry[] = [
  {
    slug: 'watermark-id-safely',
    category: 'Identity & KYC',
    visual: 'layers',
    title: 'Watermark & Redact an ID Copy Without Hiding Key Fields',
    seoTitle: 'How to Watermark an ID Safely Without Blocking Key Fields — ReadyDoc',
    description:
      'Combine a corner cross-line band, a subtle tiled grid, and permanent black cover boxes before sharing IDs or leases.',
    publishedAt: '2026-12-15',
    updatedAt: '2026-12-16',
    readMinutes: 3,
    ctaLabel: 'Open ReadyDoc Studio',
    sections: [
      {
        heading: '1. Pair Two Marks Instead of One',
        summary:
          'Corner stamps are easy to crop out. Stack one visible Cross-line mark with a faint 22% Tiled grid over empty space so cropping breaks the page.',
        copyTemplate: 'FOR VERIFICATION ONLY · TO: ACME REALTY · 16 DEC 2026',
      },
      {
        heading: '2. Name the Recipient and Date',
        summary:
          'Skip generic labels like CONFIDENTIAL. Always state who requested the file and the date you sent it.',
        bullets: [
          'Rental check: "TENANCY APPLICATION ONLY · LANDLORD · 16 DEC 2026"',
          'Telecom plan: "MOBILE ACTIVATION ONLY · CARRIER · 16 DEC 2026"',
          'Employer HR: "ONBOARDING CHECK ONLY · COMPANY · 16 DEC 2026"',
        ],
      },
      {
        heading: '3. Prefer Solid Cover Boxes for Sensitive Digits',
        summary:
          'ReadyDoc includes both solid fill boxes (Black, White, Slate, Navy) and large-block pixel Blur. For ID numbers, account digits, or signatures, solid cover boxes overwrite every pixel value permanently; reserve Blur for non-critical background areas.',
      },
    ],
    faqs: [
      {
        question: 'Will a watermark get my ID rejected for manual verification?',
        answer:
          'Most landlords, employers, and support desks accept purpose watermarks when your photo, full name, and ID number remain unobstructed.',
      },
      {
        question: 'Do any documents leave my browser?',
        answer:
          'No. Decoding, watermarking, redaction burning, and PDF export all run in your own browser memory.',
      },
    ],
  },
  {
    slug: 'cross-line-watermark-id',
    category: 'ID Formatting',
    visual: 'cross-line',
    title: 'Cross-Line Corner Watermarks for National IDs & Driver Licenses',
    seoTitle: 'Add Diagonal Cross-Line Corner Watermarks to National IDs — ReadyDoc',
    description:
      'Place clean parallel diagonal lines across the corner of an ID photo with purpose and date while keeping biometric fields clear.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 3,
    ctaLabel: 'Add Cross-Line Mark',
    sections: [
      {
        heading: '1. Place Lines Across the Corner Shoulder or White Space',
        summary:
          'Two parallel lines at roughly -38° communicate single-use authorization immediately without blocking your face, date of birth, or document number.',
        copyTemplate: 'LOAN VERIFICATION ONLY · METRO BANK · 16 DEC 2026',
      },
      {
        heading: '2. Keep Biometrics and Barcodes Uncovered',
        summary:
          'Automated and human reviewers reject scans when dark ink crosses eye level, holograms, or MRZ codes. Drag the watermark directly on the ReadyDoc canvas until critical text sits clean.',
        bullets: [
          'Stroke weight: 2–3.5 px for crisp contrast without overpowering print.',
          'Opacity: 45–60% crimson or cobalt reads clearly on both screens and office printers.',
        ],
      },
    ],
    faqs: [
      {
        question: 'What angle works best for a corner cross-line watermark?',
        answer:
          'Angles between -35° and -45° tuck neatly across upper-left or lower-right margins while keeping center fields untouched.',
      },
      {
        question: 'Can I apply watermarks only on the front side?',
        answer:
          'Yes. Click the eye icon on any page card in the top strip to mute marks on that page, or set a custom page range like "1, 3-5".',
      },
    ],
  },
  {
    slug: 'compress-pdf-portal-limits',
    category: 'File Size Caps',
    visual: 'size-budget',
    title: 'Shrink Phone Photos & PDFs Strictly Under 500 KB or 1 MB',
    seoTitle: 'Shrink PDFs and Document Scans Under 500 KB or 1 MB Locally — ReadyDoc',
    description:
      'Fit strict government, rental, and portal upload limits while keeping small printed digits crisp and legible.',
    publishedAt: '2026-12-15',
    updatedAt: '2026-12-16',
    readMinutes: 3,
    ctaLabel: 'Compress File Under 1 MB',
    sections: [
      {
        heading: '1. Crop Desk Background First',
        summary:
          'Empty wooden tables and desk shadows around a sheet waste up to 40% of your file bytes. Trim tight edges with Crop before exporting.',
      },
      {
        heading: '2. Optimize JPEG Quality Before Shrinking Pixels',
        summary:
          'Blind downscaling turns 10 pt text blurry. ReadyDoc tunes JPEG quality per page toward your exact KB target and only lowers pixel dimensions if required.',
        bullets: [
          'Single ID scan: 500 KB or 1 MB stays readable above 1400 px.',
          'Multi-page packs (4–8 sheets): target 2 MB if the portal permits, or split above 8 pages.',
        ],
      },
    ],
    faqs: [
      {
        question: 'How does ReadyDoc protect text legibility under tight caps?',
        answer:
          'ReadyDoc alerts you automatically if hitting a strict byte limit pushes any page long edge below 900 px.',
      },
    ],
  },
  {
    slug: 'redact-bank-statement-safely',
    category: 'Permanent Redaction',
    visual: 'flatten-redact',
    title: 'Black Out Bank Account Numbers Permanently (No Recoverable Text)',
    seoTitle: 'Black Out Bank Statements Permanently in Your Browser — ReadyDoc',
    description:
      'Replace reversible PDF rectangles with irreversible flattened pixel cover boxes before sending statements for address or income checks.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 3,
    ctaLabel: 'Redact a Statement',
    sections: [
      {
        heading: '1. Why Normal PDF Boxes Leak Account Numbers',
        summary:
          'Standard PDF annotation tools layer a vector rectangle above live text. Anyone receiving the file can press Ctrl+F or highlight-copy numbers right underneath.',
      },
      {
        heading: '2. Burn Cover Boxes Directly Into Raster Pixels',
        summary:
          'ReadyDoc draws solid fill boxes (black, white, slate, navy, or custom ink) directly onto bitmap canvas frames before assembling your new PDF.',
        bullets: [
          'Cover full IBAN/account digits while leaving your name, bank logo, and address visible.',
          'Hide unrelated line-item spending before apartment or visa reviews.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Can a recipient remove ReadyDoc black boxes in Preview or Acrobat?',
        answer:
          'No. Because pages export as newly flattened images inside a fresh PDF container, underlying vector text is discarded completely.',
      },
    ],
  },
  {
    slug: 'passport-copy-watermark',
    category: 'Travel & Visas',
    visual: 'passport-mrz',
    title: 'Watermark a Passport Bio Page Without Blocking the MRZ Zone',
    seoTitle: 'Watermark a Passport Scan Safely Without Breaking OCR — ReadyDoc',
    description:
      'Protect passport scans for hotel bookings, car rentals, and leases while leaving the bottom two-line OCR strip readable.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 3,
    ctaLabel: 'Prepare Passport Copy',
    sections: [
      {
        heading: '1. Keep the Bottom <<< Zone Completely Clear',
        summary:
          'Travel desks and booking systems parse the bottom two Machine Readable Zone lines automatically. Heavy strokes across that strip trigger instant scan errors.',
      },
      {
        heading: '2. Aim Text Across the Upper Margin or Center Seam',
        summary:
          'Use 35–48% opacity across the upper half or corner margin naming the property, airline, or date.',
      },
    ],
    faqs: [
      {
        question: 'Should I watermark government embassy portal uploads?',
        answer:
          'Check portal instructions first — official visa agencies often require unwatermarked scans, whereas hotels, landlords, and rental counters welcome purpose marks.',
      },
    ],
  },
  {
    slug: 'heic-iphone-photo-to-pdf',
    category: 'Format Fix',
    visual: 'heic-pdf',
    title: 'Turn iPhone HEIC Document Photos Into Standard Portal PDFs',
    seoTitle: 'Convert iPhone HEIC Document Photos to PDF Without Uploading — ReadyDoc',
    description:
      'Decode Apple HEIC images locally, fix orientation, trim desk margins, and download compact PDFs or JPGs accepted anywhere.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 2,
    ctaLabel: 'Convert HEIC Locally',
    sections: [
      {
        heading: '1. Skip Third-Party Upload Converters for Sensitive Photos',
        summary:
          'Uploading tax forms or ID photos to unknown web converters exposes private scans to third-party servers. ReadyDoc decodes .heic and .heif locally in JavaScript.',
      },
      {
        heading: '2. Fix Rotation and Pack Into One PDF',
        summary:
          'Drop multiple iPhone shots together, rotate sideways frames 90°, crop excess background, and download a single clean PDF.',
      },
    ],
    faqs: [
      {
        question: 'Does HEIC conversion keep portrait orientation straight?',
        answer:
          'Yes. ReadyDoc reads embedded EXIF orientation tags when decoding so vertical shots land upright automatically.',
      },
    ],
  },
  {
    slug: 'strip-exif-gps-from-id-photos',
    category: 'Metadata Privacy',
    visual: 'exif-strip',
    title: 'Strip Hidden GPS Coordinates & Camera EXIF From Document Photos',
    seoTitle: 'Strip EXIF & GPS Location From ID Photos in Your Browser — ReadyDoc',
    description:
      'Smartphone document snapshots embed home GPS coordinates and hardware serials. Learn how local canvas export wipes every header.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 2,
    ctaLabel: 'Clean Photo Metadata',
    sections: [
      {
        heading: '1. What Raw Camera Photos Leak by Default',
        summary:
          'Every standard phone JPEG or HEIC stores capture coordinates (often your apartment or office), device model, lens info, and second-level timestamps inside EXIF headers.',
      },
      {
        heading: '2. Fresh Canvas Encoding Drops All Headers',
        summary:
          'Drawing pixels onto a clean HTML Canvas buffer copies only color values into your exported JPG, PNG, or PDF. Original EXIF blocks never enter the saved file.',
      },
    ],
    faqs: [
      {
        question: 'Are GPS tags removed across PDF, JPG, and PNG exports?',
        answer:
          'Yes. Every export format originates from the same clean canvas render pipeline.',
      },
    ],
  },
  {
    slug: 'combine-front-back-id-one-pdf',
    category: 'Multi-Page Pack',
    visual: 'front-back',
    title: 'Combine Front and Back ID Photos Into One Clean PDF',
    seoTitle: 'Combine Front and Back of an ID Card Into One PDF (< 1 MB) — ReadyDoc',
    description:
      'Merge front and back ID snapshots onto ordered pages, trim excess desk clutter, and export one size-capped PDF.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 2,
    ctaLabel: 'Combine ID Pages',
    sections: [
      {
        heading: '1. Drop Both Sides and Reorder in One Click',
        summary:
          'Portals often provide only one upload slot for front and back scans. Drop both photos together, reorder with left/right arrows, and crop each frame neatly.',
      },
      {
        heading: '2. Mark Page 1, Page 2, or Both Consistently',
        summary:
          'Apply one watermark across all pages automatically, or mute the watermark on page 2 with a single click when the back barcode must stay uncovered.',
      },
    ],
    faqs: [
      {
        question: 'Can I combine existing PDFs with phone JPG or HEIC photos?',
        answer:
          'Yes. Drop PDF pages alongside JPG, PNG, or HEIC images into the same strip and export one unified PDF.',
      },
    ],
  },
];

export function getGuideBySlug(slug: string): GuideEntry | undefined {
  return GUIDES.find((g) => g.slug === slug);
}
