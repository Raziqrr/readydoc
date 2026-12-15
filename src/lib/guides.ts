export interface GuideSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  codeExample?: string;
}

export interface GuideFaq {
  question: string;
  answer: string;
}

export interface GuideEntry {
  slug: string;
  category: string;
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
    category: 'Security Guide',
    title: 'How to Watermark and Redact an ID Safely',
    seoTitle: 'How to Watermark an ID Safely Without Blocking Key Fields — ReadyDoc',
    description:
      'Use diagonal cross-line marks, tiled grids, and flattened black boxes to protect passports, national IDs, and payslips in your browser.',
    publishedAt: '2026-12-15',
    updatedAt: '2026-12-16',
    readMinutes: 4,
    ctaLabel: 'Watermark an ID in ReadyDoc →',
    sections: [
      {
        heading: '1. Layer a Cross-Line Band With a Light Full-Page Grid',
        paragraphs: [
          'A single corner stamp can be cropped off in seconds by anyone with a phone screenshot tool. Combine one primary Cross-line (or Diagonal) watermark naming the purpose with a light Tiled grid set around 18–28% opacity across the entire sheet.',
          'Keep opacity high enough to remain unmistakable on screenshots, while keeping facial features, names, and expiration dates clearly readable.',
        ],
        codeExample: 'FOR VERIFICATION ONLY · TO: ACME REALTY · 16 DEC 2026',
      },
      {
        heading: '2. Name the Exact Recipient and Date',
        paragraphs: [
          'Generic text like "CONFIDENTIAL" or "COPY" stops nobody from reusing your scan at another lender or telecom counter. Always name the company or purpose and the date you sent the copy.',
        ],
        bullets: [
          'Rental application: "TENANCY CHECK ONLY · LANDLORD NAME · DATE"',
          'Mobile carrier / fiber signup: "TELCO ACTIVATION ONLY · PROVIDER · DATE"',
          'Employer onboarding: "HR VERIFICATION ONLY · COMPANY · DATE"',
        ],
      },
      {
        heading: '3. Cover Sensitive Digits With Solid Boxes, Not Blur',
        paragraphs: [
          'Soft Gaussian blur leaves enough pixel statistics behind for sharpening filters to recover digits. Draw solid black or dark slate boxes over numbers the recipient does not need — such as back-of-card security codes, full account numbers, or irrelevant transaction totals.',
          'ReadyDoc flattens every page into rasterized canvas pixels before creating a PDF or image, so hidden digits leave zero selectable text behind.',
        ],
      },
      {
        heading: '4. Strip Camera Location Tags Before Sending',
        paragraphs: [
          'Smartphone photos embed GPS coordinates, camera model, and timestamps inside EXIF headers. Re-encoding each image through a fresh canvas buffer strips those metadata headers cleanly before export.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Does adding a watermark make an ID copy invalid for KYC?',
        answer:
          'Most landlords, employers, telecoms, and manual verification desks accept a purpose watermark as long as your full name, photo, and ID number remain readable. Avoid placing heavy solid lines across the face photo or barcode.',
      },
      {
        question: 'Should I cover my ID number when sending a copy?',
        answer:
          'Check what the recipient actually requires. For bank statements or utility bills used solely as address proof, blocking account balances and transaction rows with solid black boxes is standard practice.',
      },
      {
        question: 'Are files uploaded to ReadyDoc servers to add watermarks?',
        answer:
          'No. Every decode, watermark, redaction burn, and PDF export runs directly inside your browser memory.',
      },
    ],
  },
  {
    slug: 'compress-pdf-portal-limits',
    category: 'Portal Prep',
    title: 'How to Shrink IDs and PDFs Under 1 MB Cleanly',
    seoTitle: 'Shrink PDFs and ID Scans Under 500 KB or 1 MB — ReadyDoc Guide',
    description:
      'Compress multi-page PDFs and high-resolution phone scans to pass strict 500 KB, 1 MB, and 2 MB upload caps without unreadable digits.',
    publishedAt: '2026-12-15',
    updatedAt: '2026-12-16',
    readMinutes: 4,
    ctaLabel: 'Compress a File Under 1 MB →',
    sections: [
      {
        heading: '1. Why Government and Rental Portals Reject Phone Scans',
        paragraphs: [
          'Modern phone cameras save 12 MP to 48 MP photos weighing 4 MB to 10 MB per side. Portal upload validators often cap uploads at 500 KB, 1 MB, or 2 MB per file to protect form servers.',
        ],
      },
      {
        heading: '2. Crop Desk Margins First',
        paragraphs: [
          'Every pixel of wooden table, carpet, or blank wall around your document consumes JPEG bytes. Before adjusting target file size, open the Crop tool and pull the frame tightly around the card or paper edges.',
        ],
      },
      {
        heading: '3. Let Byte-Target Search Tune Quality Before Shrinking Pixels',
        paragraphs: [
          'Blindly resizing an image to 600 px makes micro-text blurry. In ReadyDoc, set your exact limit in KB (such as 500 KB or 1000 KB). ReadyDoc binary-searches JPEG quality first at full legible resolution, stepping down resolution only if JPEG quality alone cannot fit the cap.',
        ],
        bullets: [
          'Single-page ID scan: 500 KB or 1 MB stays crisp at 1400–2200 px.',
          'Multi-page statement (4–8 pages): use 2 MB if permitted, or split packs when long edges drop below 900 px.',
          'PNG vs PDF: choose PDF or JPG when fitting strict KB limits; lossless PNG is best only when a portal explicitly demands PNG.',
        ],
      },
    ],
    faqs: [
      {
        question: 'What is the minimum resolution to keep ID text readable?',
        answer:
          'Keeping the longest page edge at or above 1200 px keeps 10 pt document print sharp. ReadyDoc warns you automatically if aggressive byte limits push any exported page below 900 px.',
      },
      {
        question: 'Does flattening a PDF remove bloated embedded fonts and scans?',
        answer:
          'Yes. Rebuilding each page as a clean, size-tuned JPEG page inside a fresh PDF strips redundant scan streams, embedded metadata, and invisible annotation bloat.',
      },
    ],
  },
  {
    slug: 'cross-line-palang-id',
    category: 'Regional Compliance',
    title: 'Cross-Line (Palang) Watermark for MyKad, IC & NRIC',
    seoTitle: 'How to Palang MyKad / IC / NRIC Safely (Cross-Line Watermark) — ReadyDoc',
    description:
      'Add a two-line diagonal Palang watermark with purpose text and date across MyKad, NRIC, or national ID copies directly on your phone.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 4,
    ctaLabel: 'Add a Palang Mark Now →',
    sections: [
      {
        heading: '1. What a Cross-Line (Palang) Mark Does',
        paragraphs: [
          'Across Malaysia and Singapore, drawing two parallel diagonal ink lines at the top-left or corner of a MyKad or NRIC copy with the intended use written between the rails is commonly called adding a "palang". It signals immediately to any teller or reviewer that the photocopy or image is authorized for one transaction only.',
        ],
        codeExample: 'UNTUK KEGUNAAN BANK SAHAJA · MAYBANK LOAN · 16 DEC 2026',
      },
      {
        heading: '2. Avoid Blocking Biometric Fields on IC / MyKad / NRIC',
        paragraphs: [
          'Bank and government counters reject copies where ink covers the 12-digit IC number, portrait photo, hologram area, or residential address. Position the Cross-line pair over the corner white space or shoulder edge, and drag it directly on the canvas until key fields sit clear.',
        ],
        bullets: [
          'Keep Cross-line stroke between 2 px and 4 px for clean visibility.',
          'Use 45% to 65% crimson, cobalt, or slate ink so both text and lines photograph clearly on printed copies too.',
          'If sending digitally, pair the corner Cross-line with a faint 18% opacity Tiled grid layer so the corner cannot be cropped away.',
        ],
      },
      {
        heading: '3. Cover Only What Is Appropriate (Optional Redaction)',
        paragraphs: [
          'Unless a portal explicitly asks for unredacted front and back images, never leave third-party forms open to reuse. For income proofs paired with your IC, cover unrelated bank balances or salary lines before exporting a single PDF pack.',
        ],
      },
    ],
    faqs: [
      {
        question: 'What angle works best for a corner Cross-line (palang) mark?',
        answer:
          'Angles between -35 degrees and -45 degrees match the traditional top-left corner band while leaving the center photo and ID number uncovered.',
      },
      {
        question: 'Can I place different marks on front vs back pages?',
        answer:
          'Yes. Use the page eye toggle on any thumbnail in the strip to mute a watermark on specific pages, or assign a custom page range like 1, 3-5 inside each watermark layer.',
      },
    ],
  },
  {
    slug: 'redact-bank-statement-safely',
    category: 'Privacy & Redaction',
    title: 'How to Black Out Private Info on Bank Statements & Payslips',
    seoTitle: 'Safely Black Out Bank Account Numbers & Payslips (True Flattening) — ReadyDoc',
    description:
      'Avoid reversible PDF black boxes and weak blur tools. Burn permanent pixel redactions over account numbers and transaction lines locally.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 4,
    ctaLabel: 'Redact a Statement Privately →',
    sections: [
      {
        heading: '1. Why Drawing a Black Shape in a Normal PDF Editor Leaks Data',
        paragraphs: [
          'Many PDF viewers simply place a black rectangle annotation on top of underlying text. Anyone opening the file can highlight and copy the hidden bank account number or delete the black shape in seconds.',
        ],
      },
      {
        heading: '2. How True Pixel Flattening Protects You',
        paragraphs: [
          'ReadyDoc renders each page to an offscreen bitmap canvas, overwrites covered coordinates with solid opaque pixels (black, white, slate, navy, or custom ink), and writes a clean flat image back into the exported PDF. No vector text or annotation objects survive inside the output file.',
        ],
        bullets: [
          'Draw cover boxes over full account numbers (often leaving the last 4 digits visible when verification requires matching).',
          'Hide unrelated card purchases, transfers, or employer bank routing lines when submitting statements purely as address or residency proof.',
          'Use solid fills over sensitive digits; reserve pixelate blur only for background bystanders or non-numeric context.',
        ],
      },
      {
        heading: '3. Verify the Export Yourself in 3 Seconds',
        paragraphs: [
          'Open the downloaded PDF and try pressing Ctrl+F or dragging your cursor across a covered line. Because the exported file is flattened, text selection finds nothing beneath the box.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Can anyone undo a ReadyDoc redaction box after I download the PDF?',
        answer:
          'No. The original file stays untouched on your device, while the downloaded copy contains flattened rasterized pixels with those covered areas permanently replaced.',
      },
      {
        question: 'Can I match the paper background color instead of using black bars?',
        answer:
          'Yes. In Draw box mode you can switch any cover box between Black, White, Slate, Navy, a custom hex color picker, or Blur.',
      },
    ],
  },
  {
    slug: 'passport-copy-watermark',
    category: 'Travel & Visas',
    title: 'How to Watermark a Passport Scan for Hotels, Rentals, or Visas',
    seoTitle: 'Watermark a Passport Copy Safely for Rentals, Visas & Hotels — ReadyDoc',
    description:
      'Protect passport bio pages from identity theft without covering the Machine Readable Zone (MRZ) or portrait photo.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 4,
    ctaLabel: 'Prepare a Passport Copy →',
    sections: [
      {
        heading: '1. Never Cover the Two-Line MRZ Strip at the Bottom',
        paragraphs: [
          'Airlines, visa centers, and border portals use OCR scanners to read the two lines of `<<<` characters along the bottom edge of your passport bio page. Heavy lines over those characters cause automated rejections.',
        ],
      },
      {
        heading: '2. Best Watermark Placement on a Passport Page',
        paragraphs: [
          'Place a corner Cross-line or medium Diagonal banner diagonally across the center margin or upper half, avoiding both your eyes and the bottom MRZ block. Set opacity around 35% to 50% so background security guilloche patterns and fields stay crisp.',
        ],
        bullets: [
          'Include hotel/agency name and check-in or submission month in the mark text.',
          'Crop out dark desk borders around the open booklet before exporting.',
          'Export as PDF or JPG under 1 MB or 2 MB depending on the embassy upload form.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Do embassies reject watermarked passport copies?',
        answer:
          'Official government visa portals sometimes require unwatermarked scans — check portal instructions before submitting. For private landlords, apartment bookings, car rentals, and coworking spaces, purpose-tagged watermarks are strongly recommended.',
      },
    ],
  },
  {
    slug: 'heic-iphone-photo-to-pdf',
    category: 'File Conversion',
    title: 'Convert iPhone HEIC Document Photos Into a Clean Portal PDF',
    seoTitle: 'Convert iPhone HEIC Document Photos to PDF Locally — ReadyDoc',
    description:
      'Turn Apple HEIC photos of IDs, receipts, and forms into standard watermarked PDFs or JPGs without uploading private photos to converters.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 3,
    ctaLabel: 'Convert HEIC in Browser →',
    sections: [
      {
        heading: '1. Why Upload Portals Reject .HEIC Files',
        paragraphs: [
          'iPhones shoot photos in High Efficiency Image Container (.heic) by default to save phone storage. Most government forms, HR portals, and Windows desktop workflows still accept only PDF, JPG, or PNG.',
        ],
      },
      {
        heading: '2. Convert, Rotate, Crop, and Shrink in One Pass',
        paragraphs: [
          'Drop one or more `.heic` or `.heif` photos straight into ReadyDoc. The local HEIC decoder converts each frame inside browser memory, respects EXIF orientation automatically, lets you rotate sideways shots or crop background table clutter, and saves a portal-ready PDF or JPG.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Why avoid free online HEIC-to-PDF websites for ID cards?',
        answer:
          'Online converter websites require uploading your private photos to third-party servers, often with unclear retention policies. Decoding HEIC inside your own browser guarantees the image never leaves your device.',
      },
    ],
  },
  {
    slug: 'strip-exif-gps-from-id-photos',
    category: 'Privacy Basics',
    title: 'Why You Should Strip Camera EXIF & GPS Data From ID Photos',
    seoTitle: 'Strip EXIF & GPS Location From Document Photos Before Uploading — ReadyDoc',
    description:
      'Phone photos of tax forms, IDs, and apartments contain hidden GPS coordinates and device metadata. Learn how re-encoding removes it.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 3,
    ctaLabel: 'Strip Metadata & Export Cleanly →',
    sections: [
      {
        heading: '1. What Hidden Data Lives Inside a Raw Phone Photo',
        paragraphs: [
          'Whenever you snap a photo of a document on iOS or Android, the JPEG or HEIC header typically embeds exact latitude/longitude GPS coordinates (often your home address), phone hardware model, lens parameters, and exact second-by-second capture timestamps.',
        ],
      },
      {
        heading: '2. How Browser Canvas Export Strips EXIF Automatically',
        paragraphs: [
          'When ReadyDoc decodes a photo and draws it onto a fresh HTML Canvas before encoding the exported JPG, PNG, or PDF, only raw color pixels carry over. Camera EXIF, GPS tags, and thumbnail previews stored in the original file header are discarded completely.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Does ReadyDoc remove EXIF data on JPG, PNG, and PDF exports?',
        answer:
          'Yes. Every export format runs through the same browser pixel compositor, so original camera EXIF/GPS headers are never copied into the downloaded file.',
      },
    ],
  },
  {
    slug: 'combine-front-back-id-one-pdf',
    category: 'Document Formatting',
    title: 'How to Put the Front and Back of an ID Into One PDF',
    seoTitle: 'Combine Front and Back of an ID Card Into One PDF (< 1 MB) — ReadyDoc',
    description:
      'Merge front and back ID photos onto clean pages in order, watermark both sides consistently, and export one compact PDF.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 3,
    ctaLabel: 'Combine Front & Back ID Now →',
    sections: [
      {
        heading: '1. Drop Both Sides Together and Reorder in One Click',
        paragraphs: [
          'Many verification portals provide only a single upload button for your entire national ID, driver license, or insurance card. Drop both front and back photos into ReadyDoc at once, click left/right arrows in the top thumbnail strip if they loaded backward, and crop excess background on each side.',
        ],
      },
      {
        heading: '2. Apply Consistent Protection Across Both Pages',
        paragraphs: [
          'With Page Scope set to All pages, your watermark layers automatically protect both the front and back of the card. If the back contains an address or barcode you want readable, mute the watermark on page 2 with one click on its eye icon while leaving page 1 marked.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Can I mix JPG photos and existing PDF pages in one combined PDF?',
        answer:
          'Yes. You can drop JPG, PNG, HEIC, and existing PDFs together, arrange their order in the page strip, and export them combined into a single PDF under your size cap.',
      },
    ],
  },
];

export function getGuideBySlug(slug: string): GuideEntry | undefined {
  return GUIDES.find((g) => g.slug === slug);
}
