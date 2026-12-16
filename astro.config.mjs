import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { AstroPWAIntegration as AstroPWA } from '@vite-pwa/astro';

export default defineConfig({
  output: 'static',
  site: 'https://readydoc.dev',
  trailingSlash: 'always',
  integrations: [
    react(),
    AstroPWA({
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
        globPatterns: ['**/*.{html,js,css,svg,mjs,webmanifest}'],
        globIgnores: ['**/heic-to*'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
