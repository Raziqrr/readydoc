import { defineConfig } from 'vitest/config';

/**
 * Red-team suite: attacks the app's real redaction + export pipeline the way an adversary would.
 * Slower than unit tests (OCR, external tools), so it runs on its own: `npm run test:redteam`.
 */
export default defineConfig({
  test: {
    include: ['tests/redteam/**/*.redteam.ts'],
    testTimeout: 240_000,
    hookTimeout: 120_000,
    fileParallelism: false,
    setupFiles: ['tests/redteam/support/polyfills.ts'],
  },
});
