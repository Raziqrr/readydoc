import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DEFAULT_POLICY = {
  protected_docs: ['README.md', 'SECURITY.md'],
  forbidden_root_globs: [
    'plan.md',
    'todo.md',
    'notes.md',
    'summary.md',
    'report.md',
    'final_report.md',
    'implementation_plan.md',
    'migration_plan.md',
    'audit_report.md',
    'cleanup_report.md',
    'task_list.md',
    'progress.md',
    'work_summary.md',
    'changes_summary.md',
    '*_summary.md',
    '*_report.md',
    '*_plan.md',
  ],
};

const root = process.cwd();
const policyPath = join(root, '.tidy-skill.json');
const policy = existsSync(policyPath)
  ? JSON.parse(readFileSync(policyPath, 'utf8'))
  : DEFAULT_POLICY;
const rootEntries = readdirSync(root, { withFileTypes: true });
const rootFiles = rootEntries.filter((entry) => entry.isFile()).map((entry) => entry.name);

function matchesGlob(filename, pattern) {
  const regex = new RegExp(
    '^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$',
    'i'
  );
  return regex.test(filename);
}

const violations = [];

for (const file of rootFiles) {
  const isProtected = (policy.protected_docs || []).some((doc) => matchesGlob(file, doc));
  if (isProtected) continue;
  const isForbidden = (policy.forbidden_root_globs || []).some((glob) => matchesGlob(file, glob));
  if (isForbidden) {
    violations.push(`Forbidden root artifact found: ${file}`);
  }
}

for (const required of ['README.md', 'SECURITY.md']) {
  if (!existsSync(join(root, required))) {
    violations.push(`Missing protected root file: ${required}`);
  }
}

if (violations.length > 0) {
  for (const issue of violations) console.error(`HYGIENE FAIL: ${issue}`);
  process.exit(2);
}

console.log('Repo hygiene check passed (score: 100/100).');
