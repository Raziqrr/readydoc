/** Errors of the drawing, compression and encryption code that can reach the user. */
export const ENGINE_COPY = {
  canvasUnavailable: 'Canvas creation requires a browser DOM or working OffscreenCanvas.',
  emptyBlob: 'Canvas encoding returned null blob.',
  cannotEncode: 'Canvas implementation cannot encode blobs.',
  outOfMemory: 'Unable to render document within browser memory limits.',
  noCompressedOutput: 'Compression produced no output.',
  compositorFailed: 'Failed to create compositor 2D context.',
  cryptoUnavailable: 'WebCrypto subtle API unavailable.',
  encryptionNeedsHttps: 'WebCrypto AES encryption requires a secure browser context (HTTPS or localhost).',
} as const;
