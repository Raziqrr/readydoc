import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Artifact, Attack, Finding, Verdict } from './types';

export interface ScenarioResult {
  scenario: string;
  /** "clean": any leak fails. "known-limit": a documented blind spot, reported but not failed. */
  expectation: 'clean' | 'known-limit';
  findings: Finding[];
}

/** Runs every attack that applies to the artifact. One attack crashing is a finding, not a pass. */
export async function runAttacks(attacks: Attack[], artifact: Artifact): Promise<Finding[]> {
  const findings: Finding[] = [];
  for (const attack of attacks) {
    if (!attack.applies(artifact)) continue;
    try {
      findings.push(...(await attack.run(artifact)));
    } catch (error) {
      findings.push({ attack: attack.id, verdict: 'leak', detail: `attack crashed: ${String(error).slice(0, 160)}` });
    }
  }
  return findings;
}

export function count(findings: readonly Finding[], verdict: Verdict): number {
  return findings.filter((finding) => finding.verdict === verdict).length;
}

/** Leaks that must fail the build: any leak in a scenario that is expected to be clean. */
export function blockingLeaks(result: ScenarioResult): Finding[] {
  return result.expectation === 'clean' ? result.findings.filter((finding) => finding.verdict === 'leak') : [];
}

export function formatReport(results: readonly ScenarioResult[]): string {
  const rows = results.map((result) => {
    const leaks = count(result.findings, 'leak');
    const status = leaks === 0 ? 'PASS' : result.expectation === 'known-limit' ? 'KNOWN LIMIT' : 'LEAK';
    return `${status.padEnd(12)} ${result.scenario.padEnd(62)} pass ${String(count(result.findings, 'pass')).padStart(3)}  leak ${String(leaks).padStart(2)}  skipped ${String(count(result.findings, 'skipped')).padStart(2)}`;
  });
  const skipped = [...new Set(results.flatMap((r) => r.findings.filter((f) => f.verdict === 'skipped').map((f) => `${f.attack} (${f.detail})`)))];
  return [
    'RED-TEAM REPORT',
    ...rows,
    skipped.length > 0 ? `\nSkipped, tool not available here:\n  ${skipped.join('\n  ')}` : '',
  ].join('\n');
}

export function writeReport(path: string, results: readonly ScenarioResult[]): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));
}
