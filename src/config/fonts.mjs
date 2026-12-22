// @ts-check
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/**
 * Serves fonts from an installed Fontsource package, so builds never download font files.
 * Astro's own local provider does not report subsets, which are needed to preload Latin only.
 *
 * @param {string} packageName
 * @param {{ weight: string, file: string }[]} faces `file` is the weight part of the file name.
 * @returns {import('astro').FontProvider}
 */
function installedFontsource(packageName, faces) {
  return {
    name: `installed-fontsource:${packageName}`,
    config: { packageName, faces },
    resolveFont({ subsets }) {
      /** @type {Record<string, string>} */
      const unicodeRanges = JSON.parse(readFileSync(require.resolve(`${packageName}/unicode.json`), 'utf8'));
      const prefix = packageName.split('/')[1];

      return {
        // A subset the package lacks fails the build here, instead of quietly shipping without it.
        fonts: subsets.flatMap((subset) =>
          faces.map(({ weight, file }) => ({
            src: [
              {
                url: require.resolve(`${packageName}/files/${prefix}-${subset}-${file}-normal.woff2`),
                format: 'woff2',
              },
            ],
            weight,
            style: 'normal',
            unicodeRange: unicodeRanges[subset].split(','),
            meta: { subset },
          }))
        ),
      };
    },
  };
}

/**
 * The only place site fonts are defined. Use the CSS variables elsewhere, never the family names:
 * Astro renames the families and generates size-matched fallbacks for them.
 * The Android fallbacks are defined in `src/styles/global.css`.
 *
 * @type {NonNullable<import('astro').AstroUserConfig['fonts']>}
 */
export const SITE_FONTS = [
  {
    name: 'Sora',
    cssVariable: '--font-display',
    provider: installedFontsource('@fontsource/sora', [
      { weight: '600', file: '600' },
      { weight: '700', file: '700' },
    ]),
    weights: [600, 700],
    styles: ['normal'],
    subsets: ['latin', 'latin-ext'],
    fallbacks: ['Sora Android Fallback', 'sans-serif'],
  },
  {
    name: 'Work Sans',
    cssVariable: '--font-body',
    // One variable file, declared per weight: Astro gives a single range only a regular-weight
    // fallback, so bold text would change width when the font arrives.
    provider: installedFontsource('@fontsource-variable/work-sans', [
      { weight: '400 500', file: 'wght' },
      { weight: '600', file: 'wght' },
      { weight: '700', file: 'wght' },
    ]),
    weights: ['400 500', 600, 700],
    styles: ['normal'],
    subsets: ['latin', 'latin-ext', 'vietnamese'],
    fallbacks: ['Work Sans Android Fallback', 'sans-serif'],
  },
];
