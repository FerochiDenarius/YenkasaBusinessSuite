/** Direct local workspace selection. PostgreSQL connection success must never
 * decide whether an existing organization is a fresh installation. */
export type LocalLaunchCandidate = {
  directory: string;
  state: 'existing' | 'pending' | 'invalid';
  registeredId?: string;
};

export function selectLocalLaunchCandidate<T extends LocalLaunchCandidate>(candidates: T[]): T | undefined {
  // An unreadable or ambiguous database is not evidence of a fresh install.
  if (candidates.some(candidate => candidate.state === 'invalid')) {
    throw new Error('An existing local database could not be verified. No new database was created.');
  }
  const existing = candidates.filter(candidate => candidate.state === 'existing');
  if (existing.length === 1) return existing[0];
  if (existing.length > 1) {
    throw new Error('Multiple local organizations have existing records for this industry. No database was changed.');
  }
  if (candidates.length > 1) {
    throw new Error('Multiple unfinished local workspaces exist for this industry. No new database was created.');
  }
  return candidates[0];
}
