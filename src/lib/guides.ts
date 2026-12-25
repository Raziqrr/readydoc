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
    updatedAt: '2026-12-26',
    readMinutes: 5,
    ctaLabel: 'Watermark My ID Card',
    sections: [
      {
        heading: '1. Watermark an ID Card in Five Steps',
        summary:
          'You can do this in any phone or computer browser. The card photo is processed in browser memory and never uploaded to a server.',
        bullets: [
          'Open the Watermark ID Card tool and select Choose files to pick the photo or PDF of your card.',
          'Pick a style in the Watermark tab: Cross-line for a classic two-line band, or Tiled grid to cover the whole card lightly.',
          'Type the purpose, the recipient, and the date (templates below).',
          'Drag the mark so your photo, full name, and ID number stay readable.',
          'Export as PDF or JPG under 1 MB and send that copy, never the original photo.',
        ],
        links: [
          { label: 'Open the Watermark ID Card tool', href: '/watermark-id-online/' },
          { label: 'Watermark a passport copy', href: '/passport-watermark/' },
          { label: 'Watermark any PDF', href: '/watermark-pdf/' },
          { label: 'Submit an ID for apartment rental safely', href: '/guides/submit-id-for-apartment-rental-safely/' },
        ],
      },
      {
        heading: '2. Pair Two Marks Instead of One',
        summary:
          'A single small corner stamp is easy to crop away in ten seconds on any phone. A stronger layout pairs one clear Cross-line band near the edge with a faint Tiled grid crossing empty space behind the card details. Cropping out one mark breaks the card border, while trying to edit out the second ruins the printed background pattern.',
        copyTemplate: 'FOR VERIFICATION ONLY · TO: ACME REALTY · [DATE]',
      },
      {
        heading: '3. Name the Recipient and Date',
        summary:
          'Skip generic labels like CONFIDENTIAL or COPY. If an unmarked scan leaks from an email inbox or shared drive, you have no way to tell which company dropped it. Naming the exact recipient, purpose, and submission date ties that specific copy to one request and makes unauthorized reuse stand out instantly to the next reviewer.',
        links: [
          { label: 'More watermark text templates by purpose', href: '/guides/what-to-write-on-id-watermark/' },
        ],
        bullets: [
          'Rental check: "TENANCY APPLICATION ONLY · LANDLORD · [DATE]"',
          'Telecom plan: "MOBILE ACTIVATION ONLY · CARRIER · [DATE]"',
          'Employer HR: "ONBOARDING CHECK ONLY · COMPANY · [DATE]"',
          'Bank KYC: "ACCOUNT VERIFICATION ONLY · BANK NAME · [DATE]"',
        ],
      },
      {
        heading: '4. Choose Placement That Survives Human and Automated Checks',
        summary:
          'Every verification desk balances fraud deterrence against legibility. A watermark placed straight over your face photo or ID number makes reviewers ask for a clean resend, which defeats the point. Treat the card surface as protected zones and quiet zones before exporting.',
        table: {
          caption: 'Where to place watermark lines on an ID card copy',
          headers: ['Card zone', 'Put watermark here?', 'Practical reason'],
          rows: [
            ['Portrait face & eyes', 'No', 'Automated face checks and staff compare the portrait against your selfie or live appearance'],
            ['Full name & date of birth', 'Keep unobstructed', 'Core identity fields must read cleanly without squinting at characters'],
            ['ID serial / document number', 'Keep unobstructed', 'Even a thick stroke across one digit can fail validation or trigger rejection'],
            ['Card background & quiet corner edge', 'Yes (Cross-line / Corner seal)', 'Hard to crop cleanly without trimming rounded borders or background guilloche'],
            ['Open space around text lines', 'Yes (light Tiled grid)', 'Ties the whole frame to the recipient without overpowering dark printed ink'],
          ],
        },
      },
      {
        heading: '5. Prefer Solid Cover Boxes for Sensitive Digits',
        summary:
          'Not every recipient needs every field printed on your card. ReadyDoc includes both solid fill boxes (Black, White, Slate, or Navy) and large-block pixel Blur. For ID numbers, account digits, card verification codes, or signatures you are allowed to omit, solid cover boxes overwrite every pixel value permanently inside browser memory. Reserve Blur only for non-critical background areas.',
      },
      {
        heading: '6. Strip Hidden Phone Metadata Before Sending',
        summary:
          'Modern smartphone cameras record far more than pixels. A raw JPG or HEIC snapshot taken at your kitchen table can carry GPS coordinates (TIFF GPSInfo 0x8825), lens hints, exact capture time, and device model inside the header. Even a carefully watermarked copy still exposes your home location if you forward the original file straight from your camera roll.',
        bullets: [
          'ReadyDoc redraws every card onto an HTML canvas first, leaving original EXIF, XMP, and GPS headers behind automatically.',
          'Camera orientation is applied before saving so portrait cards stay upright across every desktop and mobile viewer.',
          'After downloading, drop the saved file into Leak Checker to confirm 0 GPS tags and 0 leftover PDF metadata headers.',
        ],
      },
      {
        heading: '7. Mistakes That Get an ID Copy Rejected or Reused',
        summary:
          'Most problems with watermarked ID cards come from rushing through these last checks.',
        bullets: [
          'Covering the face photo or ID number, so the person checking it cannot verify you.',
          'Writing only CONFIDENTIAL or COPY, with no recipient or date, so the copy works for anyone.',
          'Putting a single small mark in one corner, where it can be cropped off cleanly.',
          'Sending the original phone photo, which can still carry GPS location in its EXIF data.',
          'Uploading blank identity scans to a third-party website just to add a line of text.',
          'Forgetting to keep the unmarked original saved locally for future applications that need a new recipient and date.',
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
          { label: 'Why PDF file size increases after editing', href: '/guides/why-pdf-size-increases-after-editing/' },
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
          'Open the ReadyDoc Compress PDF Under 500 KB tool, pick your file, crop empty margins, and select Download. It runs in your browser for free with no sign-up and no upload.',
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
    updatedAt: '2026-12-26',
    readMinutes: 5,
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
        heading: '2. What to Keep vs. What to Redact by Request Type',
        summary:
          'Over-redacting gets your application stalled, while under-redacting hands over years of spending habits and full bank numbers. Decide what the recipient actually needs to confirm before drawing your first box.',
        table: {
          caption: 'Typical bank statement fields to keep vs. cover',
          headers: ['Request type', 'Usually keep visible', 'Usually safe to black out'],
          rows: [
            ['Proof of address', 'Full name, home address, bank name, statement date', 'Account/IBAN digits, card suffixes, balances, individual transactions'],
            ['Rental income check', 'Full name, statement period, salary credits, closing balance', 'Full account numbers, unrelated card spending, family transfers'],
            ['Merchant / refund dispute', 'Your name, the disputed transaction line, date, merchant name', 'Other transactions, full card numbers, running total if not needed'],
          ],
        },
        links: [
          { label: 'Redact a payslip or tax return safely', href: '/guides/redact-payslip-or-tax-return-safely/' },
        ],
      },
      {
        heading: '3. Step-by-Step Permanent Statement Redaction',
        summary:
          'Open the statement in the Hide & Crop tab. ReadyDoc runs locally in your browser, so your bank statement bytes never leave your device.',
        bullets: [
          'Use Find private text to scan for matching patterns using deterministic detectors: Luhn-checked payment card numbers (13–19 digits), ISO 13616 MOD-97 IBANs (15–34 characters), dashed or labelled national IDs, email addresses (including obfuscated "[at]" or "[dot]" forms), and 8–15 digit phone numbers (unlabelled digit runs are flagged lower confidence so you can review them first).',
          'Use Find & redact phrase to search and cover a specific word, account string, or employer name across every page at once.',
          'Draw manual cover boxes by dragging across any remaining lines, then adjust with the 8 resize handles, Arrow keys, or Delete.',
          'Open Export and choose Download. Every page is redrawn as a flat raster image inside a fresh PDF container with zero copyable text layers left.',
        ],
        links: [
          { label: 'Permanent redaction vs. blur & overlays', href: '/guides/permanent-redaction-vs-pdf-blur-or-overlays/' },
          { label: 'Check a redacted PDF for leaks', href: '/check-pdf-redaction/' },
        ],
      },
      {
        heading: '4. Spots People Commonly Forget on Multi-Page Statements',
        summary:
          'Even after covering the main header on page 1, the same sensitive details frequently reappear further down the PDF in smaller print. Do a quick sweep across every thumbnail before downloading.',
        bullets: [
          'Running headers and footers on pages 2, 3, and beyond often repeat your account number or customer reference.',
          'QR codes, payment barcodes, and remittance slips at the bottom of a page can encode the same digits you just covered.',
          'Description lines inside bank transfers sometimes list family names, rent addresses, phone numbers, or tax references.',
          'Summary boxes on the final page can reveal opening balances, overdraft limits, and credit card repayments even when page 1 is clean.',
        ],
      },
      {
        heading: '5. Choose the Right Cover Mode',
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
        heading: '6. Verify the Exported File and Lock Access if Needed',
        summary:
          'On every export (and every split file), ReadyDoc inspects the actual serialized output bytes before saving. It checks for copyable text characters, annotation tags, PDF metadata, JPEG GPSInfo (0x8825) and XMP headers, PNG eXIf or text chunks, and raw plaintext streams on encrypted PDFs, pausing download if anything leaks.',
        bullets: [
          'After downloading, drop the final file into the Leak Checker page to double-check zero hidden characters and zero identifying metadata.',
          'If emailing a sensitive statement directly, turn on Protect PDF with password in the Export tab. ReadyDoc encrypts the output with ISO 32000-2 AES-256-CBC (UTF-8 password up to 127 bytes and a random 32-byte owner secret zeroed after encryption).',
          'Because exported PDFs are flattened to images, text can no longer be copied, searched, or edited. Always keep your original unredacted statement somewhere safe.',
        ],
        links: [
          { label: 'Strip camera EXIF & GPS from photo scans', href: '/guides/strip-exif-gps-from-id-photos/' },
        ],
      },
      {
        heading: '7. Note on Redacting Downloaded CSVs vs. PDF Statements',
        summary:
          'Some banks offer both PDF statements and raw spreadsheet exports. Never edit a spreadsheet only by hiding columns or setting font colour to white before sending it — hidden cells remain readable in plain text. Export a clean PDF copy first, apply solid cover boxes over unneeded lines, and keep your original files untouched for future tax or mortgage requests.',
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
    updatedAt: '2026-12-26',
    readMinutes: 5,
    ctaLabel: 'Convert HEIC Locally',
    sections: [
      {
        heading: '1. Why iPhone HEIC Photos Fail Web Upload Forms',
        summary:
          'iPhones save camera photos in HEIC/HEIF containers to cut storage usage roughly in half compared with older JPEGs, while many banking, HR, and government portals still accept only PDF, JPG, or PNG. Public converter websites solve that by asking you to upload private scans to a remote server first. ReadyDoc verifies the container bytes locally (HEIC/HEIF brands heic, heix, hevc, hevx, mif1, and msf1, excluding AVIF-only files) and decodes straight inside your browser memory.',
        links: [
          { label: 'Compare local browser tools vs. cloud upload sites', href: '/guides/readydoc-vs-cloud-pdf-tools/' },
        ],
      },
      {
        heading: '2. How Decoding and Orientation Work in ReadyDoc',
        summary:
          'ReadyDoc tries your browser\'s native image decoder first (createImageBitmap), which takes zero extra download on Safari and other supported devices and works offline immediately. On browsers without native HEIC support, it lazily loads the CSP-safe heic-to/csp decoder and converts the image to JPEG at 0.92 quality in browser memory.',
        table: {
          caption: 'Native browser decoding vs. lazy CSP-safe fallback',
          headers: ['Decoder path', 'Extra download', 'Offline after page load', 'Output handling'],
          rows: [
            ['Native createImageBitmap', 'None (0 bytes)', 'Yes — works immediately', 'Reads pixels directly with from-image orientation'],
            ['Fallback heic-to/csp module', 'Fetched once on first HEIC file', 'Requires connection or HTTP cache (excluded from SW precache)', 'Decodes locally in browser memory at 0.92 JPEG quality'],
          ],
        },
        bullets: [
          'Drop one or several .heic or .heif photos directly into the HEIC to PDF tool.',
          'EXIF orientation tags are applied automatically (from-image) so vertical document shots land upright.',
          'Use -90° / +90° or Crop in Hide & Crop to straighten sideways shots and cut out table borders.',
          'Open Export to download one merged PDF with camera GPS and EXIF headers stripped during canvas rendering.',
        ],
      },
      {
        heading: '3. Managing Large 48 MP Captures and Multi-Page Packs',
        summary:
          'A single modern phone camera shot carries tens of millions of pixels once expanded onto a canvas. Converting five or six high-resolution HEIC scans in one pass can strain phone browser memory if left unchecked.',
        bullets: [
          'ReadyDoc enforces a 100,000,000-pixel safety guard on individual raster images so malformed files cannot freeze your tab.',
          'During export, rendering steps down automatically along a fixed edge ladder (3200, 2400, 1800, 1400, and 1000 px) if a device tab runs tight on memory.',
          'Crop away surrounding table surfaces first — trimming unused background frees bytes for sharper fine print when turning on a 500 KB or 1 MB size cap.',
          'You can mix HEIC front/back ID photos with an existing PDF bank statement or proof-of-address letter inside the exact same export batch.',
        ],
      },
      {
        heading: '4. Stripping Location Data When Switching From HEIC to PDF',
        summary:
          'Converting a photo without cleaning its header simply moves camera metadata from one container to another. When ReadyDoc draws your decoded HEIC image onto a fresh HTML canvas, TIFF GPSInfo coordinates (0x8825), lens serial hints, capture timestamps, and software tags are discarded automatically. The finished PDF uses updateMetadata: false, leaving Creator, Producer, and Author fields blank.',
        links: [
          { label: 'Remove GPS from iPhone & Android photos before uploading', href: '/guides/remove-gps-from-iphone-android-photos-before-uploading/' },
        ],
      },
      {
        heading: '5. Common HEIC Conversion Issues and Fixes',
        summary:
          'Use this checklist if an iPhone photo refuses to open or comes out too large for a portal cap.',
        table: {
          caption: 'Troubleshooting HEIC-to-PDF conversion in the browser',
          headers: ['Issue', 'Cause', 'Fix'],
          rows: [
            ['HEIC fails while offline', 'Fallback heic-to/csp chunk is excluded from the Service Worker precache', 'Reconnect briefly to load the decoder chunk (or use a browser with native HEIC support)'],
            ['File rejected as unsupported', 'mif1/msf1 file contains AVIF instead of HEIC', 'Export the photo as JPG or PNG from your device Photos app first'],
            ['Page shows sideways', 'Photo lacked a camera orientation tag', 'Select the page in Hide & Crop and select -90° or +90°'],
            ['Output PDF exceeds portal limit', 'Large 12 MP or 48 MP camera frames with wide desk borders', 'Crop tightly to the paper edges, then set a 500 KB or 1 MB File size limit'],
            ['Need front & back in one file', 'Portal offers only one upload box', 'Drop both HEIC photos together, reorder in the page rail, and export one PDF'],
          ],
        },
        links: [
          { label: 'Combine front and back IDs into one PDF', href: '/guides/combine-front-back-id-one-pdf/' },
          { label: 'Strip hidden EXIF & GPS metadata', href: '/guides/strip-exif-gps-from-id-photos/' },
        ],
      },
      {
        heading: '6. Best Camera Habits for Document Scans on iPhone',
        summary:
          'Even the best converter cannot rescue a blurry reflection across laminated plastic. Spend ten extra seconds capturing a flat, bright HEIC shot and your exported PDF will shrink smaller while staying sharp.',
        bullets: [
          'Shoot near indirect window daylight and tilt the phone slightly off-centre if overhead ceiling bulbs reflect off a glossy ID card.',
          'Hold the camera parallel to the paper so text lines run horizontally and cropping trims clean rectangles.',
          'Turn off Portrait mode and Live Photo effects before scanning text documents so edge blurring does not soften serial numbers or MRZ chevrons.',
          'Keep the original HEIC in your private archive, and send only the freshly cropped, GPS-stripped PDF export. If a portal rejects the PDF format unexpectedly, switch Export format to JPG so the same cropped, metadata-clean scan exports as a standard JPEG image.',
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
          { label: 'Remove GPS from iPhone & Android photos', href: '/guides/remove-gps-from-iphone-android-photos-before-uploading/' },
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
          'Or select the eye icon on the page 2 thumbnail in the page strip to mute the watermark on that single side.',
        ],
        links: [
          { label: 'Watermark a passport bio page safely', href: '/guides/passport-copy-watermark/' },
          { label: 'Convert iPhone HEIC document photos', href: '/guides/heic-iphone-photo-to-pdf/' },
          { label: 'Freelancer & contractor KYC checklist', href: '/guides/freelancer-contractor-kyc-document-checklist/' },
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
          { label: 'Submit an ID for apartment rental safely', href: '/guides/submit-id-for-apartment-rental-safely/' },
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
          'Open ReadyDoc and drop the personal ID photo or PDF (or select Try sample ID to test first).',
          'Type the purpose, recipient, and today\'s date, then drag the mark clear of your photo and ID number.',
          'Export the prepared copy and keep your original unwatermarked scan private.',
        ],
        links: [
          { label: 'ReadyDoc vs. cloud PDF tools', href: '/guides/readydoc-vs-cloud-pdf-tools/' },
          { label: 'Freelancer & contractor KYC checklist', href: '/guides/freelancer-contractor-kyc-document-checklist/' },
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
    updatedAt: '2026-12-26',
    readMinutes: 5,
    ctaLabel: 'Compress Under Portal Limit',
    sections: [
      {
        heading: 'What PDF file size limits do visa, banking, and HR portals require?',
        summary:
          'Most official web portals enforce per-file caps between 100 KB and 2 MB. Single-page ID slots typically stop at 100–200 KB. Visa and HR packets usually allow 500 KB–1 MB, and multi-page bank statements often stretch to 1–2 MB. Because every agency configures its own upload validator, always double-check the exact limit printed beside the form field before exporting.',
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
          { label: 'Why PDF file size increases after editing', href: '/guides/why-pdf-size-increases-after-editing/' },
        ],
      },
      {
        heading: 'Why does a 980 KB PDF still fail a 1 MB upload form?',
        summary:
          'Upload validators interpret "1 MB" inconsistently: some check strict decimal bytes (1,000,000 B) instead of binary MiB (1,048,576 B), and base64 or multipart request wrappers add overhead. Desktop file managers can also round numbers visually, displaying "1.0 MB" for a file weighing 1,032,000 bytes. Targeting 5%–10% below the stated ceiling prevents silent rejections.',
        table: {
          caption: 'Safe Export Targets Accounting for Decimal Byte Checks & Form Overhead',
          headers: ['Stated Portal Limit', 'Strict Decimal Limit', 'Safe ReadyDoc Target', 'Why Leave Headroom'],
          rows: [
            ['100 KB', '100,000 B', '90–95 KB', 'Avoids KiB vs KB rounding rejection'],
            ['200 KB', '200,000 B', '180–190 KB', 'Preserves buffer for multipart headers'],
            ['500 KB', '500,000 B', '450–475 KB', 'ReadyDoc 500 KB targets strictly < 500,000 B'],
            ['1 MB', '1,000,000 B', '900–950 KB', 'Prevents 980 KB MiB-to-decimal mismatch'],
            ['2 MB', '2,000,000 B', '1,800–1,900 KB', 'Leaves room for base64 or multipart framing'],
          ],
        },
      },
      {
        heading: 'How ReadyDoc Allocates Your Byte Budget Inside the Browser',
        summary:
          'Knowing how the compressor spends bytes makes it easier to get sharp text on the first download. ReadyDoc subtracts a container reserve first (8% for PDF and ZIP exports, 2% for JPG and PNG exports) so wrapper headers never push a file over the line.',
        bullets: [
          'For each page, JPEG quality runs a 5-step binary search between 0.92 and 0.35 at full canvas resolution before touching dimensions.',
          'Only if the lowest quality pass still exceeds that page budget does ReadyDoc step down along a fixed scale ladder (1.0, 0.85, 0.72, 0.58, 0.45, 0.34, and 0.25).',
          'Whenever scaling pushes a page long edge below 900 px, ReadyDoc raises a legibility warning so you can crop tighter or split the pack.',
          'If a form accepts standalone JPG instead of PDF for a single page, switching output format drops container overhead from 8% down to 2%.',
          'Custom KB accepts any integer from 10 KB to 50,000 KB inside the Export tab.',
        ],
      },
      {
        heading: 'How do you compress a multi-page ID under 500 KB without unreadable text?',
        summary:
          'Crop away empty desk background before reducing JPEG quality or render scale. Removing unneeded surrounding margins shifts every byte of budget onto printed characters, barcodes, and facial details so small digits stay legible at 200 KB or 500 KB. Shoot glossy plastic cards next to a window rather than using flash, because JPEG encoders spend far fewer bytes on smooth white paper than on harsh glare and shadows.',
        bullets: [
          'Step 1: Crop each phone photo tightly around the card or document edges, leaving a slim even border.',
          'Step 2: Rotate sideways pages upright before packing so angled corners waste zero space.',
          'Step 3: Drop blank reverse pages or optional marketing cover sheets that dilute the per-page byte share.',
          'Step 4: Pick 200 KB, 500 KB, or 1 MB in Export and inspect the zoomable preview at 100% before downloading.',
        ],
      },
      {
        heading: 'Worked Example: Splitting a 4-Page Tenancy Pack Across Tight Caps',
        summary:
          'Imagine uploading four camera scans (front ID, back ID, bank letter, and proof of address) that originally total 14.2 MB on your phone. Under a 1 MB decimal cap (1,000,000 B), ReadyDoc reserves 8% for PDF overhead, leaving ~920 KB total — roughly 230 KB per cropped page, which keeps printed lines clear after trimming desk borders.',
        bullets: [
          'If the exact same four scans hit a strict 500 KB cap (460 KB usable after 8% reserve), each sheet drops to ~115 KB — still readable for clean high-contrast letters, though dense statements benefit from splitting.',
          'If the portal offers separate slots for ID and proof of address, splitting into two 460 KB PDFs roughly doubles image sharpness across every page.',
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
          'Yes. ReadyDoc runs an iterative resolution and quality solver inside browser memory with zero file uploads.',
      },
      {
        question: 'What is the smallest custom KB limit ReadyDoc accepts?',
        answer:
          'The Custom KB field in the Export tab accepts targets from 10 KB up to 50,000 KB, though pushing dense multi-page scans too low triggers the 900 px legibility alert.',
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
    updatedAt: '2026-12-26',
    readMinutes: 5,
    ctaLabel: 'Open Zero-Upload Studio',
    sections: [
      {
        heading: 'How does ReadyDoc differ from cloud PDF tools like Smallpdf or iLovePDF?',
        summary:
          'Cloud PDF editors upload your file to remote servers to convert, merge, or compress pages. Even when vendors promise automatic deletion after an hour or two, your passport scan, bank statement, or tax return still crosses external networks, lands on remote disk storage, and sits inside someone else\'s security boundary. ReadyDoc runs PDF rendering, watermarking, pixel-flattened cover boxes, EXIF stripping, and byte-budget compression locally in browser memory with zero file uploads and no account.',
        table: {
          caption: 'Browser-Local Architecture vs. Server-Upload PDF Editors',
          headers: ['Capability / Safeguard', 'ReadyDoc (Client-Side Browser Memory)', 'Typical Cloud PDF Tools (Server-Side)'],
          rows: [
            ['Where files are processed', '100% locally in your browser via HTML Canvas, PDF.js & pdf-lib', 'Uploaded over HTTPS to vendor cloud servers for processing'],
            ['File bytes uploaded', '0 bytes uploaded during editing or export', 'Full PDF or photo transferred to external server storage'],
            ['Redaction safety', 'Pixel-flattened cover boxes overwrite raster pixels; 0 text layer left', 'Drawing shapes or highlights often keeps copyable text unless paid redaction flattens it'],
            ['Camera EXIF / GPS stripping', 'Automatic on every export via Canvas bitmap re-encoding', 'Varies by tool; compressed downloads can retain metadata unless explicitly stripped'],
            ['Task caps & account walls', 'Unlimited free tasks, no account or email required', 'Commonly enforces daily free task caps, queues, or sign-up gates'],
            ['Offline capability', 'Works with Wi-Fi off or in airplane mode after the first load (PWA cache)', 'Requires active internet connection for upload and download'],
            ['Open-source auditability', 'Public MIT-licensed repository on GitHub', 'Closed-source server processing pipelines'],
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
          'Contracts & tenancy packs: avoid sending unredacted client or landlord addresses to free online converters.',
          'Verification check: open browser DevTools (Network tab) before exporting to confirm no document payload leaves the tab.',
        ],
      },
      {
        heading: 'How to Verify Local Execution Yourself in 10 Seconds',
        summary:
          'Trusting a privacy claim is easier when you can verify it directly rather than taking a marketing page at its word. After loading ReadyDoc once, open DevTools (F12), switch to the Network tab, and toggle Offline mode (or switch off Wi-Fi). Drop a PDF, add a cover box, and download the finished copy. Editing and export complete cleanly without uploading a single byte of your file.',
        bullets: [
          'Online analytics or ad requests may appear on public pages outside an open document, though they never include document bytes, filenames, or typed editor text.',
          'Every line of PDF decoding, encryption, and export code is available for inspection under the MIT licence on GitHub.',
          'Because core scripts and the PDF worker are saved in the Service Worker cache, repeat offline sessions load instantly.',
        ],
      },
      {
        heading: 'Honest Trade-Offs Where Cloud Tools Still Fit Better',
        summary:
          'Running inside browser memory involves genuine trade-offs, and ReadyDoc is upfront about them so you pick the right tool for the job.',
        bullets: [
          'Flattened PDFs trade searchable text for permanence: if you need to edit a 50-page brochure or keep selectable vector fonts in a public handout, a desktop editor or vector tool fits better.',
          'Device memory limits apply: ReadyDoc caps individual raster images at 100,000,000 pixels and steps down along a 3,200 → 1,000 px ladder to keep tabs responsive.',
          'No cloud history or cross-device sync: nothing is saved to an account, so keep original source files stored locally.',
          'Offline HEIC caveat: native Safari decoding works offline immediately; browsers needing the fallback heic-to/csp decoder fetch that module on demand.',
        ],
      },
      {
        heading: 'Quick Decision Guide Before Opening Any PDF Site',
        summary:
          'Ask two quick questions before uploading a file anywhere online: first, would I be comfortable if this document appeared in a leaked inbox next year; second, do I need live editable text or simply a verified copy for a portal or email? Whenever a file carries government numbers, signatures, home addresses, or financial balances — and you only need a finished copy — processing locally in browser memory eliminates an entire layer of third-party exposure.',
        table: {
          caption: 'Choosing local browser prep vs. cloud editing',
          headers: ['Document task', 'Best tool type', 'Key reason'],
          rows: [
            ['Watermarking an ID or passport copy', 'Local browser (ReadyDoc)', 'Avoids sending blank scans to remote servers'],
            ['Blacking out bank numbers or payslips', 'Local browser (ReadyDoc)', 'Flattens pixels permanently and keeps files on-device'],
            ['Collaborative team brochure editing', 'Desktop or cloud vector suite', 'Preserves live multi-user comments and editable text'],
            ['Shrinking sensitive scans under 500 KB / 1 MB', 'Local browser (ReadyDoc)', 'Meets strict decimal byte caps offline with zero file uploads'],
          ],
        },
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
    updatedAt: '2026-12-26',
    readMinutes: 5,
    ctaLabel: 'Open Permanent Redaction Tool',
    sections: [
      {
        heading: 'Does drawing a black box or blur over a PDF permanently hide text?',
        summary:
          'No. Placing a standard black rectangle in a viewer or annotator only adds a top visual shape while leaving underlying characters intact in the PDF content stream. Anyone can press Ctrl+F, select text behind the box, or delete the rectangle. The file looks finished visually, which is why so many accidental leaks happen right before legal filings, rental applications, or support tickets.',
        table: {
          caption: 'Visual Hiding Methods Compared Against Recoverability Risks',
          headers: ['Redaction Method', 'Ctrl+F Searchable?', 'Copy-Paste Text?', 'Reversible / Attackable?'],
          rows: [
            ['PDF rectangle / marker annotation', 'Yes — full text remains indexed', 'Yes — drag-select extracts hidden digits', 'Yes — deleting or moving the shape reveals the original text'],
            ['Black highlight or dark text background', 'Yes — text stream untouched', 'Yes — changing background colour reveals characters', 'Yes — trivial to undo in any PDF viewer'],
            ['Gaussian / low-radius blur on raw text', 'Depends on layer', 'Depends on layer', 'Can be partially inferred when blurred shapes keep character cadence'],
            ['Partial CropBox trim in standard editors', 'Yes — MediaBox retains clipped area', 'Yes — expanding crop box recovers content', 'Yes — hidden edges stay embedded inside the file'],
            ['Solid Colour Cover Box + Pixel Flattening (ReadyDoc)', 'No — 0 text stream remains', 'No — bitmap pixels only', 'No — underlying pixel buffer is overwritten directly on Canvas'],
          ],
        },
        links: [
          { label: 'Check Any PDF for Copyable Text Leaks', href: '/check-pdf-redaction/' },
          { label: 'Black Out a PDF Permanently', href: '/black-out-pdf-permanently/' },
          { label: 'Redact a payslip or tax return safely', href: '/guides/redact-payslip-or-tax-return-safely/' },
        ],
      },
      {
        heading: 'Why Blur and Pixelation Fall Short for Printed Numbers',
        summary:
          'Blur filters mix neighbouring pixel brightness values rather than replacing them with a uniform colour. On crisp digital screenshots or uniform banking fonts, fixed character widths, ascenders, and digit silhouettes often remain surprisingly recognizable behind light blur. When a document holds an account number, salary, passport serial, or tax identifier, always reach for an opaque solid box (Black, White, Slate, or Navy). Reserve Blur strictly for visual context where confidentiality does not hinge on hiding digits or names.',
      },
      {
        heading: 'How to Spot Hidden Text Behind a "Redacted" PDF',
        summary:
          'Before emailing any edited PDF, run two fast sanity checks. First, press Ctrl+F inside a desktop viewer and search for a word or four-digit chunk you tried to hide — if the viewer highlights the black rectangle, the text stream is still live. Second, drop the file into ReadyDoc\'s Leak Checker page to scan copyable text layers, movable annotation overlays, AcroForm fields, PDF Info/XMP metadata, and embedded EXIF GPS tags locally in browser memory.',
      },
      {
        heading: 'How does ReadyDoc verify that a redacted PDF has no leaks?',
        summary:
          'ReadyDoc overwrites covered coordinates onto a fresh HTML Canvas before encoding exported PDFs without Author or Creator metadata (updateMetadata: false). After building the file, ReadyDoc checks it for copyable text, annotations, and EXIF tags. If anything is left, it warns you and lets you decide before you download.',
        bullets: [
          '1. Automatic PII scan highlights emails, phone numbers, Luhn card digits, IBANs, and ID numbers locally for one-click covering.',
          '2. Export flattens every page to raster pixels, removing copyable text and camera GPS coordinates.',
          '3. Post-export self-verification confirms 0 copyable text characters, 0 annotations, and 0 GPS/EXIF headers unless you choose to export anyway.',
          '4. Optional ISO 32000-2 AES-256-CBC password encryption locks who can open the redacted file before transit.',
        ],
      },
      {
        heading: 'Why White-Out Text and Incremental Saves Still Expose Secrets',
        summary:
          'Two subtle mistakes catch people even when they avoid black annotation boxes. First, drawing a white shape over dark text hides it visually while leaving the original characters searchable and selectable — someone copying the paragraph gets every hidden word cleanly. Second, redacting in an app that writes incremental PDF updates can leave the old unredacted stream sitting inside an earlier trailer revision inside the very same file.',
        bullets: [
          'Inspect any redacted file with Ctrl+A followed by Ctrl+C into a plain text editor: if anything pastes back, the underlying text layer is still alive.',
          'Check document properties for leftover Author, Creator, Title, or Subject strings that reveal employer names or draft revision titles.',
          'ReadyDoc builds a single-revision PDF from raw pixels with updateMetadata: false, discarding earlier revisions, AcroForm values, sticky-note comments, and hidden object streams altogether.',
          'When working on multi-page legal or financial packets, verify every split export file individually rather than assuming page 1 reflects the whole bundle. ReadyDoc runs that same byte-level check automatically on every split file before download.',
        ],
      },
      {
        heading: 'Quick Pre-Send Verification Routine for Any Redacted PDF',
        summary:
          'Whether you prepared a file in ReadyDoc or another desktop PDF editor, spend thirty seconds verifying three things before hitting Send: press Ctrl+F for a word you covered, inspect the Document Properties metadata fields, and drop the copy into Leak Checker to inspect text streams, annotations, and embedded XMP or EXIF headers directly inside your browser memory.',
        bullets: [
          'If Ctrl+F finds text inside a black rectangle, discard that file immediately and re-export through a raster-flattening tool.',
          'Remember that cropped margins in standard editors often remain inside MediaBox coordinates until flattened onto a fresh canvas.',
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
  {
    slug: 'submit-id-for-apartment-rental-safely',
    ctaHref: '/watermark-id-online/',
    category: 'Identity & KYC',
    visual: 'cross-line',
    title: 'How to Submit an ID for an Apartment Rental Safely',
    seoTitle: 'Submit an ID for Apartment Rental Safely — ReadyDoc',
    description:
      'Prepare IDs and proof of address for landlords safely: watermark the agent name and date, cover unneeded digits, and strip phone GPS tags locally.',
    publishedAt: '2026-12-26',
    updatedAt: '2026-12-26',
    readMinutes: 4,
    ctaLabel: 'Watermark Rental ID',
    sections: [
      {
        heading: '1. Why Rental Inquiries Are High-Risk for Reuse',
        summary:
          'When you tour three or four apartments in a single week, you often email or message ID copies, payslips, and utility bills to multiple agents and private landlords before a lease is signed. Those attachments routinely sit inside shared agency inboxes, chat histories, and forwarded threads long after the flat is rented to someone else.',
        bullets: [
          'Never send an unmarked ID photo during an initial viewing inquiry when only a viewing appointment is being scheduled.',
          'Create a separate watermarked copy naming each agency or landlord so leaked files are traceable back to one recipient.',
          'Strip phone GPS coordinates and camera headers so a snapshot taken at your current home does not expose extra location details.',
        ],
      },
      {
        heading: '2. What Landlords Usually Need vs. What You Can Protect',
        summary:
          'Legitimate agents verify your identity, right to rent, and ability to pay rent. They rarely need your full bank account number, unrelated transaction history, or raw phone EXIF metadata.',
        table: {
          caption: 'Typical rental pack documents and safe preparation steps',
          headers: ['Document', 'Keep clearly readable', 'Safe privacy step before sending'],
          rows: [
            ['National ID or driving licence', 'Portrait face, full name, expiry date, required identity field', 'Add Cross-line watermark naming the agency and date; mute rear barcodes if needed'],
            ['Passport bio page', 'Photo, name, nationality, expiry date, bottom MRZ if requested', 'Place stamp strictly in upper margin above portrait and bottom <<< lines'],
            ['Bank statement (proof of income)', 'Full name, address, issue date, salary deposits', 'Black out full account/IBAN numbers and unrelated daily spending permanently'],
            ['Utility bill (proof of address)', 'Your name, current address, billing date', 'Cover customer payment numbers or QR codes that repeat account references'],
          ],
        },
        copyTemplate: 'TENANCY APPLICATION ONLY · TO: [AGENCY NAME] · [DATE]',
      },
      {
        heading: '3. Build One Clean Rental Packet in Five Minutes',
        summary:
          'Instead of sending six loose photos over chat where pages arrive out of order and GPS tags remain attached, combine everything into one tidy, size-capped PDF inside browser memory.',
        bullets: [
          'Drop front and back ID images, your redacted payslip, and your proof-of-address PDF into ReadyDoc.',
          'Order the pages in the top strip so your ID photo lands first, followed by supporting financial proof.',
          'Use the Pages range control ("1-2") to place the agency watermark on identity pages while leaving small payslip totals clear.',
          'Switch to Hide & Crop and draw solid Black, White, Slate, or Navy boxes over account digits and unrelated transactions.',
          'Open Export, pick 1 MB or 500 KB if the listing portal sets a strict cap, and inspect every page at 100% zoom before downloading.',
        ],
        links: [
          { label: 'Combine front and back IDs into one PDF', href: '/guides/combine-front-back-id-one-pdf/' },
          { label: 'Redact a payslip or tax return safely', href: '/guides/redact-payslip-or-tax-return-safely/' },
          { label: 'What to write on an ID watermark', href: '/guides/what-to-write-on-id-watermark/' },
        ],
      },
      {
        heading: '4. Quick Checks Before You Hit Send',
        summary:
          'A two-minute audit catches the mistakes that lead to awkward back-and-forth emails or accidental over-sharing.',
        bullets: [
          'Check that the recipient name printed in the watermark actually matches the agency receiving this email (never recycle last week\'s copy).',
          'Open the saved PDF in Leak Checker to confirm 0 copyable text layers remain behind covered bank digits and 0 GPS tags survived.',
          'Ask the agency how they delete rejected applications so you know whether to follow up once the apartment goes to someone else.',
          'Save a dated copy in a private folder on your computer so you always know which letting agent holds which watermarked version.',
          'If a listing form enforces a strict 500 KB or 1 MB cap, inspect the final PDF at 100% zoom so dates and names remain clear before uploading.',
        ],
        links: [
          { label: 'Check a prepared PDF in Leak Checker', href: '/check-pdf-redaction/' },
        ],
      },
    ],
    faqs: [
      {
        question: 'Can a landlord refuse a watermarked ID copy?',
        answer:
          'Most agencies accept purpose-bound watermarks as long as your portrait, full name, expiry date, and required verification fields stay unobstructed. If an agency refuses without a clear reason, ask how they store copies before sending a blank scan.',
      },
      {
        question: 'Should I send my ID over messaging apps for a viewing?',
        answer:
          'Avoid sending full IDs just to book a viewing. When a formal application requires documents, send a watermarked, metadata-stripped PDF directly to the verified agency portal or official email address.',
      },
      {
        question: 'Does ReadyDoc keep a copy of my rental documents?',
        answer:
          'No. Every file is decoded, watermarked, redacted, and exported inside browser memory with zero file uploads.',
      },
    ],
  },
  {
    slug: 'redact-payslip-or-tax-return-safely',
    ctaHref: '/black-out-pdf-permanently/',
    category: 'Permanent Redaction',
    visual: 'flatten-redact',
    title: 'How to Redact a Payslip or Tax Return Permanently',
    seoTitle: 'Redact a Payslip or Tax Return Safely — ReadyDoc',
    description:
      'Black out tax IDs, bank digits, and payroll codes on payslips or tax returns permanently by flattening pages in browser memory with zero file uploads.',
    publishedAt: '2026-12-26',
    updatedAt: '2026-12-26',
    readMinutes: 4,
    ctaLabel: 'Redact Payslip Safely',
    sections: [
      {
        heading: '1. Why Payroll PDFs Are Easy to Over-Share',
        summary:
          'Payslips and tax returns pack almost every piece of information someone could use for identity theft onto one or two pages: full name, home address, employer name, national insurance or tax ID, payroll reference, gross pay, deductions, and the bank account receiving salary deposits. When a landlord, broker, or lender asks to verify income, they rarely need every single line on that sheet.',
      },
      {
        heading: '2. Decide What to Keep Visible vs. Cover Permanently',
        summary:
          'Ask the requesting party which fields are actually required before opening the file. Cover unneeded sensitive identifiers with opaque solid boxes (never blur or semi-transparent highlighter markers).',
        table: {
          caption: 'Payslip and tax-return fields to review before sending',
          headers: ['Field on document', 'Landlord income check', 'Recommended redaction approach'],
          rows: [
            ['Full name, employer, pay period', 'Usually required', 'Keep completely readable so the check passes'],
            ['Net pay / annual taxable income', 'Usually required', 'Keep visible unless only employment confirmation is requested'],
            ['Tax ID / national insurance / SSN', 'Rarely needed for rentals', 'Cover completely with solid Black, White, Slate, or Navy box'],
            ['Salary deposit bank & IBAN digits', 'Rarely needed', 'Cover full digits (leaving last 4 only if explicitly requested)'],
            ['Internal payroll ID / employee PIN', 'Not needed externally', 'Cover cleanly to prevent employer HR impersonation'],
            ['Medical, union, or child-support deductions', 'Private personal data', 'Black out line descriptions and amounts when not required'],
          ],
        },
      },
      {
        heading: '3. Step-by-Step Permanent Redaction in ReadyDoc',
        summary:
          'Because standard PDF annotation tools leave text sitting silently beneath black shapes, always flatten pages to fresh bitmap pixels and verify the exported bytes.',
        bullets: [
          'Open the Permanent Redact tool and choose your payslip or tax PDF. It stays in browser memory and is never uploaded.',
          'Run Find private text inside Hide & Crop to catch matching emails, phone numbers, card digits, IBANs, and labelled IDs automatically.',
          'Use Find & redact phrase to locate a specific tax number or payroll code across multi-page tax returns in one sweep.',
          'Draw manual solid cover boxes over personal deductions, employee numbers, and bank digits; use the 8 handles or Arrow keys to align edges tightly.',
          'Check every page footer and barcode — payroll PDFs frequently repeat tax references or employee codes at the bottom of page 2.',
          'Open Export and select Download. ReadyDoc paints every box straight into flat pixels and builds a fresh PDF with updateMetadata turned off.',
        ],
        links: [
          { label: 'Black out bank account numbers permanently', href: '/guides/redact-bank-statement-safely/' },
          { label: 'Permanent redaction vs. blur & black shapes', href: '/guides/permanent-redaction-vs-pdf-blur-or-overlays/' },
          { label: 'Check exported PDF in Leak Checker', href: '/check-pdf-redaction/' },
        ],
      },
      {
        heading: '4. Double-Check Totals and Metadata Before Sending',
        summary:
          'Covering one deduction line while leaving gross pay, tax paid, and net pay visible lets anyone subtract totals if they want to infer that line — decide upfront whether summary figures should stay visible or be covered too. Before emailing, turn on Protect PDF with password inside Export if sending directly over email, then run the finished file through Leak Checker to confirm 0 copyable characters and 0 overlay annotations survived.',
        bullets: [
          'Look closely at employer logos, branch codes, and year-to-date tables on page 2 where personal tax identifiers often repeat.',
          'Remember that flattened PDFs lose Ctrl+F searchability permanently, so keep your untouched payroll PDF archived for your own tax filings.',
          'Send passwords over a separate channel (such as SMS or phone call) rather than pasting the unlock code inside the same email as the PDF attachment. Check the exported PDF properties and final file size once before sending so both privacy and upload-limit checks pass on the first attempt.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Will solid cover boxes survive when someone opens my payslip in Adobe or Preview?',
        answer:
          'Yes. ReadyDoc burns every box into flat image pixels and discards original vector text streams and annotations, so no viewer can delete or peer behind the box.',
      },
      {
        question: 'Should I blur my tax ID instead of using a black box?',
        answer:
          'No. Crisp digital PDF fonts can leave recognizable digit shapes behind light blur. Always use opaque solid Colour cover boxes (Black, White, Slate, or Navy) for numbers and text.',
      },
      {
        question: 'Why did my redacted payslip stop being searchable with Ctrl+F?',
        answer:
          'Removing Ctrl+F searchability is exactly what proves the underlying text stream is gone. Keep your original unredacted copy stored safely for your own tax records.',
      },
    ],
  },
  {
    slug: 'remove-gps-from-iphone-android-photos-before-uploading',
    ctaHref: '/strip-exif-gps-photos/',
    category: 'Metadata Privacy',
    visual: 'exif-strip',
    title: 'How to Remove GPS Location From iPhone & Android Photos Before Uploading',
    seoTitle: 'Remove GPS From iPhone & Android Photos — ReadyDoc',
    description:
      'Stop phone photos from leaking your home address. Learn how iOS, Android, and local browser canvas export strip EXIF GPS tags before uploading files.',
    publishedAt: '2026-12-26',
    updatedAt: '2026-12-26',
    readMinutes: 4,
    ctaLabel: 'Strip Photo GPS Now',
    sections: [
      {
        heading: '1. Why Everyday Document Photos Carry Your Home Address',
        summary:
          'By default, both iPhones and Android handsets embed location tags inside every photo taken with the camera app. That helps organize travel albums on your own phone, yet it becomes a quiet privacy leak whenever you photograph an ID card, sold item, receipt, or tenancy document at home and attach the raw file to an email, cloud folder, or web form.',
        bullets: [
          'JPEG headers store latitude, longitude, and altitude inside TIFF GPSInfo (tag 0x8825) inside the APP1 EXIF segment.',
          'PNG files can carry eXIf chunks plus embedded tEXt, zTXt, and iTXt text metadata blocks.',
          'Software tags, capture timestamps, and device model identifiers often ride along in XMP packets or JPEG comment markers (0xFE COM).',
        ],
      },
      {
        heading: '2. Built-In Phone Settings vs. Cleaning Existing Photos',
        summary:
          'Changing camera settings stops future photos from recording location, though it does not scrub shots already sitting in your gallery. Cleaning existing images right before uploading guarantees no stray location tags slip out.',
        table: {
          caption: 'How different sharing paths handle phone GPS metadata',
          headers: ['Method', 'Removes GPS from existing shots?', 'Notes & caveats'],
          rows: [
            ['Email or cloud drive attachment', 'Usually no', 'Delivers full raw file bytes including GPSInfo and camera headers'],
            ['Messaging apps (standard photo send)', 'Often yes (varies by app)', 'Sending "as document" or "original file" bypasses stripping completely'],
            ['iOS Share Sheet → Options → toggle Location off', 'Yes for that single share', 'Easy to forget on desktop transfers; still worth inspecting PNG/PDF exports'],
            ['ReadyDoc canvas export (JPG, PNG, or PDF)', 'Yes — every export format', 'Applies orientation first, discards EXIF/GPS/XMP/COM, and verifies output bytes'],
          ],
        },
      },
      {
        heading: '3. Clean One Photo or a Batch Locally in ReadyDoc',
        summary:
          'ReadyDoc strips hidden headers by redrawing pixels onto a clean HTML canvas inside your browser memory, baking orientation upright so vertical portraits never tip sideways once EXIF tags are gone.',
        bullets: [
          'Open the Strip EXIF / GPS tool and choose one or more JPG, PNG, WebP, or HEIC photos.',
          'Optional: rotate sideways scans, crop away desk clutter, or add a recipient watermark in the same pass.',
          'Leave File size on Original (high quality) or select PNG for lossless graphics with transparency preserved.',
          'Download clean individual photos, one merged PDF, or a ZIP archive (fflate deflate level 6).',
          'Before sharing, drop the exported copy into Leak Checker to confirm 0 GPSInfo (0x8825), XMP, comment, or PNG text chunks survived.',
        ],
        links: [
          { label: 'How canvas export strips EXIF & GPS', href: '/guides/strip-exif-gps-from-id-photos/' },
          { label: 'Convert iPhone HEIC photos to PDF', href: '/guides/heic-iphone-photo-to-pdf/' },
          { label: 'Check any photo in Leak Checker', href: '/check-pdf-redaction/' },
        ],
      },
      {
        heading: '4. Quick Habits to Avoid Re-Attaching the Raw File',
        summary:
          'The single most common mistake is running a photo through a privacy cleaner and then accidentally uploading the untouched copy from your gallery because both thumbnails look identical. Rename the cleaned export immediately (for example, adding "-clean" or the recipient name) or delete the raw scan once you no longer need the original.',
        bullets: [
          'Check camera privacy settings on both iOS (Settings → Privacy & Security → Location Services → Camera) and Android (Camera → Settings → Location tags) if you want new document photos captured without coordinates by default.',
          'Keep in mind that turning off camera GPS does not remove device model, capture timestamp, or PNG text chunks — re-encoding through ReadyDoc strips all of those cleanly in one pass.',
          'Always verify the final exported copy in Leak Checker before sending identity photos to landlords, employers, or online marketplaces. Confirming 0 GPSInfo (0x8825) tags, 0 XMP packets, and 0 PNG text chunks takes only a second inside browser memory and prevents accidental oversharing.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Does taking a screenshot of a photo also remove GPS metadata?',
        answer:
          'Screenshots usually drop camera GPS coordinates, though they lower resolution, add phone status bars, and can still carry PNG text chunks. Exporting through ReadyDoc keeps full sharpness and cleans every metadata block deterministically.',
      },
      {
        question: 'Will my vertical photos turn sideways after stripping EXIF?',
        answer:
          'No. ReadyDoc applies camera orientation during canvas rendering before discarding the EXIF orientation tag, so portraits remain upright in every viewer.',
      },
      {
        question: 'Are my photos uploaded to check or strip GPS tags?',
        answer:
          'No. Inspection and canvas re-encoding both happen inside browser memory with zero file uploads.',
      },
    ],
  },
  {
    slug: 'freelancer-contractor-kyc-document-checklist',
    ctaHref: '/combine-id-front-and-back-pdf/',
    category: 'Multi-Page Pack',
    visual: 'front-back',
    title: 'Freelancer & Contractor KYC Document Checklist (Safe Preparation)',
    seoTitle: 'Freelancer & Contractor KYC Checklist — ReadyDoc',
    description:
      'Prepare client KYC packs cleanly: combine front and back IDs, add scoped watermarks, redact private bank digits, and strip metadata before sending.',
    publishedAt: '2026-12-26',
    updatedAt: '2026-12-26',
    readMinutes: 4,
    ctaLabel: 'Build KYC PDF Pack',
    sections: [
      {
        heading: '1. Why Contractors Repeat KYC Packs More Often Than Employees',
        summary:
          'Independent consultants, designers, and developers regularly onboard with new agencies, payment platforms, and overseas clients. Each vendor portal asks for roughly the same bundle — government ID, proof of residential address, and tax or bank confirmation — yet each one wants different file names, byte caps, and page combinations. Keeping one repeatable local workflow prevents hasty uploads to unknown cloud converters.',
      },
      {
        heading: '2. Standard Freelancer KYC Checklist',
        summary:
          'Keep clean master scans stored privately offline, then export a fresh recipient-specific copy for every new contract or platform check.',
        table: {
          caption: 'Common contractor KYC documents and safe prep actions',
          headers: ['Pack item', 'Purpose', 'How to prepare locally'],
          rows: [
            ['National ID or driving licence (front & back)', 'Identity verification', 'Combine into 1 two-page PDF, rotate upright, watermark page 1 with client name & date, mute rear barcode if needed'],
            ['Passport bio page', 'International onboarding', 'Watermark strictly in upper margin, keeping face photo and bottom <<< MRZ lines unobstructed'],
            ['Recent utility bill or bank letter', 'Proof of residential address', 'Cover unrelated balances or payment QR codes with solid Colour boxes while keeping name, address, and date sharp'],
            ['Bank account / payout confirmation', 'Invoice settlement', 'Keep account holder name, IBAN/routing, and bank logo clear; redact unrelated transaction rows'],
            ['Signed contract or tax form (W-8BEN / W-9 style)', 'Compliance filing', 'Flatten completed form fields and signatures so values cannot be edited later; add AES-256 open password if emailing'],
          ],
        },
        copyTemplate: 'CONTRACTOR ONBOARDING ONLY · TO: [CLIENT NAME] · [DATE]',
      },
      {
        heading: '3. Assemble One Upload-Ready Pack Without Cloud Uploads',
        summary:
          'Mixed formats (an iPhone HEIC card photo, a PNG scan, and an existing bank PDF) merge directly inside ReadyDoc browser memory.',
        bullets: [
          'Drop every file for that client into the Combine ID PDF tool together and arrange thumbnails in the exact order requested.',
          'Crop out desk edges and blank margins first — tight borders keep multi-page bundles readable under 1 MB or 500 KB limits.',
          'Scope watermarks with the Pages range control ("1-2") so identity cards carry the client name and date while dense tax forms stay clean.',
          'Run Leak Checker on the final saved PDF to confirm 0 copyable text layers remain behind redacted bank digits and 0 GPS headers survived.',
        ],
        links: [
          { label: 'Combine front and back IDs into one PDF', href: '/guides/combine-front-back-id-one-pdf/' },
          { label: 'What to write on an ID watermark', href: '/guides/what-to-write-on-id-watermark/' },
          { label: 'Why watermark before sending', href: '/guides/why-watermark-id-before-sending/' },
          { label: 'Portal PDF file size caps', href: '/guides/portal-file-caps/' },
        ],
      },
      {
        heading: '4. Keeping Track of What You Sent Where',
        summary:
          'Name every exported PDF with the recipient and date (for example, "kyc-acme-corp-2026-12-26.pdf") and store it in a client archive folder on your own drive rather than reusing generic "id-final.pdf" files. That pairs cleanly with the printed watermark text so you always know exactly which vendor received which copy.',
        bullets: [
          'Keep one unwatermarked master folder encrypted locally on your own device, and generate fresh recipient-specific exports for each new agency or payment platform.',
          'Before emailing bank or tax PDFs directly outside a portal, enable Protect PDF with password inside the Export tab (ISO 32000-2 AES-256-CBC encryption) and send the password over a separate channel.',
          'Review every exported bundle at 100% zoom whenever a tight 500 KB or 1 MB cap triggers ReadyDoc\'s 900 px legibility alert so onboarding reviewers never bounce blurry numbers back. If a client accepts separate uploads for identity and proof of address, splitting the pack gives every page double the sharpness without lowering quality.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Can I keep watermarks on my ID pages and turn them off on the utility bill?',
        answer:
          'Yes. Open the Pages scope selector inside the Watermark tab, enter a custom range such as "1-2", or select the eye icon on individual page thumbnails to mute watermarks on supporting sheets.',
      },
      {
        question: 'Can I mix HEIC phone photos with PDF tax forms in one pack?',
        answer:
          'Yes. Drop HEIC, JPG, PNG, WebP, and PDF files together into ReadyDoc, reorder thumbnails, and export a single PDF.',
      },
      {
        question: 'Does flattening a signed contract affect readability?',
        answer:
          'Leave File size on Original for maximum clarity (up to 3,200 px on the long edge at high quality). Flattening locks filled fields and signatures into static pixels while keeping a crisp visual layout.',
      },
    ],
  },
  {
    slug: 'why-pdf-size-increases-after-editing',
    ctaHref: '/reduce-pdf-file-size/',
    category: 'Upload Limits',
    visual: 'size-budget',
    title: 'Why PDF File Size Grows After Editing',
    seoTitle: 'Why PDF File Size Increases After Editing — ReadyDoc',
    description:
      'Understand why edited or redacted PDFs often grow larger than originals, and how rebuilding a clean single-revision PDF hits your exact KB target.',
    publishedAt: '2026-12-26',
    updatedAt: '2026-12-26',
    readMinutes: 4,
    ctaLabel: 'Resize PDF to Exact KB',
    sections: [
      {
        heading: '1. The Paradox of Editing a Small PDF',
        summary:
          'It catches almost everyone off guard: you open a 300 KB PDF, draw two tiny black boxes or add a one-line watermark, click Save, and suddenly the file weighs 1.8 MB. That jump is rarely caused by your two boxes. It happens because of how PDF internals store edits, fonts, and page images.',
      },
      {
        heading: '2. Five Real Reasons Edited PDFs Grow Larger',
        summary:
          'Most unexpected size spikes come from one of these underlying behaviours.',
        table: {
          caption: 'Common causes of sudden PDF size growth',
          headers: ['Cause', 'What happened inside the file', 'How to fix it'],
          rows: [
            ['Incremental saves', 'Viewer appended new objects onto the end of the file while keeping old revisions intact', 'Rebuild a fresh single-revision PDF container with zero leftover history'],
            ['Vector-to-raster expansion', 'Tiny vector text PDFs turned into high-resolution uncompressed or high-quality bitmap pages', 'Crop empty margins and set an explicit KB/MB ceiling instead of leaving output uncapped'],
            ['Embedded font subsets', 'Adding annotations or text stamps embedded a full extra font dictionary inside the PDF', 'Flatten pages to unified images when editing identity or submission copies'],
            ['High-res phone photos dropped in', 'Inserting one 48 MP camera scan added several megabytes beside crisp text sheets', 'Trim desk edges and enable ReadyDoc 500 KB or 1 MB compression'],
            ['Uncompressed metadata / XMP', 'Desktop editors added editing thumbnails, XMP packets, or preview caches', 'Export cleanly with updateMetadata: false to drop bloated metadata dictionaries'],
          ],
        },
      },
      {
        heading: '3. Why ReadyDoc Keeps Output Size Predictable',
        summary:
          'Instead of appending incremental revisions onto an old PDF, ReadyDoc creates a brand-new single-revision container with updateMetadata turned off and tunes every page directly towards your decimal byte limit.',
        bullets: [
          'PDF and ZIP exports hold back an 8% container reserve (2% for JPG and PNG) so wrapper headers never push a file over the line.',
          'JPEG encoding runs a 5-step binary search across quality from 0.92 down to 0.35 at full canvas scale before stepping dimensions down along the scale ladder (1.0, 0.85, 0.72, 0.58, 0.45, 0.34, and 0.25).',
          'If a single-page vector invoice turns larger when saved on Original (0.92 quality, default 3,200 px edge ceiling), entering a Custom KB target from 10 KB to 50,000 KB brings it cleanly under your form cap.',
          'Whenever scaling pushes any page long edge below 900 px, ReadyDoc raises a legibility warning so you know immediately when to crop tighter or split extra sheets.',
        ],
        links: [
          { label: 'Common portal PDF file size caps', href: '/guides/portal-file-caps/' },
          { label: 'Compress PDF under 500 KB or 1 MB', href: '/guides/compress-pdf-portal-limits/' },
          { label: 'Custom PDF size tool', href: '/reduce-pdf-file-size/' },
        ],
      },
      {
        heading: '4. Fast Recovery Steps When a Portal Rejects Your Edited PDF',
        summary:
          'When an edited copy suddenly bounces back as "too large", run through this quick sequence instead of guessing at generic Low/Medium/High sliders.',
        bullets: [
          'Check the real byte size in bytes (1,000,000 B vs 1,048,576 B) rather than rounded desktop MB labels.',
          'Crop blank margins, dark desk surfaces, and phone status bars before lowering quality.',
          'Type a 5%–10% cushion into Custom KB (for example, 920 KB for a 1 MB limit or 460 KB for a 500 KB limit).',
          'If the upload form accepts standalone JPG for a single page, switching Export format to JPG cuts container overhead from 8% down to 2%.',
          'When a multi-page bundle still looks soft under a tight cap, check whether the portal allows two smaller uploads instead of forcing everything into one file.',
        ],
      },
    ],
    faqs: [
      {
        question: 'Why did my 200 KB PDF become 900 KB after adding a watermark?',
        answer:
          'If the original PDF stored crisp vector text, rendering it as a high-resolution image on Original (0.92 JPEG quality) can use more bytes than raw text commands. Enter your exact limit (such as 200 KB or 500 KB) in Custom KB to bring it right back under target.',
      },
      {
        question: 'Does rebuilding a PDF remove old incremental revisions?',
        answer:
          'Yes. ReadyDoc assembles a fresh PDF container from flat canvas pixels with updateMetadata turned off, so earlier edited versions and hidden objects are completely gone.',
      },
      {
        question: 'How low can I set the Custom KB limit in ReadyDoc?',
        answer:
          'You can type any integer target from 10 KB to 50,000 KB inside the Export tab. Watch for the 900 px legibility warning if a long PDF gets compressed tightly.',
      },
    ],
  },
];

export function getGuideBySlug(slug: string): GuideEntry | undefined {
  return GUIDES.find((g) => g.slug === slug);
}
