import { describe, expect, it } from 'vitest';
import {
  LEGAL_TITLE_EXEMPT,
  decodeHtmlEntities,
  extractInboundHrefs,
  stripNonContent,
} from '../scripts/audit-seo.mjs';

describe('audit-seo helpers', () => {
  it('decodes named and valid numeric/hex entities while guarding out-of-range and surrogate codes', () => {
    expect(decodeHtmlEntities('A &amp; B &ndash; C &mdash; D &quot;E&quot; &apos;F&apos;')).toBe(
      'A & B – C — D "E" \'F\'',
    );
    expect(decodeHtmlEntities('&#65; &#x42;')).toBe('A B');
    expect(decodeHtmlEntities('&#x110000; &#99999999; &#xD800; &#xDFFF; &unknown;')).toBe(
      '&#x110000; &#99999999; &#xD800; &#xDFFF; &unknown;',
    );
  });

  it('strips comments, scripts, and styles without removing real markup', () => {
    const html =
      '<!-- <a href="/ghost/"> --><div><script>const s="<a href=\\"/js/\\">";</script><style>.x{}</style><a href="/real/">Real</a></div>';
    const cleaned = stripNonContent(html);
    expect(cleaned).not.toContain('/ghost/');
    expect(cleaned).not.toContain('/js/');
    expect(cleaned).toContain('<a href="/real/">Real</a>');
  });

  it('extracts normalized internal hrefs and ignores data-href, xlink:href, and protocol-relative URLs', () => {
    const html =
      '<a href="/about">About</a> <a href="/guides/portal-file-caps#top?ref=1">Caps</a> <div data-href="/fake/"></div> <use xlink:href="/svg-fake/" /> <a href="//evil.example/path/">Ext</a>';
    expect(extractInboundHrefs(html)).toEqual(['/about/', '/guides/portal-file-caps/']);
  });

  it('exempts legal page titles only', () => {
    expect(LEGAL_TITLE_EXEMPT.has('/privacy/')).toBe(true);
    expect(LEGAL_TITLE_EXEMPT.has('/terms/')).toBe(true);
    expect(LEGAL_TITLE_EXEMPT.has('/about/')).toBe(false);
  });
});
