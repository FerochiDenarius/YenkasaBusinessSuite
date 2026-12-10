import { build } from 'vite';
import react from '@vitejs/plugin-react';
import * as tar from 'tar';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const corePackage = JSON.parse(await readFile(join(root, 'apps/desktop/package.json'), 'utf8'));
const requestedIndustry = process.argv[2];
const outputArgument = process.argv[3];
const packages = {
  BUILDERS_STOCK_MANAGEMENT: {
    name: 'builders-stock', title: 'Builders Stock Management', description: 'Building materials inventory and sales management application.',
    source: 'apps/desktop/src/industries/builders-stock', migrationVersion: '0006_inventory_restructuring',
    localMigration: 'services/local-api/alembic/versions/0006_inventory_restructuring.py',
    cloudMigration: 'services/cloud-api/alembic/versions/0004_inventory_restructuring.py',
  },
  SCHOOL_MANAGEMENT: {
    name: 'school-management', title: 'School Management', description: 'School setup and education management application.',
    source: 'apps/desktop/src/industries/school-management', migrationVersion: '0008_school_management_setup',
    localMigration: 'services/local-api/alembic/versions/0008_school_management_setup.py',
    cloudMigration: 'services/cloud-api/alembic/versions/0006_school_management_setup.py',
  },
  BLOCK_FACTORY_MANUFACTURING: {
    name: 'block-factory', title: 'Block Factory Manufacturing', description: 'Block production and manufacturing management application.',
    source: 'apps/desktop/src/industries/block-factory', migrationVersion: '0007_manufacturing_engine',
    localMigration: 'services/local-api/alembic/versions/0007_manufacturing_engine.py',
    cloudMigration: 'services/cloud-api/alembic/versions/0005_manufacturing_engine.py',
  },
};
if (!packages[requestedIndustry]) throw new Error('Usage: node scripts/build_industry_package.mjs <BUILDERS_STOCK_MANAGEMENT|SCHOOL_MANAGEMENT|BLOCK_FACTORY_MANUFACTURING> [output-directory]');

const definition = packages[requestedIndustry];
const outputDirectory = resolve(root, outputArgument ?? 'apps/desktop/release/industry');
const stageRoot = join(outputDirectory, '.stage');
const packageRoot = join(stageRoot, definition.name);
const archivePath = join(outputDirectory, `${definition.name}-${corePackage.version}-all-all.tar.gz`);
await rm(stageRoot, { recursive: true, force: true });
await mkdir(outputDirectory, { recursive: true });
await mkdir(packageRoot, { recursive: true });

await build({
  configFile: false,
  root: join(root, definition.source),
  base: './',
  plugins: [react()],
  build: { outDir: packageRoot, emptyOutDir: true, sourcemap: false, assetsInlineLimit: 0 },
  logLevel: 'warn',
});

const descriptor = {
  schemaVersion: 1,
  industryId: requestedIndustry,
  packageName: definition.name,
  version: corePackage.version,
  minimumCoreVersion: corePackage.version,
  entryPoint: 'index.html',
  migrationVersion: definition.migrationVersion,
  backendEntryPoint: 'migrations/README.md',
  migrations: [
    { database: 'sqlite', path: 'migrations/local.sql.py' },
    { database: 'postgresql', path: 'migrations/cloud.sql.py' },
  ],
  dependencies: [],
};
await writeFile(join(packageRoot, 'industry-package.json'), `${JSON.stringify(descriptor, null, 2)}\n`, { mode: 0o644 });
const migrationDirectory = join(packageRoot, 'migrations');
await mkdir(migrationDirectory, { recursive: true });
await copyFile(join(root, definition.localMigration), join(migrationDirectory, 'local.sql.py'));
await copyFile(join(root, definition.cloudMigration), join(migrationDirectory, 'cloud.sql.py'));
await writeFile(join(migrationDirectory, 'README.md'), [
  `# ${definition.title} database migrations`,
  '',
  'The desktop core owns the local SQLite and cloud PostgreSQL migration runners.',
  'These industry-specific Alembic migrations are included with the signed industry package for version matching and deployment.',
  '',
  `Migration version: ${definition.migrationVersion}`,
  '',
].join('\n'));
const entry = await readFile(join(packageRoot, descriptor.entryPoint), 'utf8');
if (!entry.includes('type="module"')) throw new Error(`${definition.title} frontend entry point did not build.`);
await rm(archivePath, { force: true });
await tar.c({ file: archivePath, cwd: stageRoot, gzip: true, portable: true }, [definition.name]);
await rm(stageRoot, { recursive: true, force: true });
console.log(JSON.stringify({ industryId: requestedIndustry, title: definition.title, archivePath }));
