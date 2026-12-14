const revisions = [
  '0001_events', '0002_delivery', '0003_inventory_catalog',
  '0004_catalog_sync', '0005_inventory_cost', '0006_cloud_delivery',
];

/** Preflight only. Alembic remains the sole migration owner inside the signed Beverage runtime. */
export function assertBeverageMigrationCompatible(packageRevision: string, databaseRevisions: readonly string[]): void {
  const available = revisions.indexOf(packageRevision);
  if (available < 0) throw new Error('Installed Beverage package has an unrecognized migration version. Install a compatible signed industry update.');
  for (const revision of databaseRevisions) {
    const required = revisions.indexOf(revision);
    if (required < 0) throw new Error('The existing Beverage database uses an unrecognized migration. It was not changed.');
    if (required > available) {
      throw new Error(`The installed Beverage backend is older than this workspace database (migration ${revision}). Install a compatible signed industry update. Your database was not changed.`);
    }
  }
}
