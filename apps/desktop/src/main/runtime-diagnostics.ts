import { appendFileSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const MAX_LOG_BYTES = 1024 * 1024;

/** Only a bounded, redacted excerpt may leave the runtime process boundary. */
export function safeRuntimeDetail(input: string): string {
  return input.slice(-8192)
    .replace(/(?:postgres(?:ql)?|mysql|sqlite|https?):\/\/[^\s"'<>]+/gi, '[connection]')
    .replace(/(?:Bearer\s+|(?:token|password|authorization|api[_-]?key|secret|DATABASE_URL)\s*[:=]\s*)[^\s,;]+/gi, '[credential]')
    .replace(/[a-f0-9]{64}/gi, '[credential]')
    .replace(/\/(?:Users|home)\/[^/\s]+/g, '[user-home]')
    .replace(/[\r\n\x00-\x1f]/g, ' ').slice(-1200);
}

export function runtimeFailure(stderr: string, stage: string, code: number | null, signal: NodeJS.Signals | null): Error {
  const revision = stderr.match(/(?:Can't locate revision identified by|No such revision or branch) ['"]([a-zA-Z0-9_]+)['"]/);
  if (revision) return new Error(`The installed industry backend is older than this workspace database (migration ${revision[1]}). Install a compatible signed industry update. Your database was not changed.`);
  if (/No module named|ModuleNotFoundError|ImportError/.test(stderr)) return new Error('The installed industry backend is missing a required Python dependency. Reinstall a corrected signed industry package.');
  if (/Library not loaded|dlopen\(|image not found|symbol not found/.test(stderr)) return new Error('The installed industry backend is missing a native runtime dependency. Reinstall a corrected signed industry package.');
  if (/identity authority|Connection refused/i.test(stderr)) return new Error('The industry backend could not connect to the Suite identity authority.');
  const exit = signal ? `signal ${signal}` : code === null ? 'without an exit status' : `code ${code}`;
  return new Error(`Industry backend failed during ${stage} (${exit}). See the local runtime diagnostic log.`);
}

export function recordRuntimeDiagnostic(directory: string, stage: string, detail: string, code: number | null, signal: NodeJS.Signals | null): void {
  try {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const file = join(directory, 'runtime.jsonl');
    const line = JSON.stringify({ timestamp: new Date().toISOString(), stage, code, signal,
      detail: safeRuntimeDetail(detail) }) + '\n';
    let size = 0;
    try { size = statSync(file).size; } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    if (size + Buffer.byteLength(line) > MAX_LOG_BYTES) {
      rmSync(`${file}.1`, { force: true });
      if (size) renameSync(file, `${file}.1`);
    }
    appendFileSync(file, line, { encoding: 'utf8', mode: 0o600, flush: true });
  } catch {
    console.warn('[industry-runtime] local diagnostic log unavailable');
  }
}
