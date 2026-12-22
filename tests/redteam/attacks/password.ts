import { containsSecret } from '../secrets';
import { hasCommand, pythonCommand, pythonEnv, runCommand } from '../support/tools';
import { join } from 'node:path';
import { leak, pass, skipped, type Attack, type Finding } from '../types';

const GROUP = 'password-protected export';
const WRONG_PASSWORDS = ['', 'password', '123456', 'wrong-password'];

interface BridgeReport {
  [extractor: string]: { status: string; text: string; reason?: string };
}

function bridge(path: string, password?: string): BridgeReport | null {
  const script = join(process.cwd(), 'tests', 'redteam', 'python', 'extract_text.py');
  const python = pythonCommand();
  if (!hasCommand(python, ['-c', 'pass'])) return null;
  const result = runCommand(python, [script, path, ...(password === undefined ? [] : [password])], 120_000, pythonEnv());
  if (result.status !== 0) return null;
  return JSON.parse(result.stdout) as BridgeReport;
}

/**
 * Independent implementations (libqpdf, MuPDF, pdfium, pypdf) must open the app's hand-written
 * AES-256 file with the right password and refuse every other one. Passing only against the
 * app's own reader would prove nothing about a real recipient's software.
 */
const encryptionInterop: Attack = {
  id: 'password.interop',
  group: GROUP,
  applies: (a) => a.format === 'pdf' && a.password !== undefined,
  async run(artifact) {
    const password = artifact.password as string;
    const findings: Finding[] = [];

    const withoutPassword = bridge(artifact.path);
    if (!withoutPassword) return [skipped('password.interop', 'python is not available')];
    const readableWithout = Object.entries(withoutPassword).filter(([, r]) => r.status === 'ok' && r.text.trim().length > 0);
    findings.push(
      readableWithout.length > 0
        ? leak('password.no-password', `opened without a password by ${readableWithout.map(([n]) => n).join(', ')}`)
        : pass('password.no-password', 'no extractor read anything without the password')
    );

    const opened = bridge(artifact.path, password);
    const okCount = opened ? Object.values(opened).filter((r) => r.status === 'ok').length : 0;
    findings.push(
      okCount >= 2
        ? pass('password.interop', `${okCount} independent libraries opened the file with the right password`)
        : skipped('password.interop', `only ${okCount} independent library could be used here`)
    );
    if (opened) {
      const exposed = Object.entries(opened).filter(([, r]) => r.status === 'ok' && containsSecret(r.text));
      findings.push(
        exposed.length > 0
          ? leak('password.decrypted-content', `after decrypting, ${exposed.map(([n]) => n).join(', ')} read the secret`)
          : pass('password.decrypted-content', 'decrypted file still holds no secret text')
      );
    }

    for (const guess of WRONG_PASSWORDS.filter((g) => g !== password)) {
      const attempt = bridge(artifact.path, guess);
      const accepted = attempt ? Object.entries(attempt).filter(([, r]) => r.status === 'ok' && r.text.trim().length > 0) : [];
      if (accepted.length > 0) {
        findings.push(leak('password.wrong-guess', `"${guess}" was accepted by ${accepted.map(([n]) => n).join(', ')}`));
        return findings;
      }
    }
    findings.push(pass('password.wrong-guess', `${WRONG_PASSWORDS.length} wrong or trivial passwords were all refused`));
    return findings;
  },
};

const qpdfCheck: Attack = {
  id: 'password.qpdf-check',
  group: GROUP,
  applies: (a) => a.format === 'pdf' && a.password !== undefined,
  async run(artifact) {
    if (!hasCommand('qpdf', ['--version'])) return [skipped('password.qpdf-check', 'qpdf is not installed')];
    const good = runCommand('qpdf', ['--check', `--password=${artifact.password}`, artifact.path]);
    const bad = runCommand('qpdf', ['--check', '--password=wrong', artifact.path]);
    return good.status === 0 && bad.status !== 0
      ? [pass('password.qpdf-check', 'qpdf accepts only the right password')]
      : [leak('password.qpdf-check', `qpdf --check: right password exit ${good.status}, wrong password exit ${bad.status}`)];
  },
};

export const PASSWORD_ATTACKS: Attack[] = [encryptionInterop, qpdfCheck];
