import { describe, expect, it } from 'vitest';
import { GUIDES, getGuideBySlug } from '../src/lib/guides';
import {
  assertIsoDate,
  buildSitemapEntries,
  escapeXml,
  READYDOC_ORIGIN,
  renderSitemapXml,
} from '../src/lib/seo';
import { TOOL_LANDINGS } from '../src/lib/toolPages';

describe('SEO metadata, guide links, and sitemap contracts', () => {
  it('resolves every tool page relatedGuideSlug in GUIDES and keeps titles/descriptions within limits', () => {
    const validCtaHrefs = new Set([
      '/',
      '/check-pdf-redaction/',
      ...TOOL_LANDINGS.map((t) => `/${t.slug}/`),
    ]);

    for (const tool of TOOL_LANDINGS) {
      expect(tool.title.length, `${tool.slug} title`).toBeLessThanOrEqual(60);
      expect(tool.description.length, `${tool.slug} description`).toBeLessThanOrEqual(160);
      const guide = getGuideBySlug(tool.relatedGuideSlug);
      expect(guide, `${tool.slug} -> ${tool.relatedGuideSlug}`).toBeDefined();
    }

    for (const guide of GUIDES) {
      expect(guide.seoTitle.length, `${guide.slug} seoTitle`).toBeLessThanOrEqual(60);
      expect(guide.description.length, `${guide.slug} description`).toBeLessThanOrEqual(160);
      expect(validCtaHrefs.has(guide.ctaHref), `${guide.slug} ctaHref`).toBe(true);
    }
  });

  it('derives homepage and /guides/ lastmod dynamically and validates YYYY-MM-DD dates', () => {
    const entries = buildSitemapEntries(GUIDES, TOOL_LANDINGS);
    const maxGuideDate = GUIDES.reduce(
      (max, g) => (g.updatedAt > max ? g.updatedAt : max),
      '0000-00-00'
    );
    const maxToolDate = TOOL_LANDINGS.reduce(
      (max, t) => ((t.updatedAt ?? '2026-12-16') > max ? (t.updatedAt ?? '2026-12-16') : max),
      '0000-00-00'
    );
    const expectedHomeDate = maxToolDate > maxGuideDate ? maxToolDate : maxGuideDate;

    const home = entries.find((e) => e.loc === `${READYDOC_ORIGIN}/`);
    const guidesIndex = entries.find((e) => e.loc === `${READYDOC_ORIGIN}/guides/`);

    expect(home?.lastmod).toBe(expectedHomeDate);
    expect(guidesIndex?.lastmod).toBe(maxGuideDate);
    for (const entry of entries) {
      expect(entry.lastmod).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }

    const xml = renderSitemapXml(entries);
    expect(xml).toContain(`<loc>${READYDOC_ORIGIN}/</loc>`);
    expect(xml).toContain(`<lastmod>${expectedHomeDate}</lastmod>`);
  });

  it('escapes XML special characters and rejects invalid calendar dates', () => {
    expect(escapeXml(`https://example.com/?a=1&b="x"<y>'z'`)).toBe(
      'https://example.com/?a=1&amp;b=&quot;x&quot;&lt;y&gt;&apos;z&apos;'
    );
    expect(assertIsoDate('2026-12-18', 'valid')).toBe('2026-12-18');
    expect(() => assertIsoDate('2026-02-30', 'bad-day')).toThrow(/Non-existent calendar date/);
    expect(() => assertIsoDate('18-12-2026', 'bad-fmt')).toThrow(/Invalid sitemap date/);
  });
});
