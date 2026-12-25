import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findExternalMediaHosts, parseSitemapInventory } from './lib/distInventory.mjs';

const TITLE_MIN = 40;
const TITLE_MAX = 60;
const DESC_MIN = 130;
const DESC_MAX = 155;
const GUIDE_WORDS_FAIL = 250;
const GUIDE_WORDS_WARN = 400;
const TOOL_STATIC_WORDS_WARN = 500;
const INBOUND_WARN = 3;
export const LEGAL_TITLE_EXEMPT = new Set(['/privacy/', '/terms/']);
const NON_TOOL_PATHS = new Set([
  '/',
  '/about/',
  '/privacy/',
  '/terms/',
  '/check-pdf-redaction/',
]);
const US_SPELLING_RE = /\b(colors?|grayscale|gray|center|centered|labeled|unlabeled|toward|licenses?)\b/gi;
const PSEUDO_PLURAL_RE = /\b[a-z]+\(s\)/gi;
const ASCII_ARROW_RE = /(?:^|\s)->(?:\s|$)/;
const RAW_ROUTE_RE = /\(\/[a-z0-9-]+\/\)/i;
const UNSPACED_EM_DASH_RE = /[^\s]—|—[^\s]/;
const UNSCOPED_ZERO_UPLOADS_RE = /\bzero uploads\b/i;

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  mdash: '—',
  ndash: '–',
  nbsp: ' ',
};

function decodeCodePoint(match, digits, radix) {
  const code = Number.parseInt(digits, radix);
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
    return match;
  }
  return String.fromCodePoint(code);
}

export function decodeHtmlEntities(input) {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
    const lower = entity.toLowerCase();
    if (lower.startsWith('#x')) return decodeCodePoint(match, lower.slice(2), 16);
    if (lower.startsWith('#')) return decodeCodePoint(match, lower.slice(1), 10);
    return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, lower)
      ? NAMED_ENTITIES[lower]
      : match;
  });
}

export function stripNonContent(html) {
  return html.replace(
    /<!--[\s\S]*?-->|<script\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/script\s*>|<style\b(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/style\s*>/gi,
    ' ',
  );
}

export function stripForProseAudit(html) {
  return decodeHtmlEntities(
    stripNonContent(html)
      .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<astro-island\b[\s\S]*?<\/astro-island>/gi, ' ')
      .replace(/<code\b[\s\S]*?<\/code>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

export function auditProseCopy(prose, label) {
  const failures = [];
  const warnings = [];
  const scrubbed = prose.replace(/https?:\/\/\S+/g, ' ');

  const pseudoPlurals = [...scrubbed.matchAll(PSEUDO_PLURAL_RE)].map((m) => m[0]);
  if (pseudoPlurals.length > 0) {
    failures.push(`Pseudo-plural (s) in ${label}: ${[...new Set(pseudoPlurals)].join(', ')}`);
  }
  if (ASCII_ARROW_RE.test(scrubbed)) {
    failures.push(`ASCII arrow "->" in ${label}; use Unicode "→".`);
  }
  const usWords = [...scrubbed.matchAll(US_SPELLING_RE)].map((m) => m[0]);
  if (usWords.length > 0) {
    failures.push(
      `US-only spelling in ${label} (use Oxford UK en-GB): ${[...new Set(usWords)].join(', ')}`,
    );
  }
  if (UNSPACED_EM_DASH_RE.test(scrubbed)) {
    warnings.push(`Unspaced em-dash in ${label}; use spaced " — ".`);
  }
  if (UNSCOPED_ZERO_UPLOADS_RE.test(scrubbed)) {
    warnings.push(`Unscoped "zero uploads" in ${label}; scope to "zero file uploads".`);
  }
  return { failures, warnings };
}

export function auditCopyModuleSource(source, label) {
  const failures = [];
  const codeWithoutComments = source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');

  const strings = [];
  for (const m of codeWithoutComments.matchAll(/'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"|`((?:\\.|[^`\\])*)`/g)) {
    strings.push(m[1] ?? m[2] ?? m[3] ?? '');
  }
  for (const text of strings) {
    const pseudo = [...text.matchAll(PSEUDO_PLURAL_RE)].map((m) => m[0]);
    if (pseudo.length > 0) {
      failures.push(`Pseudo-plural (s) in ${label}: ${[...new Set(pseudo)].join(', ')}`);
    }
    if (RAW_ROUTE_RE.test(text)) {
      failures.push(`Raw route path in ${label}: "${text.match(RAW_ROUTE_RE)[0]}"`);
    }
  }
  return { failures };
}

export function extractInboundHrefs(cleanedHtml) {
  const out = [];
  for (const m of cleanedHtml.matchAll(/(?:^|\s)href=["'](\/[^"'#?]*)/gi)) {
    let target = m[1];
    if (target.startsWith('//')) continue;
    if (!target.endsWith('/')) target += '/';
    out.push(target);
  }
  return out;
}

function main() {
  const root = process.cwd();
  const distDir = join(root, 'dist');
  if (!existsSync(distDir)) {
    console.error('SEO audit failed: dist/ directory does not exist. Run "npm run build" first.');
    process.exit(1);
  }

  const sitemapPath = join(distDir, 'sitemap.xml');
  if (!existsSync(sitemapPath)) {
    console.error('SEO audit failed: dist/sitemap.xml is missing.');
    process.exit(1);
  }

  const inv = parseSitemapInventory(readFileSync(sitemapPath, 'utf8'));
  const pathnames = inv.urls.map((raw) => new URL(raw).pathname);
  const pathSet = new Set(pathnames);
  const inboundFrom = new Map(pathnames.map((p) => [p, new Set()]));

  const failures = [];
  const warnings = [];
  const rows = [];

  for (const pathname of pathnames) {
    const htmlPath =
      pathname === '/'
        ? join(distDir, 'index.html')
        : join(distDir, pathname.replace(/^\//, ''), 'index.html');
    if (!existsSync(htmlPath)) {
      failures.push(`Missing built HTML for canonical route ${pathname}`);
      continue;
    }

    const html = readFileSync(htmlPath, 'utf8');
    const rawTitle = html.match(/<title>([^<]*)<\/title>/i)?.[1] ?? '';
    const title = decodeHtmlEntities(rawTitle).trim();

    const descTag =
      [...html.matchAll(/<meta\s[^>]*>/gi)].find((m) =>
        /(?:^|\s)name=["']description["']/i.test(m[0]),
      )?.[0] ?? '';
    const rawDesc = descTag.match(/(?:^|\s)content=["']([^"']*)["']/i)?.[1] ?? '';
    const desc = decodeHtmlEntities(rawDesc).trim();

    if (!/property=["']og:image["']/i.test(html)) {
      failures.push(`Missing og:image meta tag on ${pathname}`);
    }

    const extMedia = findExternalMediaHosts(html);
    if (extMedia.count > 0) {
      failures.push(
        `External media (${extMedia.count}) on ${pathname}: ${extMedia.hosts.join(', ')}`,
      );
    }

    if (!LEGAL_TITLE_EXEMPT.has(pathname) && (title.length < TITLE_MIN || title.length > TITLE_MAX)) {
      failures.push(
        `Title length ${title.length} outside ${TITLE_MIN}-${TITLE_MAX} on ${pathname}: "${title}"`,
      );
    }
    if (desc.length < DESC_MIN || desc.length > DESC_MAX) {
      failures.push(
        `Description length ${desc.length} outside ${DESC_MIN}-${DESC_MAX} on ${pathname}`,
      );
    }

    const cleanedHtml = stripNonContent(html);
    for (const target of extractInboundHrefs(cleanedHtml)) {
      if (target !== pathname && pathSet.has(target)) {
        inboundFrom.get(target).add(pathname);
      }
    }

    const mainHtml = cleanedHtml.match(/<main\b[\s\S]*?<\/main>/i)?.[0] ?? cleanedHtml;
    const proseAudit = auditProseCopy(stripForProseAudit(mainHtml), pathname);
    failures.push(...proseAudit.failures);
    warnings.push(...proseAudit.warnings);

    const isToolPage =
      !pathname.startsWith('/guides/') && !NON_TOOL_PATHS.has(pathname);
    if (isToolPage) {
      const toolProse = stripForProseAudit(mainHtml);
      const toolWords = toolProse ? toolProse.split(/\s+/).length : 0;
      if (toolWords < TOOL_STATIC_WORDS_WARN) {
        warnings.push(
          `Tool page under ${TOOL_STATIC_WORDS_WARN} static words (${toolWords} w) on ${pathname}`,
        );
      }
    }
    const headings = [...mainHtml.matchAll(/<h([1-6])\b/gi)].map((m) => Number(m[1]));
    const h1Count = headings.filter((h) => h === 1).length;
    if (h1Count !== 1) {
      failures.push(`Expected 1 <h1> in <main> on ${pathname}, found ${h1Count}`);
    }
    for (let i = 1; i < headings.length; i += 1) {
      if (headings[i] > headings[i - 1] + 1) {
        failures.push(`Heading skip h${headings[i - 1]} -> h${headings[i]} on ${pathname}`);
      }
    }
    for (const m of mainHtml.matchAll(/<img\b([^>]*)>/gi)) {
      if (!/(?:^|\s)alt=/i.test(m[1])) {
        failures.push(`Missing alt attribute on <img> inside ${pathname}`);
      }
    }

    let words = 0;
    if (pathname.startsWith('/guides/') && pathname !== '/guides/') {
      const articleHtml = mainHtml.match(/<article\b[\s\S]*?<\/article>/i)?.[0] ?? mainHtml;
      const prose = decodeHtmlEntities(
        articleHtml
          .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim(),
      );
      words = prose ? prose.split(/\s+/).length : 0;
      if (words < GUIDE_WORDS_FAIL) {
        failures.push(`Thin guide (${words} prose words < ${GUIDE_WORDS_FAIL}) on ${pathname}`);
      } else if (words < GUIDE_WORDS_WARN) {
        warnings.push(`Guide under ${GUIDE_WORDS_WARN} prose words (${words} w) on ${pathname}`);
      }
    }

    rows.push({ pathname, tLen: title.length, dLen: desc.length, words });
  }

  let minInbound = Number.POSITIVE_INFINITY;
  for (const pathname of pathnames) {
    if (pathname === '/') continue;
    const count = inboundFrom.get(pathname).size;
    if (count < minInbound) minInbound = count;
    if (count === 0) {
      failures.push(`Orphan page (0 inbound internal links): ${pathname}`);
    } else if (count < INBOUND_WARN) {
      warnings.push(`Low inbound links (${count} < ${INBOUND_WARN}): ${pathname}`);
    }
  }

  const copyDir = join(root, 'src', 'copy');
  if (existsSync(copyDir)) {
    for (const name of readdirSync(copyDir)) {
      if (!name.endsWith('.ts')) continue;
      const src = readFileSync(join(copyDir, name), 'utf8');
      failures.push(...auditCopyModuleSource(src, `src/copy/${name}`).failures);
    }
  }

  console.log(
    `SEO audit: ${pathnames.length} canonical URLs, min non-home inbound=${Number.isFinite(minInbound) ? minInbound : 0}.`,
  );
  const guideRows = rows.filter((r) => r.words > 0).sort((a, b) => a.words - b.words);
  for (const g of guideRows) {
    const inCount = inboundFrom.get(g.pathname).size;
    console.log(
      `  ${String(g.words).padStart(4)} w | in: ${String(inCount).padStart(2)} | T:${String(g.tLen).padStart(2)} D:${String(g.dLen).padStart(3)} | ${g.pathname}`,
    );
  }
  for (const w of warnings) console.warn(`WARN: ${w}`);
  if (failures.length > 0) {
    for (const f of failures) console.error(`FAIL: ${f}`);
    process.exit(1);
  }
  console.log('SEO audit passed.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
