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
  ctaHref: string;
}

export const GUIDES: GuideEntry[] = [
  {
    slug: 'watermark-id-safely',
    ctaHref: '/watermark-id-online/',
    category: 'Identity & KYC',
    visual: 'layers',
    title: 'Watermark & Redact an ID Copy Without Hiding Key Fields',
    seoTitle: 'Watermark & Redact an ID Copy Safely — ReadyDoc',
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
    ctaHref: '/watermark-id-online/',
    category: 'ID Formatting',
    visual: 'cross-line',
    title: 'Cross-Line Corner Watermarks for National IDs & Driver Licenses',
    seoTitle: 'Cross-Line Watermarks for Personal IDs — ReadyDoc',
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
    ctaHref: '/compress-pdf-under-1mb/',
    category: 'File Size Caps',
    visual: 'size-budget',
    title: 'Shrink Phone Photos & PDFs Strictly Under 500 KB or 1 MB',
    seoTitle: 'Shrink PDFs Under 500 KB or 1 MB — ReadyDoc',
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
    ctaHref: '/black-out-pdf-permanently/',
    category: 'Permanent Redaction',
    visual: 'flatten-redact',
    title: 'Black Out Bank Account Numbers Permanently (No Recoverable Text)',
    seoTitle: 'Black Out Bank Statements Permanently — ReadyDoc',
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
    ctaHref: '/passport-watermark/',
    category: 'Travel & Visas',
    visual: 'passport-mrz',
    title: 'Watermark a Passport Bio Page Without Blocking the MRZ Zone',
    seoTitle: 'Watermark a Passport Copy Without MRZ — ReadyDoc',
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
    ctaHref: '/heic-to-pdf-offline/',
    category: 'Format Fix',
    visual: 'heic-pdf',
    title: 'Turn iPhone HEIC Document Photos Into Standard Portal PDFs',
    seoTitle: 'Convert iPhone HEIC Photos to PDF — ReadyDoc',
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
    ctaHref: '/strip-exif-gps-photos/',
    category: 'Metadata Privacy',
    visual: 'exif-strip',
    title: 'Strip Hidden GPS Coordinates & Camera EXIF From Document Photos',
    seoTitle: 'Strip EXIF & GPS From ID Photos — ReadyDoc',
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
    ctaHref: '/combine-id-front-and-back-pdf/',
    category: 'Multi-Page Pack',
    visual: 'front-back',
    title: 'Combine Front and Back ID Photos Into One Clean PDF',
    seoTitle: 'Combine Front & Back ID Into One PDF — ReadyDoc',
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
  {
    slug: 'what-to-write-on-id-watermark',
    ctaHref: '/watermark-id-online/',
    category: 'Identity & KYC',
    visual: 'layers',
    title: 'What to Write on an ID Copy Watermark: Templates by Purpose',
    seoTitle: 'What to Write on an ID Copy Watermark — ReadyDoc',
    description:
      'Ready-made watermark lines for rentals, bank accounts, job applications and online seller checks, each with the recipient and the date.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 3,
    ctaLabel: 'Watermark My ID',
    sections: [
      {
        heading: '1. Use the Same Three Parts Every Time',
        summary:
          'A useful watermark says what the copy is for, who it is for, and when you sent it. A copy that names one purpose, one recipient and one date is much harder to reuse anywhere else.',
        copyTemplate: 'FOR [PURPOSE] ONLY · TO: [RECIPIENT] · [DATE]',
      },
      {
        heading: '2. Pick a Line for Your Purpose',
        summary:
          'Copy the line that fits, then swap in the real recipient and today\'s date before you export.',
        bullets: [
          'House rental: "TENANCY APPLICATION ONLY · TO: [LANDLORD OR AGENT] · [DATE]"',
          'Bank account: "ACCOUNT OPENING ONLY · TO: [BANK] · [DATE]"',
          'Job application: "EMPLOYMENT VERIFICATION ONLY · TO: [COMPANY] · [DATE]"',
          'Online seller check: "SELLER VERIFICATION ONLY · TO: [PLATFORM] · [DATE]"',
          'Phone line: "MOBILE LINE REGISTRATION ONLY · TO: [CARRIER] · [DATE]"',
        ],
      },
      {
        heading: '3. Keep It Readable and Off the Key Fields',
        summary:
          'Write the line in capitals, keep it short enough to read at a glance, and place it so your photo, full name and ID number stay clear. Repeat it as a faint tiled layer if you want cropping to be harder.',
      },
    ],
    faqs: [
      {
        question: 'Should I write "CONFIDENTIAL" on my ID copy?',
        answer:
          'It helps less than a specific line. "CONFIDENTIAL" does not say who the copy was for, so it can still be passed on. Name the purpose, the recipient and the date instead.',
      },
      {
        question: 'Do I need a new watermark for each recipient?',
        answer:
          'Yes. Export a fresh copy for every request, so each copy only matches the one place you sent it.',
      },
    ],
  },
  {
    slug: 'why-watermark-id-before-sending',
    ctaHref: '/watermark-id-online/',
    category: 'Identity & KYC',
    visual: 'cross-line',
    title: 'Why Watermark a Personal ID Copy Before Sharing It Online',
    seoTitle: 'Why Watermark a Personal ID Before Sending — ReadyDoc',
    description:
      'An unmarked photo of a personal ID can be saved and reused by anyone who receives it. A short purpose watermark limits what that copy can be used for.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 3,
    ctaLabel: 'Watermark My ID',
    sections: [
      {
        heading: '1. An Unmarked Copy Works for Anyone Who Has It',
        summary:
          'Once a personal ID photo is sent in a chat or email, it can be forwarded, saved and shown somewhere else. Nothing on a plain copy says where it was meant to go.',
      },
      {
        heading: '2. A Purpose Line Ties the Copy to One Request',
        summary:
          'Writing the purpose, the recipient and the date across the copy makes it obvious when the same image turns up somewhere it was never sent.',
        copyTemplate: 'TENANCY APPLICATION ONLY · TO: [AGENT] · [DATE]',
      },
      {
        heading: '3. Do It Without Uploading Your Personal ID Anywhere',
        summary:
          'Many watermark sites ask you to upload the photo first. ReadyDoc adds the watermark inside your browser, so the image never leaves your phone or laptop.',
        bullets: [
          'Open ReadyDoc and drop the personal ID photo or PDF.',
          'Type the purpose, recipient and date.',
          'Export and send the watermarked copy instead of the original.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Will a watermark stop my personal ID from being accepted?',
        answer:
          'Keep your photo, full name and ID number clear and most requests that only need a copy will accept it. If a recipient asks for an unmarked copy, ask them why before you send one.',
      },
      {
        question: 'Does ReadyDoc keep a copy of my personal ID?',
        answer:
          'No. The file is processed in your browser memory and is not uploaded to any server.',
      },
    ],
  },
  {
    slug: 'portal-file-caps',
    ctaHref: '/compress-pdf-under-1mb/',
    category: 'Upload Limits',
    visual: 'size-budget',
    title: 'Common Portal File Size Limits & Target Compression Settings',
    seoTitle: 'Portal PDF File Size Caps (100 KB–2 MB) — ReadyDoc',
    description:
      'Practical target file sizes for visa, government, HR, university, and banking upload forms—plus how to hit 100 KB, 200 KB, 500 KB, or 1 MB cleanly.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 4,
    ctaLabel: 'Compress Under Portal Limit',
    sections: [
      {
        heading: '1. Common Portal Ceilings by Document Type',
        summary:
          'Upload forms usually fail for one of two reasons: a 5 MB smartphone photo hits a 500 KB–2 MB byte cap, or an exported PDF still has uncompressed bitmaps.',
        bullets: [
          '100 KB – 200 KB: Strict scholarship, government, and single-page ID photo boxes (target 1 page, cropped tight).',
          '500 KB: Visa applications, embassy forms, and HR onboarding packets with 1–2 pages.',
          '1 MB – 2 MB: Banking KYC, property rental agreements, and multi-page supporting statements.',
        ],
      },
      {
        heading: '2. Leave a 5%–10% Safety Margin Below the Cap',
        summary:
          'Some portals measure MiB (1,048,576 bytes) while others enforce strict 1,000,000-byte or even 950 KB checks after base64 overhead. ReadyDoc targets strictly under decimal KB/MB limits (e.g., < 500,000 B or < 1,000,000 B) so uploads pass reliably.',
      },
      {
        heading: '3. Order of Operations for Sharp Text at Small Sizes',
        summary:
          'Always crop blank table edges and combine only necessary pages before applying compression.',
        bullets: [
          '100 KB target: Keep 1 page, crop empty desk borders first, check readability preview.',
          '200 KB target: Ideal for front + back ID combined on 1–2 cropped pages.',
          '500 KB – 1 MB target: Cleanly holds multi-page IDs, contracts, or bank statements.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Why did a 980 KB file fail a "1 MB max" upload form?',
        answer:
          'Some web forms wrap uploads in multipart encoding or enforce strict 1,000,000-byte / 500,000-byte caps including HTTP boundaries. Dropping your target slightly (for example 450 KB or 900 KB in Custom KB) leaves safe headroom.',
      },
      {
        question: 'Are portal compression presets processed offline?',
        answer:
          'Yes. ReadyDoc runs an iterative browser quality and resolution solver in local RAM with zero server uploads.',
      },
    ],
  },
];

export function getGuideBySlug(slug: string): GuideEntry | undefined {
  return GUIDES.find((g) => g.slug === slug);
}
