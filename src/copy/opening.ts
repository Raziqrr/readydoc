/** Messages shown while files are opened (ingest). */
export const OPENING_COPY = {
  decodeFailed: 'Unable to decode image in browser memory.',
  unsupported: (name: string) => `"${name}" is not a supported JPG, PNG, WebP, HEIC, or PDF file.`,
  reading: (name: string) => `Reading ${name}…`,
  indexing: (name: string, page: number, total: number) => `Indexing ${name} (page ${page}/${total})…`,
  pdfThumbnailFailed: 'Unable to initialize PDF thumbnail canvas.',
  pageOfFile: (name: string, page: number) => `${name} (p.${page})`,
  unreadableStream: 'unreadable stream',
  skippedPage: (page: number, name: string, reason: string) => `Skipped page ${page} of "${name}": ${reason}`,
  tooLarge: (name: string, width: number, height: number) => `"${name}" is over 100 megapixels (${width}×${height}) and may exceed browser memory. Compress or resize it first with ReadyDoc Compress (/compress-pdf-under-1mb/).`,
  decoding: (name: string) => `Decoding ${name}…`,
  thumbnailFailed: 'Unable to initialize thumbnail canvas.',
  unknownError: 'Unknown decode error',
  failed: (name: string, reason: string) => `Failed to load "${name}": ${reason}`,
  pdfCanvasFailed: 'Unable to initialize PDF canvas.',
  decodeContextFailed: 'Unable to create 2D context for source decode.',
} as const;
