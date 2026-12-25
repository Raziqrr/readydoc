/** Errors of the drawing, compression and encryption code that can reach the user. */
export const ENGINE_COPY = {
  canvasUnavailable: 'Unable to create a drawing canvas in this browser. Try a current version of Chrome, Edge, Firefox, or Safari.',
  emptyBlob: 'Unable to finish building the image in your browser. Try a smaller file or close other tabs.',
  cannotEncode: 'Your browser could not encode this image format. Try exporting as JPG or PDF instead.',
  outOfMemory: 'Unable to render this document within browser memory limits. Split the file into fewer pages or crop margins first.',
  noCompressedOutput: 'Compression produced no output. Try a slightly larger target size.',
  compositorFailed: 'Unable to draw this page in your browser. Reload the page and try again.',
  cryptoUnavailable: 'Password encryption is unavailable in this browser.',
  encryptionNeedsHttps: 'PDF password encryption requires a secure connection (HTTPS or localhost).',
} as const;
