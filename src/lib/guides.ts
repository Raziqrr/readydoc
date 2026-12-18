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
  | 'rotate-crop'
  | 'local-vs-cloud';

export interface GuideTable {
  caption?: string;
  headers: string[];
  rows: string[][];
}

export interface GuideLink {
  label: string;
  href: string;
}

export interface GuideSection {
  heading: string;
  summary: string;
  bullets?: string[];
  table?: GuideTable;
  copyTemplate?: string;
  links?: GuideLink[];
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
    title: 'How to Watermark an ID Card Copy Without Hiding Key Fields',
    seoTitle: 'How to Watermark an ID Card Copy Safely — ReadyDoc',
    description:
      'Watermark an ID card copy in five steps: name the recipient and date, keep your photo and number readable, and black out what they do not need.',
    publishedAt: '2026-12-15',
    updatedAt: '2026-12-18',
    readMinutes: 4,
    ctaLabel: 'Watermark My ID Card',
    sections: [
      {
        heading: '1. Watermark an ID Card in Five Steps',
        summary:
          'You can do this in any phone or computer browser. The card photo is processed on your device and never uploaded.',
        bullets: [
          'Open the Watermark ID Card tool and tap Choose files to pick the photo or PDF of your card.',
          'Pick a style in the Watermark tab: Cross-line for a classic two-line band, Tiled grid to cover the whole card lightly.',
          'Type the purpose, the recipient and the date (templates below).',
          'Drag the mark so your photo, full name and ID number stay readable.',
          'Export as PDF or JPG under 1 MB and send that copy, never the original photo.',
        ],
        links: [
          { label: 'Open the Watermark ID Card tool', href: '/watermark-id-online/' },
          { label: 'Watermark a passport copy', href: '/passport-watermark/' },
        ],
      },
      {
        heading: '2. Pair Two Marks Instead of One',
        summary:
          'Corner stamps are easy to crop out. Stack one visible Cross-line mark with a faint 22% Tiled grid over empty space so cropping breaks the page.',
        copyTemplate: 'FOR VERIFICATION ONLY · TO: ACME REALTY · 16 DEC 2026',
      },
      {
        heading: '3. Name the Recipient and Date',
        summary:
          'Skip generic labels like CONFIDENTIAL. Always state who requested the file and the date you sent it.',
        links: [
          { label: 'More watermark text templates by purpose', href: '/guides/what-to-write-on-id-watermark/' },
        ],
        bullets: [
          'Rental check: "TENANCY APPLICATION ONLY · LANDLORD · 16 DEC 2026"',
          'Telecom plan: "MOBILE ACTIVATION ONLY · CARRIER · 16 DEC 2026"',
          'Employer HR: "ONBOARDING CHECK ONLY · COMPANY · 16 DEC 2026"',
        ],
      },
      {
        heading: '4. Prefer Solid Cover Boxes for Sensitive Digits',
        summary:
          'ReadyDoc includes both solid fill boxes (Black, White, Slate, Navy) and large-block pixel Blur. For ID numbers, account digits, or signatures, solid cover boxes overwrite every pixel value permanently; reserve Blur for non-critical background areas.',
      },
      {
        heading: '5. Mistakes That Get an ID Copy Rejected or Reused',
        summary:
          'Most problems with watermarked ID cards come from one of these four habits.',
        bullets: [
          'Covering the face photo or ID number, so the person checking it cannot verify you.',
          'Writing only CONFIDENTIAL or COPY, with no recipient or date, so the copy works for anyone.',
          'Putting a single small mark in one corner, where it can be cropped off.',
          'Sending the original phone photo, which can still carry GPS location in its EXIF data.',
        ],
        links: [
          { label: 'Why watermark an ID before sending it', href: '/guides/why-watermark-id-before-sending/' },
          { label: 'Strip GPS and EXIF from photos', href: '/strip-exif-gps-photos/' },
        ],
      },
    ],
    faqs: [
      {
        question: 'How do I watermark an ID card for free?',
        answer:
          'Open the ReadyDoc Watermark ID Card tool, pick the photo of your card, type the recipient, purpose and date, place the mark clear of your photo and number, and download the copy. It is free and needs no sign-up.',
      },
      {
        question: 'Does a watermark stop someone misusing my ID copy?',
        answer:
          'Not completely. It ties the copy to one recipient, purpose and date, so reuse elsewhere is easier to spot and harder to pass off as a fresh copy.',
      },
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
    category: 'Upload Limits',
    visual: 'size-budget',
    title: 'How to Compress a PDF Under 500 KB or 1 MB Without Blurry Text',
    seoTitle: 'Compress a PDF Under 500 KB or 1 MB — ReadyDoc',
    description:
      'Compress a PDF or phone photo under a 500 KB or 1 MB upload limit without blurry text: crop first, set an exact KB target, then check it.',
    publishedAt: '2026-12-15',
    updatedAt: '2026-12-18',
    readMinutes: 4,
    ctaLabel: 'Compress File Under 1 MB',
    sections: [
      {
        heading: '1. Compress a PDF Under 500 KB or 1 MB in Four Steps',
        summary:
          'Everything runs locally inside your browser so private scans, tax forms, and IDs are never uploaded.',
        bullets: [
          'Open the 500 KB or 1 MB compression tool and drop your PDF or phone photos.',
          'Use Crop in Hide & Crop to trim away empty desk edges and wide margins.',
          'In Export, pick Under 500 KB, Under 1 MB, or enter any custom KB cap.',
          'Press Download and confirm the output size before uploading to the portal.',
        ],
        links: [
          { label: 'Compress PDF under 500 KB', href: '/compress-pdf-under-500kb/' },
          { label: 'Compress PDF under 1 MB', href: '/compress-pdf-under-1mb/' },
        ],
      },
      {
        heading: '2. Crop Desk Background First',
        summary:
          'Empty wooden tables and desk shadows around a sheet waste up to 40% of your file bytes. Trim tight edges with Crop before exporting.',
      },
      {
        heading: '3. Optimize JPEG Quality Before Shrinking Pixels',
        summary:
          'Blind downscaling turns 10 pt text blurry. ReadyDoc tunes JPEG quality per page toward your exact KB target and only lowers pixel dimensions if required.',
        bullets: [
          'Single ID scan: 500 KB or 1 MB stays readable above 1400 px.',
          'Multi-page packs (4–8 sheets): target 2 MB if the portal permits, or split above 8 pages.',
        ],
      },
      {
        heading: '4. Pick the Exact Size Target',
        summary:
          'Choose the preset that matches the limit printed on the upload form, or type a custom KB value in the Export tab.',
        table: {
          caption: 'Size presets and where each fits',
          headers: ['Target', 'Typical use'],
          rows: [
            ['Under 100 KB', 'Signature or passport photo fields'],
            ['Under 200 KB', 'Single-page forms with a small cap'],
            ['Under 500 KB', 'Scholarship, HR and job portals'],
            ['Under 1 MB', 'Tax, bank and government portals'],
            ['Under 2 MB', 'Visa and university multi-page packs'],
          ],
        },
        links: [
          { label: 'Compress PDF to 100 KB', href: '/compress-pdf-to-100kb/' },
          { label: 'Compress PDF to 200 KB', href: '/compress-pdf-to-200kb/' },
          { label: 'Compress PDF under 500 KB', href: '/compress-pdf-under-500kb/' },
          { label: 'Compress PDF under 1 MB', href: '/compress-pdf-under-1mb/' },
        ],
      },
      {
        heading: '5. If the File Still Will Not Fit',
        summary:
          'When the size target forces pages below a readable size, ReadyDoc warns you. Try these before giving up on clear text.',
        bullets: [
          'Crop tighter so the page holds only the document, not the table under it.',
          'Allow the next size up if the portal accepts it.',
          'Split a long pack into two uploads.',
          'For a single page, export JPG instead of PDF if the portal accepts images.',
        ],
        links: [{ label: 'Upload limits for common portals', href: '/guides/portal-file-caps/' }],
      },
    ],
    faqs: [
      {
        question: 'How does ReadyDoc protect text legibility under tight caps?',
        answer:
          'ReadyDoc alerts you automatically if hitting a strict byte limit pushes any page long edge below 900 px.',
      },
      {
        question: 'How do I compress a PDF to under 500 KB for free?',
        answer:
          'Open the ReadyDoc Compress PDF Under 500 KB tool, pick your file, crop empty margins, and press Download. It runs in your browser for free with no sign-up and no upload.',
      },
      {
        question: 'Can I still select or search the text after compressing?',
        answer:
          'No. ReadyDoc rebuilds each PDF page as an image to hit the size target, so the text cannot be selected or searched afterwards. Keep your original if you need that.',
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
      'Reference table for visa, government, HR, university, and banking upload limits—plus exact KB margins to pass 100 KB, 200 KB, 500 KB, and 1 MB forms cleanly.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 4,
    ctaLabel: 'Compress Under Portal Limit',
    sections: [
      {
        heading: 'What PDF file size limits do visa, banking, and HR portals require?',
        summary:
          'Most official web portals enforce per-file caps between 100 KB and 2 MB. Single-page ID slots typically cap at 100 KB–200 KB, visa and HR packets at 500 KB–1 MB, and multi-page bank statements at 1 MB–2 MB.',
        table: {
          caption: 'Common Portal File Cap Brackets & Recommended ReadyDoc Presets',
          headers: ['Portal Cap', 'Typical Form Type', 'Recommended Scope', 'Target Preset'],
          rows: [
            ['100 KB', 'Strict scholarship, government e-form & ID photo boxes', '1 tightly cropped page', '100 KB (/compress-pdf-to-100kb/)'],
            ['200 KB', 'Driver license or national ID upload slots', '1–2 cropped card pages', '200 KB (/compress-pdf-to-200kb/)'],
            ['500 KB', 'Visa applications, embassy uploads & HR onboarding', '1–3 ID or letter pages', '500 KB (/compress-pdf-under-500kb/)'],
            ['1 MB', 'Tenant rental portals, payroll & general KYC forms', '2–6 cropped pages', '1 MB (/compress-pdf-under-1mb/)'],
            ['2 MB', 'Bank statement packets & multi-page signed agreements', '4–10 standard pages', 'Custom 1,800 KB (/reduce-pdf-file-size/)'],
          ],
        },
        links: [
          { label: 'Compress Under 100 KB', href: '/compress-pdf-to-100kb/' },
          { label: 'Compress Under 500 KB', href: '/compress-pdf-under-500kb/' },
          { label: 'Compress Under 1 MB', href: '/compress-pdf-under-1mb/' },
        ],
      },
      {
        heading: 'Why does a 980 KB PDF still fail a 1 MB upload form?',
        summary:
          'Upload validators interpret "1 MB" inconsistently: some check strict decimal bytes (1,000,000 B) instead of binary MiB (1,048,576 B), and base64 or multipart request wrappers add overhead. Targeting 5%–10% below the stated ceiling prevents silent rejections.',
        table: {
          caption: 'Safe Export Targets Accounting for Decimal Byte Checks & Form Overhead',
          headers: ['Stated Portal Limit', 'Strict Decimal Limit', 'Safe ReadyDoc Target', 'Why Leave Headroom'],
          rows: [
            ['100 KB', '100,000 B', '90–95 KB', 'Avoids KiB vs KB rounding rejection'],
            ['200 KB', '200,000 B', '180–190 KB', 'Preserves buffer for multipart headers'],
            ['500 KB', '500,000 B', '450–475 KB', 'ReadyDoc 500 KB targets strictly < 500,000 B'],
            ['1 MB', '1,000,000 B', '900–950 KB', 'Prevents 980 KB MiB-to-decimal mismatch'],
          ],
        },
      },
      {
        heading: 'How do you compress a multi-page ID under 500 KB without unreadable text?',
        summary:
          'Crop away empty desk background before reducing JPEG quality or render scale. Removing unneeded surrounding margins shifts every byte of budget onto printed characters, barcodes, and facial details so small digits stay legible at 200 KB or 500 KB.',
        bullets: [
          'Step 1: Crop each phone photo tightly around the card or document edges.',
          'Step 2: Rotate sideways pages upright before packing.',
          'Step 3: Pick 200 KB, 500 KB, or 1 MB in Export and inspect the zoomable preview before downloading.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Why did a 980 KB file fail a "1 MB max" upload form?',
        answer:
          'Some web forms enforce strict 1,000,000-byte decimal checks or count multipart/base64 request framing. Choosing a 900 KB custom cap in ReadyDoc leaves reliable margin.',
      },
      {
        question: 'Are portal compression presets processed offline?',
        answer:
          'Yes. ReadyDoc runs an iterative resolution and quality solver inside browser RAM with zero server uploads.',
      },
    ],
  },
  {
    slug: 'readydoc-vs-cloud-pdf-tools',
    ctaHref: '/',
    category: 'Privacy & Architecture',
    visual: 'local-vs-cloud',
    title: 'ReadyDoc vs. Cloud PDF Tools: Local Browser Memory vs. File Uploads',
    seoTitle: 'ReadyDoc vs Smallpdf, iLovePDF & Adobe — ReadyDoc',
    description:
      'ReadyDoc edits PDFs in your browser; Smallpdf, iLovePDF and Adobe upload them. Compare data exposure, redaction, EXIF removal, sign-up and offline use.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 4,
    ctaLabel: 'Open Zero-Upload Studio',
    sections: [
      {
        heading: 'How does ReadyDoc differ from cloud PDF tools like Smallpdf or iLovePDF?',
        summary:
          'Cloud PDF editors upload your file to remote servers to convert, merge, or compress pages. ReadyDoc runs PDF rendering, watermarking, pixel-flattened cover boxes, EXIF stripping, and byte-budget compression locally in browser RAM with zero uploads and no login.',
        table: {
          caption: 'Browser-Local Architecture vs. Server-Upload PDF Editors',
          headers: ['Capability / Safeguard', 'ReadyDoc (Client-Side Browser RAM)', 'Typical Cloud PDF Tools (Server-Side)'],
          rows: [
            ['Where files are processed', '100% locally in your browser via HTML Canvas, PDF.js & pdf-lib', 'Uploaded over HTTPS to vendor cloud servers for processing'],
            ['Network bytes uploaded', '0 bytes uploaded during editing or export', 'Full PDF or photo transferred to external server storage'],
            ['Redaction safety', 'Pixel-flattened cover boxes overwrite raster pixels; 0 text layer left', 'Drawing shapes or highlights often keeps hidden text selectable unless paid redaction flattens it'],
            ['Camera EXIF / GPS stripping', 'Automatic on every export via Canvas bitmap re-encoding', 'Varies by tool; compressed downloads can retain metadata unless explicitly stripped'],
            ['Task caps & account walls', 'Unlimited free tasks, no account or email required', 'Commonly enforces daily free task caps, queues, or sign-up gates'],
            ['Offline capability', 'Works with Wi-Fi / airplane mode on after initial load (PWA cache)', 'Requires active internet connection for upload and download'],
          ],
        },
        links: [
          { label: 'Run the 10-Second Offline Proof Test', href: '/about/#offline-proof-test' },
          { label: 'Inspect a PDF for Leaks', href: '/check-pdf-redaction/' },
        ],
      },
      {
        heading: 'When should you avoid uploading a document to an online PDF site?',
        summary:
          'Avoid remote upload tools whenever a file proves identity or financial standing—national IDs, passports, bank statements, payslips, tax filings, and medical forms. Using a local browser tool eliminates server retention windows and third-party storage breach exposure completely.',
        bullets: [
          'Identity cards & passports: prevent raw scans from entering third-party logs or CDNs.',
          'Bank statements & payslips: eliminate account-number and IBAN exposure in transit.',
          'Verification check: open browser DevTools (Network tab) before exporting—no document payload leaves the tab.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Can you verify ReadyDoc never uploads PDFs to a server?',
        answer:
          'Yes. Open DevTools -> Network tab or disconnect your Wi-Fi / enable airplane mode before dropping a file. Watermarking, redaction, EXIF removal, and PDF export still finish cleanly.',
      },
      {
        question: 'Is ReadyDoc free without daily file limits?',
        answer:
          'Yes. All core tools—watermarking, permanent cover boxes, cropping, HEIC conversion, leak inspection, and KB-target compression—run free in your browser without accounts or daily quotas.',
      },
    ],
  },
  {
    slug: 'permanent-redaction-vs-pdf-blur-or-overlays',
    ctaHref: '/black-out-pdf-permanently/',
    category: 'Permanent Redaction',
    visual: 'flatten-redact',
    title: 'Permanent PDF Redaction vs. Blur, Black Shapes, and Annotation Overlays',
    seoTitle: 'Permanent PDF Redaction vs Blur & Black Overlays — ReadyDoc',
    description:
      'Why black boxes and blur in a PDF can still leak ID or account numbers, and how flattening each page to pixels removes the hidden text for good.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 4,
    ctaLabel: 'Open Permanent Redaction Tool',
    sections: [
      {
        heading: 'Does drawing a black box or blur over a PDF permanently hide text?',
        summary:
          'No. Placing a standard black rectangle in a viewer or annotator only adds a top visual shape while leaving underlying characters intact in the PDF content stream. Anyone can press Ctrl+F, select text behind the box, or delete the rectangle.',
        table: {
          caption: 'Visual Hiding Methods Compared Against Recoverability Risks',
          headers: ['Redaction Method', 'Ctrl+F Searchable?', 'Copy-Paste Text?', 'Reversible / Attackable?'],
          rows: [
            ['PDF rectangle / marker annotation', 'Yes — full text remains indexed', 'Yes — drag-select extracts hidden digits', 'Yes — deleting or moving the shape reveals the original text'],
            ['Gaussian / low-radius blur on raw text', 'Depends on layer', 'Depends on layer', 'Can be partially inferred when blurred shapes keep character cadence'],
            ['Solid Color Cover Box + Pixel Flattening (ReadyDoc)', 'No — 0 text stream remains', 'No — bitmap pixels only', 'No — underlying pixel buffer is overwritten directly on Canvas'],
          ],
        },
        links: [
          { label: 'Check Any PDF for Hidden Text Leaks', href: '/check-pdf-redaction/' },
          { label: 'Black Out a PDF Permanently', href: '/black-out-pdf-permanently/' },
        ],
      },
      {
        heading: 'How does ReadyDoc verify that a redacted PDF has no leaks?',
        summary:
          'ReadyDoc overwrites covered coordinates onto a fresh HTML Canvas before encoding exported PDFs without Author or Creator metadata. Before saving, ReadyDoc also runs a post-export check inspecting text streams, annotations, and EXIF tags and blocks download if any leak appears.',
        bullets: [
          '1. Automatic PII scan highlights emails, phone numbers, Luhn card digits, IBANs, and ID numbers locally for one-click covering.',
          '2. Export flattens every page to raster pixels—removing selectable text and camera GPS coordinates.',
          '3. Post-export self-verification confirms 0 text characters, 0 annotations, and 0 GPS/EXIF headers.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Should I use Color cover boxes or Blur on bank account numbers?',
        answer:
          'Always use Solid Color cover boxes (Black, White, Slate, or Navy) for account numbers, IDs, and signatures. Reserve block-pixel Blur for non-sensitive background areas.',
      },
      {
        question: 'How can I test a PDF I already redacted in another program?',
        answer:
          'Drop the exported PDF into ReadyDoc’s browser-local Leak Checker (/check-pdf-redaction/). It reports remaining searchable text characters, annotation layers, and identifying EXIF or PDF metadata immediately.',
      },
    ],
  },
];

export function getGuideBySlug(slug: string): GuideEntry | undefined {
  return GUIDES.find((g) => g.slug === slug);
}
