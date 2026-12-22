import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { isAbortError } from '../lib/async';
import type { PdfPasswordVault } from '../lib/pii/scanWithVault';
import type { PiiPageScanResult } from '../lib/pii/types';
import type { DocumentPage } from '../lib/types';

export interface PiiScanProgress {
  done: number;
  total: number;
}

export interface ScanPagesOptions {
  /** Scan again even when a result already exists (the "Scan this page" button). */
  force?: boolean;
}

/**
 * Owns secret-scan results for every page: scans start in the background as pages arrive,
 * results stream in page by page, work is cancelled on reset or unmount, and a page already
 * scanned or being scanned is never scanned twice.
 */
export function usePiiScans(vaultRef: RefObject<PdfPasswordVault>) {
  const [scansByPage, setScansByPage] = useState<Record<string, PiiPageScanResult>>({});
  const [progress, setProgress] = useState<PiiScanProgress | null>(null);

  // The ref is the source of truth so a check that starts right after a scan finishes sees its results
  // without waiting for React to re-render; state only mirrors it for display.
  const scansRef = useRef<Record<string, PiiPageScanResult>>({});
  const commitScans = useCallback((next: Record<string, PiiPageScanResult>) => {
    scansRef.current = next;
    setScansByPage(next);
  }, []);
  const inFlightIdsRef = useRef(new Set<string>());
  const controllersRef = useRef(new Set<AbortController>());
  const pendingRef = useRef(new Set<Promise<void>>());
  const countersRef = useRef({ done: 0, total: 0 });

  const scanPages = useCallback(
    (pages: readonly DocumentPage[], options: ScanPagesOptions = {}): Promise<void> => {
      const targets = pages.filter(
        (page) =>
          page.sourceType === 'pdf' &&
          !inFlightIdsRef.current.has(page.id) &&
          (options.force || !scansRef.current[page.id])
      );
      if (targets.length === 0) return Promise.resolve();

      for (const page of targets) inFlightIdsRef.current.add(page.id);
      countersRef.current.total += targets.length;
      setProgress({ ...countersRef.current });

      const controller = new AbortController();
      controllersRef.current.add(controller);

      const countDone = () => {
        countersRef.current.done += 1;
        setProgress({ ...countersRef.current });
      };

      const job = (async () => {
        let failure: { error: unknown } | null = null;
        try {
          const { scanPagesWithVault } = await import('../lib/pii/scanWithVault');
          await scanPagesWithVault(targets, vaultRef.current, {
            signal: controller.signal,
            onPageScanned: (page, result) => {
              commitScans({ ...scansRef.current, [page.id]: result });
              countDone();
            },
            onPageFailed: (_page, error) => {
              failure = failure ?? { error };
              countDone();
            },
          });
        } finally {
          for (const page of targets) inFlightIdsRef.current.delete(page.id);
          controllersRef.current.delete(controller);
          if (inFlightIdsRef.current.size === 0) {
            countersRef.current = { done: 0, total: 0 };
            setProgress(null);
          }
        }
        // The other pages keep their results; the caller still hears that one could not be read.
        if (failure) throw (failure as { error: unknown }).error;
      })();

      const settled = job.then(
        () => undefined,
        () => undefined
      );
      pendingRef.current.add(settled);
      void settled.finally(() => pendingRef.current.delete(settled));
      return job;
    },
    [commitScans, vaultRef]
  );

  /** Same as {@link scanPages} for fire-and-forget background use: cancellation is not an error. */
  const scanInBackground = useCallback(
    (pages: readonly DocumentPage[]) => {
      // A failed or cancelled background scan leaves the page unscanned; the pre-export check fails closed on it.
      scanPages(pages).catch((error: unknown) => void isAbortError(error));
    },
    [scanPages]
  );

  /** Resolves once every scan started so far has finished (successfully or not). */
  const whenIdle = useCallback(async (): Promise<void> => {
    while (pendingRef.current.size > 0) {
      await Promise.all([...pendingRef.current]);
    }
  }, []);

  const forget = useCallback(
    (pageId: string) => {
      if (!(pageId in scansRef.current)) return;
      const next = { ...scansRef.current };
      delete next[pageId];
      commitScans(next);
    },
    [commitScans]
  );

  const mergeResults = useCallback(
    (results: Record<string, PiiPageScanResult>) => commitScans({ ...scansRef.current, ...results }),
    [commitScans]
  );

  const reset = useCallback(() => {
    for (const controller of controllersRef.current) controller.abort();
    controllersRef.current.clear();
    inFlightIdsRef.current.clear();
    countersRef.current = { done: 0, total: 0 };
    setProgress(null);
    commitScans({});
  }, [commitScans]);

  useEffect(() => {
    const controllers = controllersRef.current;
    return () => {
      for (const controller of controllers) controller.abort();
    };
  }, []);

  return { scansByPage, scansRef, progress, scanPages, scanInBackground, whenIdle, forget, mergeResults, reset };
}
