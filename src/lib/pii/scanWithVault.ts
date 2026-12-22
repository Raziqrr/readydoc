import type { DocumentPage } from '../types';
import { scanDocumentPagesForPii, type DocumentScanOptions } from './pdfTextScanner';
import type { PiiPageScanResult } from './types';

/** The slice of the RAM vault the scanner needs: unlocked PDF passwords for given files. */
export interface PdfPasswordVault {
  exportPasswordSnapshot(files: readonly Blob[]): Promise<Map<Blob, string>>;
}

/**
 * Scans pages for secrets using the passwords the user already unlocked, then wipes the
 * temporary snapshot. Every scan entry point goes through here so none can forget the password.
 */
export async function scanPagesWithVault(
  pages: DocumentPage[],
  vault: PdfPasswordVault,
  options: DocumentScanOptions = {}
): Promise<Record<string, PiiPageScanResult>> {
  const pdfBlobs = [...new Set(pages.filter((page) => page.sourceType === 'pdf').map((page) => page.sourceBlob))];
  const snapshot = await vault.exportPasswordSnapshot(pdfBlobs);
  try {
    return await scanDocumentPagesForPii(pages, undefined, snapshot, options);
  } finally {
    snapshot.clear();
  }
}
