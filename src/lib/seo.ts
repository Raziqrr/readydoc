import type { GuideEntry } from './guides';
import type { ToolLandingConfig } from './toolPages';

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

export interface SitemapEntry {
  loc: string;
  priority: string;
  lastmod: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function assertIsoDate(value: string, label: string): string {
  if (!ISO_DATE_RE.test(value)) {
    throw new Error(`Invalid sitemap date for ${label}: "${value}"`);
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error(`Non-existent calendar date for ${label}: "${value}"`);
  }
  return value;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildSitemapEntries(
  guides: readonly GuideEntry[],
  toolLandings: readonly ToolLandingConfig[],
  origin: string = READYDOC_ORIGIN
): SitemapEntry[] {
  const baseline = '2026-12-16';
  const latestGuideDate = guides.reduce(
    (latest, g) => (g.updatedAt > latest ? g.updatedAt : latest),
    baseline
  );
  const latestToolDate = toolLandings.reduce(
    (latest, t) => ((t.updatedAt ?? baseline) > latest ? (t.updatedAt ?? baseline) : latest),
    baseline
  );
  const latestSiteDate = latestToolDate > latestGuideDate ? latestToolDate : latestGuideDate;

  const entries: SitemapEntry[] = [
    { loc: `${origin}/`, priority: '1.0', lastmod: latestSiteDate },
    ...toolLandings.map((t) => ({
      loc: `${origin}/${t.slug}/`,
      priority: '0.95',
      lastmod: t.updatedAt ?? baseline,
    })),
    { loc: `${origin}/check-pdf-redaction/`, priority: '0.9', lastmod: baseline },
    { loc: `${origin}/guides/`, priority: '0.9', lastmod: latestGuideDate },
    ...guides.map((g) => ({
      loc: `${origin}/guides/${g.slug}/`,
      priority: '0.8',
      lastmod: g.updatedAt,
    })),
    { loc: `${origin}/about/`, priority: '0.5', lastmod: baseline },
    { loc: `${origin}/privacy/`, priority: '0.4', lastmod: baseline },
    { loc: `${origin}/terms/`, priority: '0.4', lastmod: baseline },
  ];

  return entries.map((entry) => ({
    ...entry,
    lastmod: assertIsoDate(entry.lastmod, entry.loc),
  }));
}

export function renderSitemapXml(entries: readonly SitemapEntry[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries
  .map(
    (entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${escapeXml(assertIsoDate(entry.lastmod, entry.loc))}</lastmod>
    <priority>${escapeXml(entry.priority)}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;
}
