export type OfflineProofVariant = 'about' | 'redact' | 'leak-check';

export interface OfflineProofStep {
  number: string;
  title: string;
  detail: string;
}

export interface OfflineProofActionLink {
  label: string;
  href: string;
}

export interface OfflineProofContent {
  heading: string;
  subtitle: string;
  steps: [OfflineProofStep, OfflineProofStep, OfflineProofStep];
  actions: OfflineProofActionLink[];
}

export const OFFLINE_TEST_SLUGS = new Set([
  'black-out-pdf-permanently',
  'flatten-pdf',
  'strip-exif-gps-photos',
  'heic-to-pdf-offline',
]);

export function shouldShowOfflineProofForSlug(slug: string): boolean {
  return OFFLINE_TEST_SLUGS.has(slug);
}

export function getOfflineProofContent(variant: OfflineProofVariant): OfflineProofContent {
  const stepOne: OfflineProofStep = {
    number: '1',
    title: 'Go offline',
    detail:
      'Open DevTools (F12), go to Network, and choose Offline — or turn on Airplane Mode after loading this page.',
  };

  if (variant === 'redact') {
    return {
      heading: 'Run the 10-Second Offline & Network Tab Test',
      subtitle:
        'Verify in 2026 that your files are never uploaded before trusting any ID or bank statement to the page.',
      steps: [
        stepOne,
        {
          number: '2',
          title: 'Edit and export locally',
          detail:
            'Drop any sample PDF, draw cover boxes or crop margins, and click Download. ReadyDoc finishes with 0 bytes uploaded.',
        },
        {
          number: '3',
          title: 'Confirm zero leaks',
          detail:
            'Watch DevTools stay at 0 network requests, check the "No hidden text or metadata" line on the receipt, or re-test the exported file in the Leak Checker.',
        },
      ],
      actions: [
        { label: 'Test in Leak Checker', href: '/check-pdf-redaction/' },
        { label: 'How ReadyDoc stays local', href: '/about/' },
      ],
    };
  }

  if (variant === 'leak-check') {
    return {
      heading: 'Run the 10-Second Offline & Network Tab Test',
      subtitle:
        'Prove in 2026 that files are never uploaded while checking PDF text layers or JPEG location tags.',
      steps: [
        stepOne,
        {
          number: '2',
          title: 'Scan a file offline',
          detail:
            'Drop any redacted PDF or smartphone photo above. PDF text extraction and EXIF checks finish with Wi-Fi off.',
        },
        {
          number: '3',
          title: 'Verify 0 bytes sent',
          detail:
            'Confirm 0 requests leave your browser in the Network tab, then jump straight into Permanent Redact to flatten any flagged leaks.',
        },
      ],
      actions: [
        { label: 'Open Permanent Redact', href: '/black-out-pdf-permanently/' },
        { label: 'How ReadyDoc stays local', href: '/about/' },
      ],
    };
  }

  return {
    heading: 'Run the 10-Second Offline & Network Tab Test',
    subtitle:
      'Verify in 2026 that your files are never uploaded — run this 10-second offline test inside your browser.',
    steps: [
      stepOne,
      {
        number: '2',
        title: 'Run any tool locally',
        detail:
          'Open Permanent Redact or Leak Checker, drop a sample document, add cover boxes, and export while still disconnected.',
      },
      {
        number: '3',
        title: 'Confirm 0 bytes, 0 leaks',
        detail:
          'Confirm DevTools Network stays at 0 bytes uploaded and drop the saved PDF into Leak Checker to verify 0 surviving text or GPS tags.',
      },
    ],
    actions: [
      { label: 'Try Permanent Redact', href: '/black-out-pdf-permanently/' },
      { label: 'Open Leak Checker', href: '/check-pdf-redaction/' },
    ],
  };
}
