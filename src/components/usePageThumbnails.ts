import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type { SessionRamVault } from '../lib/ramVault';
import type { CanvasLike, DocumentPage } from '../lib/types';

/** Longest edge the source page is decoded at, and the longest edge of the finished preview. */
const DECODE_MAX_EDGE_PX = 360;
const THUMBNAIL_MAX_EDGE_PX = 280;
const THUMBNAIL_JPEG_QUALITY = 0.72;

/** Object URL of a fresh preview: the page with its crop, rotation and boxes, without watermarks. */
async function renderThumbnail(page: DocumentPage, vault: SessionRamVault): Promise<string> {
  let source: CanvasLike | null = null;
  let rendered: CanvasLike | null = null;
  const [{ decodePageSourceToCanvas }, { renderPageToCanvas }, { browserCanvasFactory, canvasToBlob, purgeCanvas }] =
    await Promise.all([import('../lib/ingest'), import('../lib/compositor'), import('../lib/canvasLifecycle')]);
  try {
    const password = page.sourceType === 'pdf' ? await vault.getPassword(page.sourceBlob) : undefined;
    source = await decodePageSourceToCanvas(page, DECODE_MAX_EDGE_PX, browserCanvasFactory, undefined, password);
    rendered = renderPageToCanvas(source, page, [], THUMBNAIL_MAX_EDGE_PX, browserCanvasFactory);
    return URL.createObjectURL(await canvasToBlob(rendered, 'image/jpeg', THUMBNAIL_JPEG_QUALITY));
  } finally {
    purgeCanvas(rendered);
    purgeCanvas(source);
  }
}

/** True when two versions of a page do not look the same in a preview. */
function looksDifferent(a: DocumentPage, b: DocumentPage): boolean {
  return a.redactions !== b.redactions || a.prep !== b.prep;
}

/** Puts a new preview on every version of the page that looks the way it was drawn. */
export function withThumbnail(pages: DocumentPage[], drawn: DocumentPage, thumbnailUrl: string): DocumentPage[] {
  return pages.map((page) => (page.id === drawn.id && !looksDifferent(page, drawn) ? { ...page, thumbnailUrl } : page));
}

/** Ids of the pages in `after` that look different from, or are missing in, `before`. */
export function changedPageIds(before: readonly DocumentPage[], after: readonly DocumentPage[]): string[] {
  const known = new Map(before.map((page) => [page.id, page]));
  return after.filter((page) => {
    const previous = known.get(page.id);
    return !previous || looksDifferent(previous, page);
  }).map((page) => page.id);
}

/**
 * Keeps page previews in step with the document. Pages wait in a queue by id and are drawn one at a
 * time (each decodes a whole page), always from the page as it is now, and drawn again if it changed
 * in the meantime, so an old version can never replace a newer one.
 */
export function usePageThumbnails(
  pagesRef: RefObject<DocumentPage[]>,
  vaultRef: RefObject<SessionRamVault>,
  onThumbnail: (drawn: DocumentPage, url: string) => void
) {
  const urlsRef = useRef(new Set<string>());
  const waitingRef = useRef(new Set<string>());
  const drawingRef = useRef(false);

  const drawWaiting = useCallback(async () => {
    if (drawingRef.current) return;
    drawingRef.current = true;
    const findPage = (id: string) => pagesRef.current.find((page) => page.id === id);
    try {
      // Lets React commit the edit that asked for this, so the first drawing already shows it.
      await new Promise((resolve) => setTimeout(resolve, 0));
      while (waitingRef.current.size > 0) {
        const [id] = waitingRef.current;
        waitingRef.current.delete(id);
        const page = findPage(id);
        if (!page) continue;
        const url = await renderThumbnail(page, vaultRef.current).catch(() => null); // keep the old preview
        if (!url) continue;
        const current = findPage(id);
        if (!current || looksDifferent(current, page)) {
          URL.revokeObjectURL(url);
          if (current) waitingRef.current.add(id);
          continue;
        }
        urlsRef.current.add(url);
        onThumbnail(page, url);
      }
    } finally {
      drawingRef.current = false;
    }
  }, [onThumbnail, pagesRef, vaultRef]);

  /** Asks for new previews; the latest request is drawn first, as that is what the user is looking at. */
  const refresh = useCallback(
    (pageIds: Iterable<string>) => {
      waitingRef.current = new Set([...pageIds, ...waitingRef.current]);
      void drawWaiting();
    },
    [drawWaiting]
  );

  /** Takes over a preview made elsewhere (while importing), so its memory is freed with the others. */
  const adopt = useCallback((url: string) => {
    if (url) urlsRef.current.add(url);
  }, []);

  const reset = useCallback(() => {
    waitingRef.current.clear();
    for (const url of urlsRef.current) URL.revokeObjectURL(url);
    urlsRef.current.clear();
  }, []);

  useEffect(() => reset, [reset]);

  return { refresh, adopt, reset };
}
