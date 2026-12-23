// @ts-check
import { randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const INVENTORY_START = '<!-- AUTO-INVENTORY:START -->';
export const INVENTORY_END = '<!-- AUTO-INVENTORY:END -->';
export const GROWTH_KIT_FILENAME = 'GROWTH_DISTRIBUTION_KIT.md';

const HOME_PATH = '/';
const GUIDES_HUB_PATH = '/guides/';
const STANDALONE_UTILITY_PATHS = new Set(['/check-pdf-redaction/']);
const LEGAL_PATHS = new Set(['/about/', '/privacy/', '/terms/']);
const DEFAULT_ORIGIN = 'https://readydoc.dev';
const DEFAULT_SELF_HOSTS = new Set(['readydoc.dev']);

/**
 * @typedef {{
 *   jsonOutPath: string | null;
 *   syncDocs: boolean;
 *   docsDir: string;
 * }} ParsedCliArgs
 */

/**
 * @typedef {{
 *   urls: string[];
 *   duplicates: string[];
 *   invalidUrls: string[];
 *   tools: string[];
 *   standalone: string[];
 *   guides: string[];
 *   hubs: string[];
 *   legal: string[];
 * }} SitemapInventory
 */

/**
 * @typedef {{
 *   status: 'skipped-missing' | 'skipped-symlink' | 'skipped-error' | 'malformed-markers' | 'synced' | 'updated' | 'stale';
 *   warning: string | null;
 *   path: string;
 * }} DocSyncResult
 */

/**
 * Parse and validate verify-dist CLI arguments strictly.
 * Rejects missing values, `--`-prefixed values, duplicate value flags, and unknown flags.
 * @param {string[]} argv
 * @param {string} root
 * @returns {ParsedCliArgs}
 */
export function parseCliArgs(argv, root) {
  /** @type {string | null} */
  let jsonOutPath = null;
  let syncDocs = false;
  /** @type {string | null} */
  let docsDirOverride = null;

  /**
   * @param {string} flag
   * @param {number} idx
   * @returns {{ value: string, nextIdx: number }}
   */
  const takeValue = (flag, idx) => {
    const arg = argv[idx];
    const prefix = `${flag}=`;
    if (arg.startsWith(prefix)) {
      const value = arg.slice(prefix.length);
      if (!value || value.startsWith('--')) {
        throw new Error(`Flag ${flag} requires a non-empty path value.`);
      }
      return { value, nextIdx: idx };
    }
    const next = argv[idx + 1];
    if (!next || next.startsWith('--')) {
      throw new Error(`Flag ${flag} requires a non-empty path value.`);
    }
    return { value: next, nextIdx: idx + 1 };
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--sync-docs') {
      syncDocs = true;
    } else if (arg === '--json' || arg.startsWith('--json=')) {
      if (jsonOutPath !== null) {
        throw new Error('Flag --json may only be provided once.');
      }
      const res = takeValue('--json', i);
      jsonOutPath = res.value;
      i = res.nextIdx;
    } else if (arg === '--docs-dir' || arg.startsWith('--docs-dir=')) {
      if (docsDirOverride !== null) {
        throw new Error('Flag --docs-dir may only be provided once.');
      }
      const res = takeValue('--docs-dir', i);
      docsDirOverride = resolve(root, res.value);
      i = res.nextIdx;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return {
    jsonOutPath,
    syncDocs,
    docsDir: docsDirOverride ?? join(root, 'docs'),
  };
}

/**
 * Parse and validate canonical URLs from dist/sitemap.xml.
 * @param {string} sitemapXml
 * @param {string} [expectedOrigin]
 * @returns {SitemapInventory}
 */
export function parseSitemapInventory(sitemapXml, expectedOrigin = DEFAULT_ORIGIN) {
  const rawUrls = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/gi)].map((m) => m[1].trim());
  const seen = new Set();
  /** @type {string[]} */
  const urls = [];
  /** @type {string[]} */
  const duplicates = [];
  /** @type {string[]} */
  const invalidUrls = [];
  /** @type {string[]} */
  const tools = [];
  /** @type {string[]} */
  const standalone = [];
  /** @type {string[]} */
  const guides = [];
  /** @type {string[]} */
  const hubs = [];
  /** @type {string[]} */
  const legal = [];

  for (const url of rawUrls) {
    /** @type {URL} */
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      invalidUrls.push(url);
      continue;
    }
    if (parsed.origin !== expectedOrigin) {
      invalidUrls.push(url);
      continue;
    }
    if (seen.has(url)) {
      duplicates.push(url);
      continue;
    }
    seen.add(url);
    urls.push(url);

    const pathname = parsed.pathname;
    if (pathname === HOME_PATH || pathname === GUIDES_HUB_PATH) {
      hubs.push(pathname);
    } else if (pathname.startsWith('/guides/')) {
      guides.push(pathname);
    } else if (STANDALONE_UTILITY_PATHS.has(pathname)) {
      standalone.push(pathname);
    } else if (LEGAL_PATHS.has(pathname)) {
      legal.push(pathname);
    } else {
      tools.push(pathname);
    }
  }

  return { urls, duplicates, invalidUrls, tools, standalone, guides, hubs, legal };
}

/**
 * Two-way exact URL parity check between canonical sitemap URLs and llms.txt.
 * Uses exact Set lookup to prevent prefix collisions (e.g., `/` matching `/about/`).
 * Also catches accidental `http://readydoc.dev/...` references in `extraInLlms`.
 * @param {string[]} sitemapUrls
 * @param {string} llmsText
 * @returns {{ missingInLlms: string[], extraInLlms: string[] }}
 */
export function checkLlmsParity(sitemapUrls, llmsText) {
  const sitemapSet = new Set(sitemapUrls);
  const llmsUrls = new Set(
    [...llmsText.matchAll(/https?:\/\/(?:[a-z0-9-]+\.)*readydoc\.dev(?:\/[^\s)\]"'<>`]*)?/gi)].map((m) =>
      m[0].replace(/[.,;:!?*]+$/, ''),
    ),
  );
  const missingInLlms = [...sitemapSet].filter((url) => !llmsUrls.has(url));
  const extraInLlms = [...llmsUrls].filter((url) => !sitemapSet.has(url));
  return { missingInLlms, extraInLlms };
}

/**
 * Read an HTML attribute value with a leading whitespace boundary so `data-src`
 * does not falsely match `src`.
 * @param {string} attrs
 * @param {string} name
 * @returns {string | null}
 */
function getHtmlAttr(attrs, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(?:^|\\s)${escaped}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>\`]+))`, 'i').exec(attrs);
  if (!match) return null;
  return (match[1] ?? match[2] ?? match[3] ?? '').trim();
}

/**
 * Extract candidate URLs from a `srcset` / `imagesrcset` value without splitting
 * CDN transform URLs containing commas (e.g., `w_200,h_200/a.png`), while still
 * separating comma-delimited URLs even without spaces (`a.png,https://evil.com/b.png`).
 * @param {string} srcset
 * @returns {string[]}
 */
function extractSrcsetUrls(srcset) {
  const out = [];
  for (const part of srcset.split(/,\s*(?=(?:https?:)?\/\/)/i)) {
    const matches = part.match(/(?:https?:)?\/\/\S+/gi);
    if (!matches) continue;
    for (const raw of matches) {
      out.push(raw.replace(/[,;]+$/, ''));
    }
  }
  return out;
}

/**
 * Scan static HTML for unexpected external media URLs (`img`, `source`, SVG `image`,
 * `<link rel="icon|apple-touch-icon">`, and `<link rel="preload" as="image">`).
 *
 * Trust boundary: `public/_headers` CSP owns `script-src`/`connect-src` and CSS
 * `url(...)` origins for configurable tags; this helper catches external media
 * URLs (including protocol-relative `//` and mixed-content `http://`) in trusted
 * Astro static HTML output (HTML entities are not decoded).
 * @param {string} html
 * @param {Set<string>} [selfHosts]
 * @returns {{ count: number, hosts: string[] }}
 */
export function findExternalMediaHosts(html, selfHosts = DEFAULT_SELF_HOSTS) {
  // Single-pass left-to-right alternation so "<!--" inside <script> cannot swallow real tags.
  const cleaned = html.replace(
    /<!--[\s\S]*?-->|<script\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/script\s*>|<style\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/style\s*>/gi,
    ' ',
  );

  let count = 0;
  /** @type {Set<string>} */
  const hosts = new Set();

  /** @param {string} rawCandidate */
  const recordIfExternal = (rawCandidate) => {
    const candidate = rawCandidate.trim();
    if (!/^(?:https?:)?\/\//i.test(candidate)) return;
    const normalized = candidate.startsWith('//') ? `https:${candidate}` : candidate;
    try {
      const parsed = new URL(normalized);
      if (parsed.protocol === 'https:' && selfHosts.has(parsed.hostname.toLowerCase())) {
        return;
      }
      count += 1;
      hosts.add(parsed.hostname.toLowerCase());
    } catch {
      count += 1;
      hosts.add(candidate);
    }
  };

  for (const m of cleaned.matchAll(/<(img|source|image|link)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi)) {
    const tag = m[1].toLowerCase();
    const attrs = m[2];
    if (tag === 'img' || tag === 'source') {
      const src = getHtmlAttr(attrs, 'src');
      if (src) recordIfExternal(src);
      const srcset = getHtmlAttr(attrs, 'srcset');
      if (srcset) {
        for (const u of extractSrcsetUrls(srcset)) recordIfExternal(u);
      }
    } else if (tag === 'image') {
      const href = getHtmlAttr(attrs, 'href');
      if (href) recordIfExternal(href);
      const xlinkHref = getHtmlAttr(attrs, 'xlink:href');
      if (xlinkHref) recordIfExternal(xlinkHref);
    } else if (tag === 'link') {
      const rel = (getHtmlAttr(attrs, 'rel') ?? '').toLowerCase();
      const asAttr = (getHtmlAttr(attrs, 'as') ?? '').toLowerCase();
      const isIcon = /\b(?:shortcut\s+)?icon\b|\bapple-touch-icon\b/i.test(rel);
      const isImagePreload = /\bpreload\b/i.test(rel) && asAttr === 'image';
      if (!isIcon && !isImagePreload) continue;
      const href = getHtmlAttr(attrs, 'href');
      if (href) recordIfExternal(href);
      const imagesrcset = getHtmlAttr(attrs, 'imagesrcset');
      if (imagesrcset) {
        for (const u of extractSrcsetUrls(imagesrcset)) recordIfExternal(u);
      }
    }
  }

  return { count, hosts: [...hosts].sort() };
}

/**
 * Format a deterministic markdown inventory block from parsed sitemap routes.
 * @param {SitemapInventory} inv
 * @returns {string}
 */
export function formatInventoryBlock(inv) {
  const showGuidesHub = inv.hubs.includes(GUIDES_HUB_PATH) || inv.guides.length > 0;
  const lines = [
    INVENTORY_START,
    `<!-- Auto-generated from dist/sitemap.xml (${inv.urls.length} canonical URLs). Run \`npm run verify:dist -- --sync-docs\` to update. -->`,
    '```',
    inv.hubs.includes(HOME_PATH) ? 'Home / Full Studio (/)' : 'Site Routes',
    `├── ${inv.tools.length} Landing / Tool Routes`,
    ...inv.tools.map((p, i) => `│   ${i === inv.tools.length - 1 ? '└──' : '├──'} ${p}`),
  ];

  if (inv.standalone.length > 0) {
    lines.push('├── Standalone Utility Routes');
    inv.standalone.forEach((p, i) => {
      lines.push(`│   ${i === inv.standalone.length - 1 ? '└──' : '├──'} ${p}`);
    });
  }

  if (showGuidesHub) {
    lines.push('├── Visual Guides Hub (/guides/)');
    if (inv.guides.length > 0) {
      lines.push(`│   └── ${inv.guides.length} Intent Guides (/guides/<slug>/) cross-linked to matching tool routes`);
      inv.guides.forEach((p, i) => {
        lines.push(`│       ${i === inv.guides.length - 1 ? '└──' : '├──'} ${p}`);
      });
    }
  }

  if (inv.legal.length > 0) {
    lines.push('└── Trust & Legal');
    inv.legal.forEach((p, i) => {
      lines.push(`    ${i === inv.legal.length - 1 ? '└──' : '├──'} ${p}`);
    });
  }

  lines.push('```', INVENTORY_END);
  return lines.join('\n');
}

/**
 * Check or atomically sync the AUTO-INVENTORY block inside local docs/GROWTH_DISTRIBUTION_KIT.md.
 * Skips cleanly when docs/ is absent (CI), refuses live or broken symlinks, and rejects duplicate/reversed markers.
 * @param {string} targetDocsDir
 * @param {boolean} shouldSync
 * @param {string} generatedBlock
 * @returns {DocSyncResult}
 */
export function syncOrCheckGrowthKit(targetDocsDir, shouldSync, generatedBlock) {
  const kitPath = join(targetDocsDir, GROWTH_KIT_FILENAME);
  /** @type {import('node:fs').Stats} */
  let st;
  try {
    st = lstatSync(kitPath);
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
    if (code === 'ENOENT') {
      return { status: 'skipped-missing', warning: null, path: kitPath };
    }
    return {
      status: 'skipped-error',
      warning: `Could not stat ${kitPath} (${code || 'error'}); skipped local doc check.`,
      path: kitPath,
    };
  }

  if (st.isSymbolicLink()) {
    return {
      status: 'skipped-symlink',
      warning: `Local doc ${kitPath} is a symlink; refusing to read or modify it.`,
      path: kitPath,
    };
  }

  const raw = readFileSync(kitPath, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const startIdx = raw.indexOf(INVENTORY_START);
  const lastStartIdx = raw.lastIndexOf(INVENTORY_START);
  const endIdx = raw.indexOf(INVENTORY_END);
  const lastEndIdx = raw.lastIndexOf(INVENTORY_END);

  if (
    startIdx < 0 ||
    endIdx < 0 ||
    endIdx <= startIdx ||
    startIdx !== lastStartIdx ||
    endIdx !== lastEndIdx
  ) {
    return {
      status: 'malformed-markers',
      warning: `Local doc ${kitPath} must contain exactly one ${INVENTORY_START} followed by one ${INVENTORY_END}; skipped update.`,
      path: kitPath,
    };
  }

  const endAfter = endIdx + INVENTORY_END.length;
  const expected = generatedBlock.replace(/\n/g, eol);
  const current = raw.slice(startIdx, endAfter);
  if (current === expected) {
    return { status: 'synced', warning: null, path: kitPath };
  }

  if (shouldSync) {
    const next = `${raw.slice(0, startIdx)}${expected}${raw.slice(endAfter)}`;
    const tmpPath = join(targetDocsDir, `.${GROWTH_KIT_FILENAME}.tmp-${process.pid}-${randomUUID()}`);
    try {
      writeFileSync(tmpPath, next, { encoding: 'utf8', flag: 'wx' });
      renameSync(tmpPath, kitPath);
    } catch (err) {
      rmSync(tmpPath, { force: true });
      throw err;
    }
    return { status: 'updated', warning: null, path: kitPath };
  }

  return {
    status: 'stale',
    warning: `${kitPath} inventory block is stale. Run "npm run verify:dist -- --sync-docs" to update.`,
    path: kitPath,
  };
}
