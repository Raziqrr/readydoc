import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  GROWTH_KIT_FILENAME,
  INVENTORY_END,
  INVENTORY_START,
  checkLlmsParity,
  findExternalMediaHosts,
  formatInventoryBlock,
  parseCliArgs,
  parseSitemapInventory,
  syncOrCheckGrowthKit,
} from '../scripts/lib/distInventory.mjs';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'readydoc-dist-inv-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('parseCliArgs', () => {
  it('parses valid flags and preserves "=" inside values', () => {
    const parsed = parseCliArgs(
      ['--json=artifacts/out=1.json', '--sync-docs', '--docs-dir', 'my=docs'],
      '/repo',
    );
    expect(parsed.jsonOutPath).toBe('artifacts/out=1.json');
    expect(parsed.syncDocs).toBe(true);
    expect(parsed.docsDir).toBe(resolve('/repo', 'my=docs'));
  });

  it('rejects missing, flag-prefixed, duplicate, and unknown flags', () => {
    expect(() => parseCliArgs(['--docs-dir'], '/repo')).toThrow(/--docs-dir/);
    expect(() => parseCliArgs(['--docs-dir', '--sync-docs'], '/repo')).toThrow(/--docs-dir/);
    expect(() => parseCliArgs(['--json='], '/repo')).toThrow(/--json/);
    expect(() => parseCliArgs(['--json', 'a.json', '--json', 'b.json'], '/repo')).toThrow(/once/);
    expect(() => parseCliArgs(['--sync-doc'], '/repo')).toThrow(/Unknown argument/);
  });
});

describe('parseSitemapInventory', () => {
  it('classifies routes accurately and detects duplicates and invalid URLs', () => {
    const xml = `
      <urlset>
        <url><loc>https://readydoc.dev/</loc></url>
        <url><loc>https://readydoc.dev/watermark-id-online/</loc></url>
        <url><loc>https://readydoc.dev/watermark-id-online/</loc></url>
        <url><loc>https://readydoc.dev/check-pdf-redaction/</loc></url>
        <url><loc>https://readydoc.dev/guides/</loc></url>
        <url><loc>https://readydoc.dev/guides/watermark-id-safely/</loc></url>
        <url><loc>https://readydoc.dev/about/</loc></url>
        <url><loc>https://readydoc.dev/privacy/</loc></url>
        <url><loc>https://readydoc.dev/terms/</loc></url>
        <url><loc>http://localhost:4321/dev-only/</loc></url>
        <url><loc>not-a-url</loc></url>
      </urlset>
    `;
    const inv = parseSitemapInventory(xml);
    expect(inv.tools).toEqual(['/watermark-id-online/']);
    expect(inv.standalone).toEqual(['/check-pdf-redaction/']);
    expect(inv.guides).toEqual(['/guides/watermark-id-safely/']);
    expect(inv.hubs).toEqual(['/', '/guides/']);
    expect(inv.legal).toEqual(['/about/', '/privacy/', '/terms/']);
    expect(inv.duplicates).toEqual(['https://readydoc.dev/watermark-id-online/']);
    expect(inv.invalidUrls).toEqual(['http://localhost:4321/dev-only/', 'not-a-url']);
    expect(
      inv.tools.length + inv.standalone.length + inv.guides.length + inv.hubs.length + inv.legal.length,
    ).toBe(inv.urls.length);
  });
});

describe('checkLlmsParity', () => {
  it('enforces exact two-way matching without prefix collisions', () => {
    const sitemap = [
      'https://readydoc.dev/',
      'https://readydoc.dev/guides/',
      'https://readydoc.dev/guides/watermark-id-safely/',
      'https://readydoc.dev/about/',
    ];
    const llms = `
      - [Guide](https://readydoc.dev/guides/watermark-id-safely/).
      - [About](https://readydoc.dev/about/?ref=1)
      - [Insecure](http://readydoc.dev/privacy/)
      - [WrongSubdomain](https://www.readydoc.dev/)
    `;
    const res = checkLlmsParity(sitemap, llms);
    expect(res.missingInLlms).toEqual([
      'https://readydoc.dev/',
      'https://readydoc.dev/guides/',
      'https://readydoc.dev/about/',
    ]);
    expect(res.extraInLlms).toEqual([
      'https://readydoc.dev/about/?ref=1',
      'http://readydoc.dev/privacy/',
      'https://www.readydoc.dev/',
    ]);
  });
});

describe('findExternalMediaHosts', () => {
  it('detects external media bypasses while ignoring self-origin, data-*, comments, and scripts', () => {
    const html = `
      <!-- <img src="https://ignored-comment.example/x.png"> -->
      <script>const s = "<!--"; const u = "https://ignored-script.example/a.png";</script >
      <style>.x { background: url(https://ignored-style.example/a.png); }</style>
      <img src="https://readydoc.dev/specimen-portrait.jpg" data-src="https://ignored-data.example/d.png" />
      <img title="1 > 2" src="https://alpha.example/a.png" />
      <img src="//proto-rel.example/b.png" />
      <img src=https://unquoted.example/c.png />
      <img src="http://readydoc.dev/mixed.png" />
      <img src="https://readydoc.dev@userinfo.example/e.png" />
      <img srcset="https://cdn-comma.example/w_200,h_200/a.png 1x,https://nospace.example/b.png 2x" />
      <img srcset="http://[bad 2x" />
      <picture><source srcset="https://source.example/pic.avif 1x" /></picture>
      <svg><image href="https://svg.example/icon.svg" /></svg>
      <link rel="icon" href="https://icon.example/fav.png" />
      <link rel="preload" as="image" imagesrcset="https://preload.example/hero.webp 1x" />
      <link rel="canonical" href="https://readydoc.dev/" data-href="https://ignored-link-data.example/x" />
    `;
    const res = findExternalMediaHosts(html);
    expect(res.hosts).toEqual([
      'alpha.example',
      'cdn-comma.example',
      'http://[bad',
      'icon.example',
      'nospace.example',
      'preload.example',
      'proto-rel.example',
      'readydoc.dev',
      'source.example',
      'svg.example',
      'unquoted.example',
      'userinfo.example',
    ]);
    expect(res.count).toBe(12);
  });
});

describe('formatInventoryBlock', () => {
  it('keeps hubs out of Trust & Legal and hides /guides/ hub when absent', () => {
    const inv = parseSitemapInventory(`
      <urlset>
        <url><loc>https://readydoc.dev/</loc></url>
        <url><loc>https://readydoc.dev/crop-pdf/</loc></url>
        <url><loc>https://readydoc.dev/privacy/</loc></url>
      </urlset>
    `);
    const block = formatInventoryBlock(inv);
    expect(block).toContain('Home / Full Studio (/)');
    expect(block).toContain('1 Landing / Tool Routes');
    expect(block).not.toContain('Visual Guides Hub (/guides/)');
    const legalSection = block.slice(block.indexOf('Trust & Legal'));
    expect(legalSection).toContain('/privacy/');
    expect(legalSection).not.toContain('(/)\n');
    expect(legalSection).not.toContain('/guides/');
  });
});

describe('syncOrCheckGrowthKit', () => {
  it('handles missing file, symlinks, malformed markers, stale checks, and idempotent CRLF sync', () => {
    const missingDir = makeTempDir();
    expect(syncOrCheckGrowthKit(missingDir, true, 'x').status).toBe('skipped-missing');

    const dir = makeTempDir();
    const kitPath = join(dir, GROWTH_KIT_FILENAME);
    const expected = `${INVENTORY_START}\nline1\nline2\n${INVENTORY_END}`;

    writeFileSync(kitPath, `${INVENTORY_START}\n${INVENTORY_START}\n${INVENTORY_END}`, 'utf8');
    expect(syncOrCheckGrowthKit(dir, true, expected).status).toBe('malformed-markers');
    expect(readFileSync(kitPath, 'utf8')).toContain(`${INVENTORY_START}\n${INVENTORY_START}`);

    writeFileSync(kitPath, `# Header\r\n${INVENTORY_START}\r\nold\r\n${INVENTORY_END}\r\n`, 'utf8');
    const stale = syncOrCheckGrowthKit(dir, false, expected);
    expect(stale.status).toBe('stale');
    expect(stale.warning).toContain(kitPath);

    expect(syncOrCheckGrowthKit(dir, true, expected).status).toBe('updated');
    const updated = readFileSync(kitPath, 'utf8');
    expect(updated).toContain('line1\r\nline2\r\n');
    expect(syncOrCheckGrowthKit(dir, true, expected).status).toBe('synced');

    // Broken symlink guard (keep assertion outside try/catch so regressions always fail).
    const symDir = makeTempDir();
    const symPath = join(symDir, GROWTH_KIT_FILENAME);
    let symlinkCreated = false;
    try {
      symlinkSync(join(symDir, 'does-not-exist.md'), symPath);
      symlinkCreated = true;
    } catch (err) {
      const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
      if (process.platform !== 'win32' || (code !== 'EPERM' && code !== 'EACCES')) {
        throw err;
      }
    }
    if (symlinkCreated) {
      expect(syncOrCheckGrowthKit(symDir, true, expected).status).toBe('skipped-symlink');
    }
  });
});
