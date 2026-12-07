import { mkdirSync, readFileSync, writeFileSync, renameSync, statSync, truncateSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const stages = new Set('startup check_manifest check_feed download locate_installer reconfirm_manifest verify_installer_hashes backend_shutdown installer_handoff backend_recovery restart_health'.split(' '));
const events = new Set('updater_initialized stage_started no_update update_available check_failed library_download_completed installer_hashes_verified handoff_requested installation_failed backend_recovered backend_recovery_failed restart_confirmed update_successful interrupted'.split(' '));
const codes = new Set('UNKNOWN NETWORK HTTP_ERROR SIGNATURE_INVALID HASH_MISMATCH DISK_SPACE ACCESS_DENIED BACKEND_FAILURE HANDOFF_FAILURE HEALTH_FAILURE INVALID_METADATA'.split(' '));
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const version = /^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$/;
const maxAge = 89 * 86400000;
export type UpdateReport = {
  event_id: string; attempt_id: string; current_version: string; target_version: string | null;
  stage: string; event: string; error_code: string | null; occurred_at: string;
};
function sanitize(row: UpdateReport): UpdateReport | null {
  if (!row || typeof row.event_id !== 'string' || !uuid.test(row.event_id) ||
      typeof row.attempt_id !== 'string' || !uuid.test(row.attempt_id) ||
      typeof row.current_version !== 'string' || !version.test(row.current_version) ||
      (row.target_version !== null && (typeof row.target_version !== 'string' || !version.test(row.target_version))) ||
      !stages.has(row.stage) || !events.has(row.event) ||
      (row.error_code !== null && !codes.has(row.error_code)) ||
      typeof row.occurred_at !== 'string' || !Number.isFinite(Date.parse(row.occurred_at)) ||
      Date.parse(row.occurred_at) < Date.now() - maxAge || Date.parse(row.occurred_at) > Date.now() + 86400000) return null;
  return { event_id: row.event_id, attempt_id: row.attempt_id, current_version: row.current_version,
    target_version: row.target_version, stage: row.stage, event: row.event, error_code: row.error_code,
    occurred_at: new Date(row.occurred_at).toISOString() };
}

export function createUpdateReportQueue(directory: string) {
  const file = join(directory, 'remote-events.json');
  const limit = 500;
  const maxBytes = 1024 * 1024;
  const archive = file + '.corrupt';
  function read(): UpdateReport[] {
    let size: number;
    let contents: string | undefined;
    try {
      size = statSync(file).size;
      if (size <= maxBytes) contents = readFileSync(file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }

    let rows: unknown;
    if (contents !== undefined) {
      try { rows = JSON.parse(contents); } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }
    if (Array.isArray(rows)) {
      return rows.map(sanitize).filter((row): row is UpdateReport => row !== null).slice(-limit);
    }

    // Keep the most recent corrupt snapshot and bound disk use even for an oversized file.
    renameSync(file, archive);
    if (size > maxBytes) truncateSync(archive, maxBytes);
    return [];
  }
  function save(rows: UpdateReport[]) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    writeFileSync(file + '.tmp', JSON.stringify(rows), { encoding: 'utf8', mode: 0o600, flush: true });
    renameSync(file + '.tmp', file);
  }
  return {
    enqueue(input: Omit<UpdateReport, 'event_id' | 'occurred_at'>): boolean {
      const row = sanitize({ ...input, event_id: randomUUID(), occurred_at: new Date().toISOString() });
      if (!row) return false;
      const rows = read();
      rows.push(row);
      save(rows.slice(-limit));
      return true;
    },
    peek(): UpdateReport[] { return read().slice(0, 20); },
    acknowledge(ids: readonly string[]) {
      const accepted = new Set(ids);
      save(read().filter(row => !accepted.has(row.event_id)));
    },
  };
}
