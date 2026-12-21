import { existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

export function resolveChromeExecutablePath() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

function loadHeadersRules(root) {
  const headersPath = join(root, '_headers');
  if (!existsSync(headersPath)) return [];
  const lines = readFileSync(headersPath, 'utf8').split(/\r?\n/);
  const rules = [];
  let current = null;
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (!raw.startsWith(' ') && !raw.startsWith('\t')) {
      current = { pattern: trimmed, headers: [] };
      rules.push(current);
    } else if (current) {
      const idx = trimmed.indexOf(':');
      if (idx > 0) {
        current.headers.push([trimmed.slice(0, idx).trim(), trimmed.slice(idx + 1).trim()]);
      }
    }
  }
  return rules;
}

function matchesHeaderRule(reqPath, pattern) {
  if (pattern === '/*') return true;
  if (pattern.endsWith('/*')) {
    return reqPath.startsWith(pattern.slice(0, -1));
  }
  return reqPath === pattern;
}

export async function startStaticDistServer(distDir, options = {}) {
  const root = resolve(distDir);
  if (!existsSync(root)) {
    throw new Error(`dist directory not found: ${root}`);
  }
  const applyHeadersFile = Boolean(options.applyHeadersFile);
  const listenPort = Number(options.port ?? 0);
  const headerRules = applyHeadersFile ? loadHeadersRules(root) : [];

  const server = http.createServer((req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      const rawPath = decodeURIComponent(reqUrl.pathname);
      let pathname = rawPath;
      if (pathname.endsWith('/')) pathname += 'index.html';

      let filePath = resolve(root, `.${pathname}`);
      const rel = relative(root, filePath);
      if (rel.startsWith('..') || isAbsolute(rel)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      let status = 200;
      if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
        const idx = join(filePath, 'index.html');
        if (existsSync(idx)) {
          filePath = idx;
        } else {
          status = 404;
          const fallback404 = join(root, '404.html');
          if (!existsSync(fallback404)) {
            res.writeHead(404);
            res.end('Not found');
            return;
          }
          filePath = fallback404;
        }
      }

      const mime = MIME_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream';
      const outHeaders = { 'Content-Type': mime };
      for (const rule of headerRules) {
        if (matchesHeaderRule(rawPath, rule.pattern)) {
          for (const [k, v] of rule.headers) {
            outHeaders[k] = v;
          }
        }
      }
      res.writeHead(status, outHeaders);
      res.end(readFileSync(filePath));
    } catch (err) {
      res.writeHead(500);
      res.end(String(err));
    }
  });

  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(listenPort, '127.0.0.1', resolveListen);
  });

  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    port: addr.port,
    close: () =>
      new Promise((resolveClose) => {
        server.close(() => resolveClose());
      }),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const portIdx = args.indexOf('--port');
  const cliPort = portIdx >= 0 ? Number(args[portIdx + 1]) : Number(process.env.PREVIEW_PORT ?? 4322);
  const applyHeadersFile = args.includes('--headers');
  const distDir = resolve(process.cwd(), 'dist');
  startStaticDistServer(distDir, { port: cliPort, applyHeadersFile }).then(({ baseUrl }) => {
    console.log(
      `Serving built dist/${applyHeadersFile ? ' with _headers CSP' : ''} on ${baseUrl}/`
    );
  });
}
