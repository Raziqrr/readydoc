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
          { label: 'Watermark any PDF', href: '/watermark-pdf/' },
        ],
      },
      {
        heading: '2. Pair Two Marks Instead of One',
        summary:
          'Corner stamps are easy to crop out. Stack one visible Cross-line mark with a faint 22% Tiled grid over empty space so cropping breaks the page.',
        copyTemplate: 'FOR VERIFICATION ONLY · TO: ACME REALTY · [DATE]',
      },
      {
        heading: '3. Name the Recipient and Date',
        summary:
          'Skip generic labels like CONFIDENTIAL. Always state who requested the file and the date you sent it.',
        links: [
          { label: 'More watermark text templates by purpose', href: '/guides/what-to-write-on-id-watermark/' },
        ],
        bullets: [
          'Rental check: "TENANCY APPLICATION ONLY · LANDLORD · [DATE]"',
          'Telecom plan: "MOBILE ACTIVATION ONLY · CARRIER · [DATE]"',
          'Employer HR: "ONBOARDING CHECK ONLY · COMPANY · [DATE]"',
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
          { label: 'Passport bio-page watermark guide', href: '/guides/passport-copy-watermark/' },
          { label: 'Strip GPS and EXIF from photos', href: '/strip-exif-gps-photos/' },
          { label: 'How canvas export strips EXIF & GPS', href: '/guides/strip-exif-gps-from-id-photos/' },
        ],
      },
    ],
    faqs: [
      {
        question: 'How do I watermark an ID card for free?',
        answer:
          'Open the ReadyDoc Watermark ID Card tool, pick the photo of your card, type the recipient, purpose, and date, place the mark clear of your photo and number, and download the copy. It is free and needs no sign-up.',
      },
      {
        question: 'Does a watermark stop someone misusing my ID copy?',
        answer:
          'Not completely. It ties the copy to one recipient, purpose, and date, so reuse elsewhere is easier to spot and harder to pass off as a fresh copy.',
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
    title: 'Cross-Line Corner Watermarks for National IDs & Driver Licences',
    seoTitle: 'Cross-Line Watermarks for Personal IDs — ReadyDoc',
    description:
      'Place clean parallel diagonal lines across an ID corner with purpose, recipient, and date while keeping your photo and ID number readable.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-24',
    readMinutes: 4,
    ctaLabel: 'Add Cross-Line Mark',
    sections: [
      {
        heading: '1. Place Lines Across the Corner Shoulder or White Space',
        summary:
          'Two parallel diagonal lines at roughly -38° communicate single-use authorization immediately without blocking your face, date of birth, or document number. Drag the mark into the upper-left corner or light margin space on the canvas.',
        copyTemplate: 'LOAN VERIFICATION ONLY · METRO BANK · [DATE]',
        bullets: [
          'In Watermark → Position & lines, keep Corner selected next to Parallel lines for a tidy angled band, or switch to Full sheet when you want lines spanning the entire scan.',
          'In Style, adjust Angle between -35° and -45° so the parallel lines sit cleanly across corner margins without cutting across printed numbers.',
          'Set Stroke between 2 and 3.5 px and widen Line gap enough to frame your purpose text, recipient, and date comfortably.',
        ],
      },
      {
        heading: '2. Choose Corner Rails, Full Sheet, or Tiled Grid',
        summary:
          'Pick the style that balances readability with resistance to cropping for your specific request.',
        table: {
          caption: 'Watermark styles compared for ID cards and licences',
          headers: ['Style', 'Best for', 'Tradeoff'],
          rows: [
            ['Cross-line (Corner)', 'Standard ID & licence checks requiring clear centre fields', 'Easiest to read; keep away from face photo and MRZ/barcode'],
            ['Cross-line (Full sheet)', 'Scanned multi-line letters, statements, or full-page IDs', 'Harder to crop out; drag carefully off key digits'],
            ['Tiled grid', 'High-reuse-risk copies sent by email or chat', 'Covers empty areas evenly; keep opacity low (18–25%) so text stays clear'],
          ],
        },
        links: [
          { label: 'Watermark a passport bio page safely', href: '/guides/passport-copy-watermark/' },
          { label: 'Copy-ready watermark text templates', href: '/guides/what-to-write-on-id-watermark/' },
        ],
      },
      {
        heading: '3. Keep Biometrics and Barcodes Uncovered',
        summary:
          'Automated and human reviewers reject scans when dark ink crosses eye level, holograms, QR codes, or MRZ strips. Drag the watermark directly on the ReadyDoc canvas until every critical field sits completely clean.',
        bullets: [
          'Opacity: 45–60% crimson or cobalt reads clearly on both phone screens and office printers without obscuring background details.',
          'Double-sided cards: mute the watermark on page 2 (eye icon on the page thumbnail) or use Custom range "1" if the rear barcode must remain unobstructed.',
          'Common mistake: placing a thick black bar over your signature or ID number, which forces the reviewer to ask for a fresh unmarked scan.',
        ],
      },
    ],
    faqs: [
      {
        question: 'What angle works best for a corner cross-line watermark?',
        answer:
          'Angles between -35° and -45° tuck neatly across upper-left or lower-right margins while keeping centre fields untouched.',
      },
      {
        question: 'Can I apply watermarks only on the front side?',
        answer:
          'Yes. Click the eye icon on any page card in the page strip (Pages sheet on mobile) to mute marks on that page, or set a custom page range like "1, 3-5".',
      },
      {
        question: 'Which watermark colour reads best on screen and in black-and-white print?',
        answer:
          'Deep cobalt blue or crimson stands out sharply against colour scans on screen, while dark slate stays readable even when a recipient prints your copy in greyscale.',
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
        heading: '1. Crop Desk Background First',
        summary:
          'Empty wooden tables and desk shadows around a sheet waste up to 40% of your file bytes. Trim tight edges with Crop before exporting.',
      },
      {
        heading: '2. Optimize JPEG Quality Before Shrinking Pixels',
        summary:
          'Blind downscaling turns 10 pt text blurry. ReadyDoc tunes JPEG quality per page towards your exact KB target and only lowers pixel dimensions if required.',
        bullets: [
          'Single ID scan: 500 KB or 1 MB stays readable above 1400 px.',
          'Multi-page packs (4–8 sheets): target 2 MB if the portal permits, or split above 8 pages.',
        ],
      },
      {
        heading: '3. Pick the Exact Size Target',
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
          { label: 'Reduce PDF file size (custom cap)', href: '/reduce-pdf-file-size/' },
        ],
      },
      {
        heading: '4. If the File Still Will Not Fit',
        summary:
          'When the size target forces pages below a readable size, ReadyDoc warns you. Try these before giving up on clear text.',
        bullets: [
          'Crop tighter so the page holds only the document, not the table under it.',
          'Allow the next size up if the portal accepts it.',
          'Split a long pack into two uploads.',
          'For a single page, export JPG instead of PDF if the portal accepts images.',
        ],
        links: [
          { label: 'Upload limits for common portals', href: '/guides/portal-file-caps/' },
          { label: 'Combine front and back ID into one PDF', href: '/guides/combine-front-back-id-one-pdf/' },
        ],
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
    updatedAt: '2026-12-24',
    readMinutes: 4,
    ctaLabel: 'Redact a Statement',
    sections: [
      {
        heading: '1. Why Normal PDF Boxes Leak Account Numbers',
        summary:
          'If you draw a black rectangle over a bank statement in Preview, the digits underneath stay right there in the file. Most PDF viewers only layer a shape on top of the text, which looks finished on screen and fails the moment someone presses Ctrl+F. It is a frustrating trap because the tool gives no warning. ReadyDoc avoids it by redrawing every page as flat pixels, so there is no copyable text layer left behind.',
        bullets: [
          'Keep your full name, bank logo, issue date, and home address visible when a landlord or embassy asks for proof of address or income.',
          'Cover full IBANs, routing numbers, account numbers, and unrelated spending lines you do not need to share.',
        ],
      },
      {
        heading: '2. Step-by-Step Permanent Statement Redaction',
        summary:
          'Open the statement in the Hide & Crop tab. ReadyDoc runs locally in your browser, so your bank statement bytes never leave your device.',
        bullets: [
          'Use Find private text to scan for matching patterns using deterministic detectors: Luhn-checked payment card numbers (13–19 digits), ISO 13616 MOD-97 IBANs (15–34 characters), dashed or labelled national IDs, email addresses (including obfuscated "[at]" or "[dot]" forms), and 8–15 digit phone numbers (unlabelled digit runs are flagged lower confidence so you can review them first).',
          'Use Find & redact phrase to search and cover a specific word, account string, or employer name across every page at once.',
          'Draw manual cover boxes by dragging across any remaining lines, then adjust with the 8 resize handles, Arrow keys, or Delete.',
          'Open Export and choose Download. Every page is redrawn as a flat raster image inside a fresh PDF container with zero selectable text layers left.',
        ],
        links: [
          { label: 'Permanent redaction vs. blur & overlays', href: '/guides/permanent-redaction-vs-pdf-blur-or-overlays/' },
          { label: 'Check a redacted PDF for leaks', href: '/check-pdf-redaction/' },
        ],
      },
      {
        heading: '3. Choose the Right Cover Mode',
        summary:
          'Solid cover boxes overwrite every pixel inside the box directly on the canvas before export. Reserve blur for visual context rather than digits or short words.',
        table: {
          caption: 'Cover options compared for bank statements',
          headers: ['Cover option', 'Best for', 'What happens on export'],
          rows: [
            ['Solid Colour (Black, White, Slate, Navy, or custom)', 'Account numbers, IBANs, balances, IDs, signatures', 'Overwrites pixels completely and discards underlying vector text'],
            ['Large-block pixel Blur (Mosaic, Smooth, Scanlines)', 'Non-sensitive background photos or visual context', 'Replaces region with coarse blocks; avoid for short digits or words'],
            ['Standard PDF marker or rectangle overlay', 'Draft comments only', 'Unsafe for redaction: copyable text stays searchable behind the shape'],
          ],
        },
      },
      {
        heading: '4. Verify the Exported File Before Sending',
        summary:
          'On every export (and every split file), ReadyDoc inspects the actual serialized output bytes before saving. It checks for selectable text characters, annotation tags, PDF metadata, JPEG GPSInfo (0x8825) and XMP headers, PNG eXIf or text chunks, and raw plaintext streams on encrypted PDFs, pausing download if anything leaks.',
        bullets: [
          'After downloading, drop the final file into the Leak Checker page to double-check zero hidden characters and zero identifying metadata.',
          'Because exported PDFs are flattened to images, text can no longer be selected, searched, or edited. Always keep your original unredacted statement somewhere safe.',
        ],
        links: [
          { label: 'Strip camera EXIF & GPS from photo scans', href: '/guides/strip-exif-gps-from-id-photos/' },
        ],
      },
    ],
    faqs: [
      {
        question: 'Can a recipient remove ReadyDoc black boxes in Preview or Acrobat?',
        answer:
          'No. Because pages export as newly flattened images inside a fresh PDF container, underlying vector text and annotation layers are discarded completely.',
      },
      {
        question: 'Why should I avoid blur for bank account numbers?',
        answer:
          'Short digit runs and printed characters can sometimes leave recognizable shapes or width cues behind coarse blur. Solid Colour boxes (Black, White, Slate, or Navy) remove all visual trace cleanly.',
      },
      {
        question: 'Can I password-protect a redacted statement PDF too?',
        answer:
          'Yes. In the Export tab, enable Protect PDF with password to apply AES-256 open-password encryption locally in browser memory before download.',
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
      'Protect passport bio-page scans for hotels, car rentals, and leases while keeping the bottom two-line MRZ strip completely readable.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-24',
    readMinutes: 4,
    ctaLabel: 'Prepare Passport Copy',
    sections: [
      {
        heading: '1. Know Which Passport Zones Must Stay Clear',
        summary:
          'Hotels, car rental counters, and booking systems often scan the bottom two lines of letters, digits, and "<<<" chevrons: the Machine Readable Zone (MRZ). Placing dark ink over the MRZ, your face photo, or the document number causes instant check-in or OCR rejections.',
        table: {
          caption: 'Passport bio-page safe zones for watermarks',
          headers: ['Bio-page zone', 'OK to cover?', 'Reason'],
          rows: [
            ['Upper blank margin or corner edge', 'Yes', 'Clearly ties the copy to one recipient without blocking printed fields'],
            ['Light background beside photo', 'Lightly (35–48%)', 'Adds tamper resistance across empty paper while keeping contrast clear'],
            ['Portrait photo and eyes', 'No', 'Reviewers compare your face against live ID at check-in'],
            ['Passport number, full name & expiry', 'No', 'Required for manual and automated identity verification'],
            ['Bottom two-line <<< MRZ strip', 'No', 'OCR readers fail when dark strokes cross MRZ characters'],
          ],
        },
      },
      {
        heading: '2. Position the Watermark With the Right Opacity',
        summary:
          'Use Cross-line or Corner seal in the Watermark tab and drag the mark across the upper margin or light background seam. Keep opacity between 35% and 48% so the purpose line reads clearly while printed text underneath stays sharp.',
        bullets: [
          'If you attach extra visa or entry-stamp pages in the same PDF, click the eye icon on those page thumbnails (or enter "1" in Custom range) so the watermark only marks the bio page.',
          'Export the prepared copy directly as PDF or JPG and check the bottom MRZ strip at 100% zoom before sending.',
        ],
        links: [
          { label: 'Combine front and back IDs into one PDF', href: '/guides/combine-front-back-id-one-pdf/' },
          { label: 'More ID watermark text templates', href: '/guides/what-to-write-on-id-watermark/' },
        ],
      },
      {
        heading: '3. Copy-Ready Watermark Lines for Travel & Rentals',
        summary:
          'Replace generic words like COPY or CONFIDENTIAL with the property, rental desk, or landlord name plus today\'s date.',
        copyTemplate: 'HOTEL CHECK-IN ONLY · TO: [PROPERTY NAME] · [DATE]',
        bullets: [
          'Car rental: "CAR RENTAL DEPOSIT ONLY · TO: [AGENCY] · [DATE]"',
          'Apartment lease: "TENANCY CHECK ONLY · TO: [LANDLORD] · [DATE]"',
          'Tour booking: "PERMIT REGISTRATION ONLY · TO: [OPERATOR] · [DATE]"',
        ],
      },
    ],
    faqs: [
      {
        question: 'Should I watermark government embassy portal uploads?',
        answer:
          'Check portal instructions first. Official visa and immigration agencies often require unwatermarked scans, whereas hotels, landlords, and rental counters routinely accept purpose marks.',
      },
      {
        question: 'Should I redact fields on a passport copy?',
        answer:
          'Most travel desks require full bio-page details to stay visible. Ask before blacking out numbers so your check-in or booking is not delayed.',
      },
      {
        question: 'Can I apply a watermark only to page 1 of a multi-page passport PDF?',
        answer:
          'Yes. Switch Pages from All pages to Custom range and enter "1", or mute watermarks individually using the eye icon on the other page thumbnails.',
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
      'Decode iPhone HEIC and HEIF photos in your browser, fix rotation, trim desk margins, strip GPS data, and export portal-ready PDFs.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-24',
    readMinutes: 4,
    ctaLabel: 'Convert HEIC Locally',
    sections: [
      {
        heading: '1. Why iPhone HEIC Photos Fail Web Upload Forms',
        summary:
          'iPhones save camera photos in HEIC/HEIF containers to save storage space, while many banking, HR, and government portals still accept only PDF, JPG, or PNG. Public converter sites ask you to upload private scans first. ReadyDoc verifies the container bytes locally (HEIC/HEIF brands heic, heix, hevc, hevx, mif1, and msf1, excluding AVIF-only files) and decodes right inside your browser.',
        links: [
          { label: 'Compare local browser tools vs. cloud upload sites', href: '/guides/readydoc-vs-cloud-pdf-tools/' },
        ],
      },
      {
        heading: '2. How Decoding and Orientation Work in ReadyDoc',
        summary:
          'ReadyDoc tries your browser\'s native image decoder first (createImageBitmap), which takes zero extra download on Safari and other supported devices and works offline. On browsers without native HEIC support, it lazily loads the CSP-safe heic-to/csp decoder and converts the image to JPEG at 0.92 quality in browser memory.',
        bullets: [
          'Drop one or several .heic or .heif photos directly into the HEIC to PDF tool.',
          'EXIF orientation tags are applied automatically (from-image) so vertical document shots land upright.',
          'Use -90° / +90° or Crop in Hide & Crop to straighten sideways shots and cut out table borders.',
          'Open Export to download one merged PDF with camera GPS and EXIF headers stripped during canvas rendering.',
        ],
      },
      {
        heading: '3. Common HEIC Conversion Issues and Fixes',
        summary:
          'Use this checklist if an iPhone photo refuses to open or comes out too large for a portal cap.',
        table: {
          caption: 'Troubleshooting HEIC-to-PDF conversion in the browser',
          headers: ['Issue', 'Cause', 'Fix'],
          rows: [
            ['HEIC fails while offline', 'Fallback heic-to/csp chunk is excluded from the Service Worker precache', 'Reconnect briefly to load the decoder chunk (or use a browser with native HEIC support)'],
            ['File rejected as unsupported', 'mif1/msf1 file contains AVIF instead of HEIC', 'Export the photo as JPG or PNG from your device Photos app first'],
            ['Page shows sideways', 'Photo lacked a camera orientation tag', 'Select the page in Hide & Crop and tap -90° or +90°'],
            ['Output PDF exceeds portal limit', 'Large 12 MP camera frames with wide desk borders', 'Crop tightly to the paper edges, then set a 500 KB or 1 MB File size limit'],
            ['Need front & back in one file', 'Portal offers only one upload box', 'Drop both HEIC photos together, reorder in the page rail, and export one PDF'],
          ],
        },
        links: [
          { label: 'Combine front and back IDs into one PDF', href: '/guides/combine-front-back-id-one-pdf/' },
          { label: 'Strip hidden EXIF & GPS metadata', href: '/guides/strip-exif-gps-from-id-photos/' },
        ],
      },
    ],
    faqs: [
      {
        question: 'Does HEIC conversion keep portrait orientation straight?',
        answer:
          'Yes. ReadyDoc applies embedded EXIF orientation tags when decoding so vertical shots land upright automatically.',
      },
      {
        question: 'Does HEIC decoding work completely offline?',
        answer:
          'On Safari and other browsers with native HEIC decoding, yes with zero extra download. On browsers that need the fallback heic-to/csp decoder, that chunk is excluded from the Service Worker precache so it requires a network connection or browser HTTP cache.',
      },
      {
        question: 'Can I mix HEIC photos with JPG, PNG, or existing PDFs?',
        answer:
          'Yes. Drop any mix of JPG, PNG, WebP, HEIC, and PDF files together, arrange them in the page rail, and export one unified PDF.',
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
      'Phone document photos can embed home GPS coordinates, device info, and timestamps. Learn how local canvas export strips metadata cleanly.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-24',
    readMinutes: 4,
    ctaLabel: 'Clean Photo Metadata',
    sections: [
      {
        heading: '1. What Raw Camera Photos Leak by Default',
        summary:
          'When you snap an ID or bank statement at your desk, the raw phone file often carries far more than visible pixels. Exact GPS coordinates, camera model, lens details, comments, and second-level timestamps can sit silently inside metadata headers.',
        table: {
          caption: 'Hidden metadata formats checked by ReadyDoc',
          headers: ['File format', 'Metadata locations', 'Inspected by Leak Checker'],
          rows: [
            ['JPEG / JPG', 'APP1 EXIF, TIFF GPSInfo (0x8825), XMP streams, comments', 'Yes — flags GPS tags and camera/APP headers'],
            ['PNG', 'eXIf chunks and embedded text chunks', 'Yes — reports text keys and eXIf presence'],
            ['PDF', 'Author, Creator, XMP metadata, unflattened annotations & text', 'Yes — lists metadata keys and leftover text'],
          ],
        },
      },
      {
        heading: '2. How Canvas Re-Encoding Removes Every Header',
        summary:
          'Instead of editing individual metadata tags and risking missed blocks, ReadyDoc applies camera orientation first. It then redraws only pixel colour values onto a fresh HTML Canvas buffer, so original EXIF, XMP, and GPS blocks are never copied into the exported file.',
        bullets: [
          'Leave File size on Original (or export as PNG) if you want maximum pixel clarity with metadata removed.',
          'Export JPG or PDF with a KB cap when a portal also requires a smaller upload size.',
          'Every export runs a verification scan on the output bytes before download to confirm zero GPS tags and zero camera metadata headers remain.',
        ],
        links: [
          { label: 'Watermark photos before sharing online', href: '/watermark-photo/' },
          { label: 'Convert iPhone HEIC photos to PDF', href: '/guides/heic-iphone-photo-to-pdf/' },
        ],
      },
      {
        heading: '3. Common Mistakes That Still Leak Location Data',
        summary:
          'Even after stripping a file, two simple habits can re-expose your original photo.',
        bullets: [
          'Attaching the raw camera-roll photo by accident instead of the newly exported ReadyDoc copy.',
          'Assuming messaging apps always strip metadata. Some email attachments, cloud drives, and "send as file" options preserve full EXIF and GPS tags.',
        ],
        links: [
          { label: 'Permanent redaction vs. blur & overlays', href: '/guides/permanent-redaction-vs-pdf-blur-or-overlays/' },
          { label: 'Check any file in the Leak Checker', href: '/check-pdf-redaction/' },
        ],
      },
    ],
    faqs: [
      {
        question: 'Are GPS tags removed across PDF, JPG, and PNG exports?',
        answer:
          'Yes. Every export format originates from the same clean canvas render pipeline, so original camera headers never enter the saved file.',
      },
      {
        question: 'Does stripping metadata reduce sharpness?',
        answer:
          'Exporting PNG or leaving File size on Original preserves visual sharpness cleanly while discarding all metadata blocks.',
      },
      {
        question: 'How can I confirm GPS coordinates are actually gone?',
        answer:
          'Drop the exported JPG, PNG, or PDF into ReadyDoc\'s Leak Checker page. It parses JPEG APP1/GPSInfo, PNG eXIf/text chunks, and PDF metadata locally in your browser.',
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
      'Merge front and back ID photos onto ordered pages, trim desk clutter, keep back barcodes clear, and export one compact, size-capped PDF.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-24',
    readMinutes: 4,
    ctaLabel: 'Combine ID Pages',
    sections: [
      {
        heading: '1. Merge Both Sides in Four Quick Steps',
        summary:
          'Many verification portals offer only a single upload field for both sides of a national ID or driver\'s licence. ReadyDoc lets you mix JPG, PNG, WebP, HEIC, and PDF files in one browser-local batch without uploading either side.',
        bullets: [
          'Drop the front and back photos (or existing PDFs) together into the Combine ID tool.',
          'Check the top page strip and use the reorder controls so the front side is page 1 and the back side is page 2.',
          'Open Hide & Crop to rotate sideways shots 90° and crop each card tightly to its edges.',
          'Open Export with PDF selected, leave File size on Original or pick a portal limit (500 KB or 1 MB), and download the single merged PDF.',
        ],
      },
      {
        heading: '2. Keep Watermarks Clear of Rear Barcodes and QR Codes',
        summary:
          'Automatic scanners frequently read the PDF417 barcode, magnetic stripe area, or QR code on the back of a licence. Put a purpose watermark across page 1 while leaving page 2 clean when the rear side needs unobstructed scanning.',
        bullets: [
          'Open the Watermark tab, expand Pages, switch to Custom range, and enter "1" so only the front card is marked.',
          'Or click the eye icon on the page 2 thumbnail in the page strip to mute the watermark on that single side.',
        ],
        links: [
          { label: 'Watermark a passport bio page safely', href: '/guides/passport-copy-watermark/' },
          { label: 'Convert iPhone HEIC document photos', href: '/guides/heic-iphone-photo-to-pdf/' },
        ],
      },
      {
        heading: '3. Common Layout Mistakes and How to Fix Them',
        summary:
          'Review both pages in the preview before submitting so your upload passes on the first try.',
        table: {
          caption: 'Quick fixes for front-and-back ID PDFs',
          headers: ['Mistake', 'What happens', 'Fix'],
          rows: [
            ['Uncropped desk table behind both cards', 'File balloons past 1–2 MB portal limits', 'Crop each card separately to trim table background before exporting'],
            ['Sideways back card', 'Reviewers or OCR cannot read address/expiry', 'Select page 2 and select -90° or +90° under Rotate & crop'],
            ['Watermark crossing rear barcode', 'Automated card reader rejects the scan', 'Limit the watermark to page 1 or move it into clear margin space'],
            ['Sending raw phone photos instead of merged PDF', 'GPS coordinates stay attached and form takes 1 file only', 'Export the combined PDF from ReadyDoc so EXIF headers are stripped'],
          ],
        },
        links: [
          { label: 'Portal PDF file size limits', href: '/guides/portal-file-caps/' },
          { label: 'Strip GPS & EXIF metadata from ID photos', href: '/guides/strip-exif-gps-from-id-photos/' },
        ],
      },
    ],
    faqs: [
      {
        question: 'Can I combine existing PDFs with phone JPG or HEIC photos?',
        answer:
          'Yes. Drop PDF pages alongside JPG, PNG, WebP, or HEIC images into the same strip and export one unified PDF.',
      },
      {
        question: 'Does front-before-back page order matter?',
        answer:
          'Most portals expect page 1 to show your photo and name (front) and page 2 to show address, barcode, or endorsements (back). Use the page strip reorder controls to fix it before export.',
      },
      {
        question: 'How do I fit both sides under 500 KB without blurry text?',
        answer:
          'Crop away all empty table background around each card first, then pick 500 KB in Export → File size. Cropping frees up the byte budget for printed characters.',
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
      'Ready-made watermark lines for rentals, bank accounts, job applications, and online seller checks, each with the recipient and the date.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-24',
    readMinutes: 4,
    ctaLabel: 'Watermark My ID',
    sections: [
      {
        heading: '1. Use the Same Three Parts Every Time',
        summary:
          'A useful watermark answers three questions at a glance: what the copy is for, who requested it, and when you sent it. Tying the image to one purpose, one recipient, and one date makes it obvious if that copy shows up anywhere else.',
        copyTemplate: 'FOR [PURPOSE] ONLY · TO: [RECIPIENT] · [DATE]',
      },
      {
        heading: '2. Pick a Ready-Made Line by Scenario',
        summary:
          'Copy the template matching your situation, swap in the exact organization name and today\'s date, and export a fresh copy for each request.',
        table: {
          caption: 'Purpose-bound watermark templates',
          headers: ['Scenario', 'Watermark text to paste', 'Placement tip'],
          rows: [
            ['Apartment rental', 'TENANCY APPLICATION ONLY · TO: [LANDLORD] · [DATE]', 'Upper corner clear of face and ID number'],
            ['Bank account check', 'ACCOUNT OPENING ONLY · TO: [BANK] · [DATE]', 'Cross-line over light edge near portrait'],
            ['Job onboarding', 'EMPLOYMENT VERIFICATION ONLY · TO: [COMPANY] · [DATE]', 'Add faint 20% tiled layer over empty space'],
            ['Marketplace seller', 'SELLER VERIFICATION ONLY · TO: [PLATFORM] · [DATE]', 'Keep name and birth date sharp'],
            ['Mobile carrier plan', 'MOBILE ACTIVATION ONLY · TO: [CARRIER] · [DATE]', 'Avoid rear barcode on page 2'],
            ['Hotel or car rental', 'CHECK-IN COPY ONLY · TO: [PROPERTY] · [DATE]', 'Keep bottom two-line <<< MRZ completely clear'],
          ],
        },
        links: [
          { label: 'Cross-line corner watermark guide', href: '/guides/cross-line-watermark-id/' },
          { label: 'Why watermark before sending', href: '/guides/why-watermark-id-before-sending/' },
        ],
      },
      {
        heading: '3. Keep It Short, Readable, and Off Key Fields',
        summary:
          'Write the line in capitals so it stays legible even after a portal compresses the file down to 500 KB or 1 MB. Repeat it as a faint tiled layer across empty space if you want cropping to be harder, and avoid writing only vague words like COPY or CONFIDENTIAL.',
        bullets: [
          'Name the real recipient (for example, the agency or bank name) rather than a generic category like "Bank".',
          'Use today\'s date so an old copy cannot pass cleanly as a new submission months later.',
          'Never reuse one watermarked file for two different recipients; export a fresh copy each time.',
        ],
        links: [
          { label: 'Passport bio-page safe zones', href: '/guides/passport-copy-watermark/' },
          { label: 'Watermark any PDF', href: '/watermark-pdf/' },
          { label: 'Watermark photos', href: '/watermark-photo/' },
        ],
      },
    ],
    faqs: [
      {
        question: 'Should I write "CONFIDENTIAL" on my ID copy?',
        answer:
          'It helps less than a specific line. "CONFIDENTIAL" does not say who the copy was for, so it can still be passed on. Name the purpose, the recipient, and the date instead.',
      },
      {
        question: 'Do I need a new watermark for each recipient?',
        answer:
          'Yes. Export a fresh copy for every request, so each copy only matches the one place you sent it.',
      },
      {
        question: 'Should I put my full ID number or phone number in the watermark text?',
        answer:
          'No. The watermark only needs the purpose, the recipient, and the date. Repeating private digits inside the watermark adds unnecessary exposure if you reuse a preset link.',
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
    updatedAt: '2026-12-24',
    readMinutes: 4,
    ctaLabel: 'Watermark My ID',
    sections: [
      {
        heading: '1. An Unmarked Copy Works for Anyone Who Has It',
        summary:
          'Once a plain photo of a national ID or driver\'s licence is sent through chat, email, or a rental form, anyone holding that file can forward or save it. Common sharing moments include apartment inquiries, marketplace seller checks, telecom activations, and freelance onboarding.',
        bullets: [
          'If a chat account or shared inbox is compromised later, an unmarked ID scan looks identical to a brand-new submission.',
          'Raw camera photos can also carry hidden EXIF GPS coordinates pointing to your home or office unless re-encoded through canvas export.',
        ],
        links: [
          { label: 'How canvas export strips EXIF & GPS', href: '/guides/strip-exif-gps-from-id-photos/' },
        ],
      },
      {
        heading: '2. Compare Plain Copies, Generic Stamps, and Purpose Lines',
        summary:
          'Adding a specific purpose, recipient, and date takes a few seconds and gives the copy clear context.',
        table: {
          caption: 'What each type of ID copy communicates',
          headers: ['Copy type', 'Shows intended recipient?', 'Ease of unnoticed reuse'],
          rows: [
            ['Unmarked original photo', 'No — blank scan', 'High — works for any unrelated request'],
            ['Generic "CONFIDENTIAL" or "COPY"', 'No — fits anyone', 'Medium — still omits who received it and when'],
            ['Purpose + Recipient + Date', 'Yes — names the exact request', 'Low — mismatch stands out immediately'],
          ],
        },
        copyTemplate: 'TENANCY APPLICATION ONLY · TO: [AGENT] · [DATE]',
        links: [
          { label: 'Watermark text templates by purpose', href: '/guides/what-to-write-on-id-watermark/' },
        ],
      },
      {
        heading: '3. Add the Mark Without Uploading Your ID Anywhere',
        summary:
          'Many online watermarking websites ask you to upload the ID image to a remote server first. ReadyDoc processes the photo inside your browser memory, so zero document bytes are uploaded. You can confirm this in browser DevTools (Network tab) or by turning off Wi-Fi after the page loads.',
        bullets: [
          'Open ReadyDoc and drop the personal ID photo or PDF (or click Try sample ID to test first).',
          'Type the purpose, recipient, and today\'s date, then drag the mark clear of your photo and ID number.',
          'Export the prepared copy and keep your original unwatermarked scan private.',
        ],
        links: [
          { label: 'ReadyDoc vs. cloud PDF tools', href: '/guides/readydoc-vs-cloud-pdf-tools/' },
        ],
      },
    ],
    faqs: [
      {
        question: 'Will a watermark stop my personal ID from being accepted?',
        answer:
          'Keep your photo, full name, and ID number clear and most requests that only need a copy will accept it. If a recipient asks for an unmarked copy, ask why before you send one.',
      },
      {
        question: 'Does ReadyDoc keep a copy of my personal ID?',
        answer:
          'No. The file is processed in your browser memory and is never uploaded to any server.',
      },
      {
        question: 'What if a portal or reviewer rejects a watermarked copy?',
        answer:
          'First confirm the mark does not touch your photo, signature, MRZ, or ID number. If an official government agency specifically mandates a clean scan, submit only over the verified official portal.',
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
      'Reference table for visa, government, HR, university, and bank upload limits, plus safe KB targets to pass 100 KB, 200 KB, 500 KB, and 1 MB forms.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-16',
    readMinutes: 4,
    ctaLabel: 'Compress Under Portal Limit',
    sections: [
      {
        heading: 'What PDF file size limits do visa, banking, and HR portals require?',
        summary:
          'Most official web portals enforce per-file caps between 100 KB and 2 MB. Single-page ID slots typically stop at 100–200 KB. Visa and HR packets usually allow 500 KB–1 MB, and multi-page bank statements often stretch to 1–2 MB.',
        table: {
          caption: 'Common Portal File Cap Brackets & Recommended ReadyDoc Presets',
          headers: ['Portal Cap', 'Typical Form Type', 'Recommended Scope', 'Target Preset'],
          rows: [
            ['100 KB', 'Strict scholarship, government e-form & ID photo boxes', '1 tightly cropped page', '100 KB preset'],
            ['200 KB', 'Driver\'s licence or national ID upload slots', '1–2 cropped card pages', '200 KB preset'],
            ['500 KB', 'Visa applications, embassy uploads & HR onboarding', '1–3 ID or letter pages', '500 KB preset'],
            ['1 MB', 'Tenant rental portals, payroll & general KYC forms', '2–6 cropped pages', '1 MB preset'],
            ['2 MB', 'Bank statement packets & multi-page signed agreements', '4–10 standard pages', 'Custom 1,800 KB target'],
          ],
        },
        links: [
          { label: 'Compress Under 100 KB', href: '/compress-pdf-to-100kb/' },
          { label: 'Compress Under 200 KB', href: '/compress-pdf-to-200kb/' },
          { label: 'Compress Under 500 KB', href: '/compress-pdf-under-500kb/' },
          { label: 'Compress Under 1 MB', href: '/compress-pdf-under-1mb/' },
          { label: 'Custom Size (Reduce PDF)', href: '/reduce-pdf-file-size/' },
          { label: 'Convert iPhone HEIC photos to PDF', href: '/guides/heic-iphone-photo-to-pdf/' },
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
      'ReadyDoc edits PDFs locally; cloud tools like Smallpdf, iLovePDF, and Adobe web upload them. Compare privacy, redaction, EXIF removal, and offline use.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-23',
    readMinutes: 4,
    ctaLabel: 'Open Zero-Upload Studio',
    sections: [
      {
        heading: 'How does ReadyDoc differ from cloud PDF tools like Smallpdf or iLovePDF?',
        summary:
          'Cloud PDF editors upload your file to remote servers to convert, merge, or compress pages. ReadyDoc runs PDF rendering, watermarking, pixel-flattened cover boxes, EXIF stripping, and byte-budget compression locally in browser memory with zero file uploads and no account.',
        table: {
          caption: 'Browser-Local Architecture vs. Server-Upload PDF Editors',
          headers: ['Capability / Safeguard', 'ReadyDoc (Client-Side Browser RAM)', 'Typical Cloud PDF Tools (Server-Side)'],
          rows: [
            ['Where files are processed', '100% locally in your browser via HTML Canvas, PDF.js & pdf-lib', 'Uploaded over HTTPS to vendor cloud servers for processing'],
            ['File bytes uploaded', '0 bytes uploaded during editing or export', 'Full PDF or photo transferred to external server storage'],
            ['Redaction safety', 'Pixel-flattened cover boxes overwrite raster pixels; 0 text layer left', 'Drawing shapes or highlights often keeps copyable text selectable unless paid redaction flattens it'],
            ['Camera EXIF / GPS stripping', 'Automatic on every export via Canvas bitmap re-encoding', 'Varies by tool; compressed downloads can retain metadata unless explicitly stripped'],
            ['Task caps & account walls', 'Unlimited free tasks, no account or email required', 'Commonly enforces daily free task caps, queues, or sign-up gates'],
            ['Offline capability', 'Works with Wi-Fi off or in airplane mode after the first load (PWA cache)', 'Requires active internet connection for upload and download'],
          ],
        },
        links: [
          { label: 'Run the 10-Second Offline Proof Test', href: '/about/#offline-proof-test' },
          { label: 'Inspect a PDF for Leaks', href: '/check-pdf-redaction/' },
          { label: 'Permanent redaction vs. blur & overlays', href: '/guides/permanent-redaction-vs-pdf-blur-or-overlays/' },
        ],
      },
      {
        heading: 'When should you avoid uploading a document to an online PDF site?',
        summary:
          'Avoid remote upload tools whenever a file proves identity or financial standing (national IDs, passports, bank statements, payslips, tax filings, and medical forms). Using a local browser tool eliminates server retention windows and third-party storage breach exposure.',
        bullets: [
          'Identity cards & passports: prevent raw scans from entering third-party logs or CDNs.',
          'Bank statements & payslips: eliminate account-number and IBAN exposure in transit.',
          'Verification check: open browser DevTools (Network tab) before exporting to confirm no document payload leaves the tab.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Can you verify ReadyDoc never uploads PDFs to a server?',
        answer:
          'Yes. Open DevTools → Network tab or disconnect your Wi-Fi / enable airplane mode before dropping a file. Watermarking, redaction, EXIF removal, and PDF export still finish cleanly.',
      },
      {
        question: 'Is ReadyDoc free without daily file limits?',
        answer:
          'Yes. All core tools (watermarking, permanent cover boxes, cropping, HEIC conversion, leak inspection, and KB-target compression) run free in your browser without accounts or daily quotas.',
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
      'Why black boxes and blur in a PDF can still leak ID or account numbers, and how flattening each page to pixels removes the copyable text for good.',
    publishedAt: '2026-12-16',
    updatedAt: '2026-12-23',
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
            ['Solid Colour Cover Box + Pixel Flattening (ReadyDoc)', 'No — 0 text stream remains', 'No — bitmap pixels only', 'No — underlying pixel buffer is overwritten directly on Canvas'],
          ],
        },
        links: [
          { label: 'Check Any PDF for Copyable Text Leaks', href: '/check-pdf-redaction/' },
          { label: 'Black Out a PDF Permanently', href: '/black-out-pdf-permanently/' },
        ],
      },
      {
        heading: 'How does ReadyDoc verify that a redacted PDF has no leaks?',
        summary:
          'ReadyDoc overwrites covered coordinates onto a fresh HTML Canvas before encoding exported PDFs without Author or Creator metadata. After building the file, ReadyDoc checks it for copyable text, annotations, and EXIF tags. If anything is left, it warns you and lets you decide before you download.',
        bullets: [
          '1. Automatic PII scan highlights emails, phone numbers, Luhn card digits, IBANs, and ID numbers locally for one-click covering.',
          '2. Export flattens every page to raster pixels, removing selectable text and camera GPS coordinates.',
          '3. Post-export self-verification confirms 0 copyable text characters, 0 annotations, and 0 GPS/EXIF headers unless you choose to export anyway.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Should I use Colour cover boxes or Blur on bank account numbers?',
        answer:
          'Always use Solid Colour cover boxes (Black, White, Slate, or Navy) for account numbers, IDs, and signatures. Reserve block-pixel Blur for non-sensitive background areas.',
      },
      {
        question: 'How can I test a PDF I already redacted in another program?',
        answer:
          'Drop the exported PDF into the ReadyDoc Leak Checker tool. It reports remaining searchable text characters, annotation layers, and identifying EXIF or PDF metadata immediately.',
      },
    ],
  },
];

export function getGuideBySlug(slug: string): GuideEntry | undefined {
  return GUIDES.find((g) => g.slug === slug);
}
