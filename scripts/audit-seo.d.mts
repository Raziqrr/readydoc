export declare const LEGAL_TITLE_EXEMPT: Set<string>;
export declare function decodeHtmlEntities(input: string): string;
export declare function stripNonContent(html: string): string;
export declare function stripForProseAudit(html: string): string;
export declare function auditProseCopy(
  prose: string,
  label: string,
): { failures: string[]; warnings: string[] };
export declare function auditCopyModuleSource(
  source: string,
  label: string,
): { failures: string[] };
export declare function extractInboundHrefs(cleanedHtml: string): string[];
