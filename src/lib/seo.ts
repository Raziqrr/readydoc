/** Canonical domain and entity metadata shared across Schema.org JSON-LD blocks. */

export const READYDOC_ORIGIN = 'https://readydoc.dev';
export const READYDOC_HOME_URL = `${READYDOC_ORIGIN}/`;
export const READYDOC_ORG_ID = `${READYDOC_ORIGIN}/#organization`;
export const READYDOC_GITHUB_URL = 'https://github.com/Raziqrr/readydoc';
export const READYDOC_LOGO_URL = `${READYDOC_ORIGIN}/apple-touch-icon.png`;

export const READYDOC_ALTERNATE_NAMES = [
  'ReadyDoc.dev',
  'Ready Doc',
  'ReadyDoc Browser Document Studio',
  'ReadyDoc PDF Redaction Tool',
];

export const READYDOC_DISAMBIGUATING_DESCRIPTION =
  'ReadyDoc (readydoc.dev) is a free, open-source (MIT) browser-local PDF and ID document watermarking, flattened redaction, EXIF-stripping, and compression web utility with zero server uploads—separate from enterprise cloud DMS products.';

export function buildOrganizationJsonLd(withContext = false): Record<string, unknown> {
  return {
    ...(withContext ? { '@context': 'https://schema.org' } : {}),
    '@type': 'Organization',
    '@id': READYDOC_ORG_ID,
    name: 'ReadyDoc',
    alternateName: READYDOC_ALTERNATE_NAMES,
    url: READYDOC_HOME_URL,
    logo: {
      '@type': 'ImageObject',
      url: READYDOC_LOGO_URL,
    },
    email: 'hello@readydoc.dev',
    description: READYDOC_DISAMBIGUATING_DESCRIPTION,
    sameAs: [READYDOC_GITHUB_URL],
  };
}

interface WebAppSchemaOptions {
  name: string;
  url: string;
  description: string;
  alternateName?: string[];
  featureList?: string[];
  withContext?: boolean;
  includePublisher?: boolean;
}

export function buildWebApplicationJsonLd(opts: WebAppSchemaOptions): Record<string, unknown> {
  return {
    ...(opts.withContext === false ? {} : { '@context': 'https://schema.org' }),
    '@type': 'WebApplication',
    name: opts.name,
    ...(opts.alternateName ? { alternateName: opts.alternateName } : {}),
    url: opts.url,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Requires HTML5 Canvas and JavaScript enabled',
    isAccessibleForFree: true,
    license: 'https://opensource.org/licenses/MIT',
    description: opts.description,
    ...(opts.featureList ? { featureList: opts.featureList } : {}),
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    ...(opts.includePublisher
      ? {
          publisher: {
            '@type': 'Organization',
            '@id': READYDOC_ORG_ID,
            name: 'ReadyDoc',
            url: READYDOC_HOME_URL,
          },
        }
      : {}),
  };
}
