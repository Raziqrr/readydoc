import { describe, expect, it } from 'vitest';
import {
  LEGAL_TITLE_EXEMPT,
  auditCopyModuleSource,
  auditProseCopy,
  decodeHtmlEntities,
  extractInboundHrefs,
  stripForProseAudit,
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

  it('catches US-only spellings, (s) pseudo-plurals, and ASCII arrows while allowing Oxford -ize and MIT-licensed', () => {
    const bad = auditProseCopy('Pick a color, center the gray box toward your license file(s) -> done.', '/x/');
    expect(bad.failures.join(' ')).toContain('color');
    expect(bad.failures.join(' ')).toContain('center');
    expect(bad.failures.join(' ')).toContain('gray');
    expect(bad.failures.join(' ')).toContain('toward');
    expect(bad.failures.join(' ')).toContain('license');
    expect(bad.failures.join(' ')).toContain('file(s)');
    expect(bad.failures.join(' ')).toContain('ASCII arrow');

    const ok = auditProseCopy(
      'MIT-licensed software lets you optimize colour, centre greyscale scans towards a licence, and keep zero file uploads.',
      '/ok/',
    );
    expect(ok.failures).toEqual([]);
    expect(ok.warnings).toEqual([]);
  });

  it('ignores Tailwind classes, JS keys, code spans, and islands in prose audits', () => {
    const html =
      '<main><div class="text-center bg-gray-100"><code>color: gray;</code><astro-island>center</astro-island><p>Zero file uploads — ready → go.</p></div></main>';
    const prose = stripForProseAudit(html);
    expect(prose).toBe('Zero file uploads — ready → go.');
    expect(auditProseCopy(prose, '/clean/').failures).toEqual([]);
  });

  it('warns on unspaced em-dashes and unscoped zero uploads, and catches raw routes in src/copy', () => {
    const proseWarn = auditProseCopy('Fast—and zero uploads.', '/w/');
    expect(proseWarn.warnings).toHaveLength(2);

    const copyBad = auditCopyModuleSource(
      `export const C = { err: 'See (/compress-pdf-under-1mb/) for 2 file(s).' };`,
      'src/copy/test.ts',
    );
    expect(copyBad.failures).toHaveLength(2);
    expect(copyBad.failures.join(' ')).toContain('(/compress-pdf-under-1mb/)');
    expect(copyBad.failures.join(' ')).toContain('file(s)');
  });
});
