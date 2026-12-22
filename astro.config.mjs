import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { AstroPWAIntegration as AstroPWA } from '@vite-pwa/astro';
import { SITE_FONTS } from './src/config/fonts.mjs';

export default defineConfig({
  output: 'static',
  site: 'https://readydoc.dev',
  trailingSlash: 'always',
  build: {
    // Keep styles in the document head. As a separate file, a third-party script can force layout
    // before the CSS arrives, and the whole page then jumps once it does.
    inlineStylesheets: 'always',
  },
  fonts: SITE_FONTS,
  integrations: [
    react(),
    AstroPWA({
      injectRegister: false,
      registerType: 'autoUpdate',
      manifest: {
        name: 'ReadyDoc — Private Local Document Prep',
        short_name: 'ReadyDoc',
        description:
          'Watermark, redact, crop, and shrink IDs and PDFs in your browser. Zero uploads.',
        theme_color: '#55abff',
        background_color: '#eef5ff',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      generateSW: {
        navigateFallback: undefined,
        globPatterns: ['offline/index.html', '**/*.{js,css,svg,mjs}'],
        globIgnores: ['**/heic-to*'],
        maximumFileSizeToCacheInBytes: 2 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
        runtimeCaching: [
          {
            urlPattern: ({ request, sameOrigin }) => sameOrigin && request.mode === 'navigate',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'readydoc-pages',
              networkTimeoutSeconds: 4,
              expiration: { maxEntries: 50, maxAgeSeconds: 604800 },
            },
          },
        ],
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
