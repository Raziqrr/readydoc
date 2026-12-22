import { spawnSync } from 'node:child_process';

const availability = new Map<string, boolean>();

/** True when a command-line tool can be started on this machine. */
export function hasCommand(command: string, probeArgs: string[] = ['--version']): boolean {
  const cached = availability.get(command);
  if (cached !== undefined) return cached;
  const probe = spawnSync(command, probeArgs, { stdio: 'ignore', timeout: 15_000 });
  const available = !probe.error;
  availability.set(command, available);
  return available;
}

export interface CommandResult {
  stdout: string;
  stderr: string;
  status: number | null;
}

export function runCommand(
  command: string,
  args: string[],
  timeoutMs = 60_000,
  env: NodeJS.ProcessEnv = process.env
): CommandResult {
  const result = spawnSync(command, args, { encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, env });
  return { stdout: result.stdout ?? '', stderr: result.stderr ?? '', status: result.status };
}

/** Python interpreter for the extractor bridge; `REDTEAM_PYTHON` overrides, `REDTEAM_PYTHONPATH` adds modules. */
export function pythonCommand(): string {
  return process.env.REDTEAM_PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3');
}

export function pythonEnv(): NodeJS.ProcessEnv {
  const extra = process.env.REDTEAM_PYTHONPATH;
  return extra ? { ...process.env, PYTHONPATH: [extra, process.env.PYTHONPATH].filter(Boolean).join(process.platform === 'win32' ? ';' : ':') } : process.env;
}
