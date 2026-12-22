import { cpSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startStaticDistServer } from '../../scripts/lib/staticDistServer.mjs';

const TEXT_FILE = /\.(html|js|mjs|css|json|webmanifest)$/;

/**
 * Copies a build and renames every script, as a release that changes the code does.
 * The caller removes the copy.
 */
function createNextRelease(distDir: string): string {
  const nextDir = mkdtempSync(join(tmpdir(), 'readydoc-next-'));
  cpSync(distDir, nextDir, { recursive: true });

  const assetsDir = join(nextDir, '_astro');
  const scripts = readdirSync(assetsDir).filter((name) => name.endsWith('.js'));
  const renamed = new Map(scripts.map((name) => [name, name.replace(/\.js$/, '-next.js')]));
  for (const [name, nextName] of renamed) renameSync(join(assetsDir, name), join(assetsDir, nextName));

  for (const file of readdirSync(nextDir, { recursive: true, encoding: 'utf8' })) {
    if (!TEXT_FILE.test(file)) continue;
    const path = join(nextDir, file);
    let text = readFileSync(path, 'utf8');
    for (const [name, nextName] of renamed) text = text.replaceAll(name, nextName);
    writeFileSync(path, text);
  }
  return nextDir;
}

export interface UpdatableSite {
  origin: string;
  /** Publishes the next release at the same address. */
  publishNextRelease(): void;
  /** Drops every connection, as when the device is offline. */
  setOffline(offline: boolean): void;
  /** Holds back pages, but not scripts, for this long. */
  setPageDelay(ms: number): void;
  close(): Promise<void>;
}

/** Serves a build at one address that can then go offline, slow down or move to a new release. */
export async function startUpdatableSite(distDir: string): Promise<UpdatableSite> {
  const nextDir = createNextRelease(distDir);
  const current = await startStaticDistServer(distDir, { applyHeadersFile: true });
  const next = await startStaticDistServer(nextDir, { applyHeadersFile: true });
  let release = current;
  let offline = false;
  let pageDelay = 0;

  const server = http.createServer((request, response) => {
    if (offline) {
      request.socket.destroy();
      return;
    }
    const isPage = request.url?.endsWith('/') ?? false;
    setTimeout(
      () => {
        http
          .get(`${release.baseUrl}${request.url}`, (upstream) => {
            response.writeHead(upstream.statusCode ?? 502, upstream.headers);
            upstream.pipe(response);
          })
          .on('error', () => response.destroy());
      },
      isPage ? pageDelay : 0
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    publishNextRelease: () => {
      release = next;
    },
    setOffline: (value) => {
      offline = value;
    },
    setPageDelay: (ms) => {
      pageDelay = ms;
    },
    close: async () => {
      server.closeAllConnections();
      await Promise.all([new Promise((resolve) => server.close(resolve)), current.close(), next.close()]);
      rmSync(nextDir, { recursive: true, force: true });
    },
  };
}
