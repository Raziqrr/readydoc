import { useCallback, useRef, useState } from 'react';
import {
  ensureScans,
  evaluatePreExport,
  failedPreExportReport,
  type PreExportReport,
  type ScanPagesFn,
} from '../lib/preExportCheck';
import type { PiiPageScanResult } from '../lib/pii/types';
import type { DocumentPage } from '../lib/types';

export interface RunPreExportCheckInput {
  pages: readonly DocumentPage[];
  ignoredIds: ReadonlySet<string>;
  /** Scan results known so far (read after in-flight background scans have finished). */
  getScans: () => Readonly<Record<string, PiiPageScanResult | undefined>>;
  /** Waits for background scans to finish so the check never races them. */
  whenIdle: () => Promise<void>;
  /** Scans pages that still have no result. */
  scan: ScanPagesFn;
  /** Receives results the check had to scan itself. */
  onScanned: (results: Record<string, PiiPageScanResult>) => void;
}

/**
 * Owns the "check for leaks before export" setting and its latest report. On by default; the
 * setting lives in memory only (nothing is stored in the browser).
 */
export function usePreExportCheck(initialEnabled = true) {
  const [enabled, setEnabled] = useState<boolean>(initialEnabled);
  const [running, setRunning] = useState<boolean>(false);
  const [report, setReport] = useState<PreExportReport | null>(null);
  const runIdRef = useRef(0);

  const run = useCallback(async (input: RunPreExportCheckInput): Promise<PreExportReport> => {
    const runId = (runIdRef.current += 1);
    setRunning(true);
    let result: PreExportReport;
    try {
      await input.whenIdle();
      const scans = await ensureScans(input.pages, input.getScans(), input.scan);
      input.onScanned(scans);
      result = evaluatePreExport({ pages: input.pages, scansByPage: scans, ignoredIds: input.ignoredIds });
    } catch {
      result = failedPreExportReport(input.pages);
    }
    if (runId === runIdRef.current) {
      setReport(result);
      setRunning(false);
    }
    return result;
  }, []);

  const dismiss = useCallback(() => {
    runIdRef.current += 1;
    setReport(null);
    setRunning(false);
  }, []);

  return { enabled, setEnabled, running, report, run, dismiss };
}
