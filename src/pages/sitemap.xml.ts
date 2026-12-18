import type { APIRoute } from 'astro';
import { GUIDES } from '../lib/guides';
import { TOOL_LANDINGS } from '../lib/toolPages';

export const prerender = true;

export const GET: APIRoute = () => {
  const origin = 'https://readydoc.dev';
  const latestGuideDate = GUIDES.reduce(
    (latest, guide) => (guide.updatedAt > latest ? guide.updatedAt : latest),
    '2026-12-16'
  );
  const staticUrls: Array<{ loc: string; priority: string; lastmod: string }> = [
    { loc: `${origin}/`, priority: '1.0', lastmod: '2026-12-18' },
    ...TOOL_LANDINGS.map((t) => ({
      loc: `${origin}/${t.slug}/`,
      priority: '0.95',
      lastmod: t.updatedAt ?? '2026-12-16',
    })),
    { loc: `${origin}/check-pdf-redaction/`, priority: '0.9', lastmod: '2026-12-16' },
    { loc: `${origin}/guides/`, priority: '0.9', lastmod: latestGuideDate },
    ...GUIDES.map((g) => ({
      loc: `${origin}/guides/${g.slug}/`,
      priority: '0.8',
      lastmod: g.updatedAt,
    })),
    { loc: `${origin}/about/`, priority: '0.5', lastmod: '2026-12-16' },
    { loc: `${origin}/privacy/`, priority: '0.4', lastmod: '2026-12-16' },
    { loc: `${origin}/terms/`, priority: '0.4', lastmod: '2026-12-16' },
  ];

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${staticUrls
  .map(
    (entry) => `  <url>
    <loc>${entry.loc}</loc>
    <lastmod>${entry.lastmod}</lastmod>
    <priority>${entry.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;

  return new Response(body, {
    status: 200,
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
