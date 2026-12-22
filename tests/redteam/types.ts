export type Verdict = 'pass' | 'leak' | 'skipped';

export interface Finding {
  /** Attack id, e.g. "extract.pdfminer". */
  attack: string;
  verdict: Verdict;
  /** One line a person can act on: what was tried and what came back. */
  detail: string;
}

export interface Artifact {
  /** Human label, e.g. "AcroForm field value". */
  name: string;
  format: 'pdf' | 'jpg' | 'png';
  bytes: Uint8Array;
  /** A file on disk with the same bytes, for command-line tools. */
  path: string;
  /** Redaction boxes as 0..1 fractions of the exported page, for image attacks. `solid` = opaque fill. */
  boxes: Array<{ x: number; y: number; width: number; height: number; solid: boolean }>;
  /** Set for password-protected PDFs: the password that opens it. */
  password?: string;
}

export interface Attack {
  id: string;
  group: string;
  applies(artifact: Artifact): boolean;
  run(artifact: Artifact): Promise<Finding[]>;
}

export const pass = (attack: string, detail: string): Finding => ({ attack, verdict: 'pass', detail });
export const leak = (attack: string, detail: string): Finding => ({ attack, verdict: 'leak', detail });
export const skipped = (attack: string, detail: string): Finding => ({ attack, verdict: 'skipped', detail });
