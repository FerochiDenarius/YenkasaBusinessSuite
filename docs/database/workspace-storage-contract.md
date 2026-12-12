# Database Configuration and workspace storage

## Workspace registry

Business Suite maintains `workspaces.json` at the desktop profile root. Registry schema version 1 now accepts several workspaces per industry. `activeId` identifies the selected workspace. Each entry has an immutable `id`, `industryId`, `directory`, and `createdAt`. The directory is relative to the profile and unique. New workspaces use `workspaces/<workspace UUID>`. Existing directories and registry IDs stay in place, including the historical `workspaces/<industry ID>` layout. A data migration can also record the last verified `backupPath`.

`localDatabaseName` is the selected SQLite filename inside `<workspace directory>/data/`. It is required for every new workspace. A legacy registry entry without that field resolves to `yenkasa-local.db`. The field accepts a filename ending in `.db`, `.sqlite` or `.sqlite3`. Database startup uses SQLite `mode=rw` for desktop workspaces, so a missing file is reported and never recreated. New local databases are created explicitly and initialized with the Suite's existing local schema.

The workspace directory contains the cloud configuration, application data, browser session storage, telemetry credential store, licensing cache, synchronization queues and industry service data. Renaming the database leaves the workspace directory and its sibling files in place. The independent Beverage runtime continues to own its service databases inside that directory. The desktop passes the selected Suite SQLite filename to the Suite authority only.

Discovery returns `localDatabaseName`, `cloudDatabaseName`, `registeredWorkspaceId` and a separate `workspaceId` when organization metadata is available. The latter is the existing organization's `companies.workspace_id`. An adopted existing database supplies that ID when present. If an older registered workspace already has a different registry ID, preserve both values and resolve the verified association separately. A filename, industry, directory or display name conveys no organization identity.

## PostgreSQL configuration

`cloud-database-config.json` is stored beside the workspace's data directory. Its fields are `projectUrl`, `projectRef`, `databaseHost`, `databasePort`, `databaseName`, `databaseUser` and `encryptedPassword`. The cloud name is independent of the local filename. Supabase project details are optional for a generic PostgreSQL server. Only the Electron main process decrypts the password. The selected configuration is resolved by workspace ID, not industry or database name. The existing cloud configuration format and credential encryption are retained.

The desktop's connection check is read-only. Its result includes `state`, `available`, `compatible` and the actual `databaseName` when connected. A populated, compatible database also returns its organization and workspace identities. States are `connection_failed`, `database_not_found`, `database_not_initialized`, `database_initialized`, `incompatible_database` and `ready_for_association`.

Create Database executes `CREATE DATABASE` only when the named database is absent. If the provider denies creation, the operator can supply an existing empty database. Initialization runs transactionally under an advisory lock after catalog inspection and a repeat of the emptiness check. It reuses the School standalone migrations or the shared Cloud API Alembic migrations for Builders Stock, Block Factory and Beverage. `public.yenkasa_database_profile` records which industry the database was prepared for. This is schema metadata, and does not associate the database with an organization. The operation never initializes an unrelated populated database or creates organization records. An administrator should dedicate an empty database to Suite initialization and avoid running unrelated DDL during that operation.

## Local filename migration

Use **Change Local Name** in Available Databases or Database Configuration. For an existing organization, the operation verifies the workspace owner's credentials against that SQLite database. The desktop stops the active workspace runtimes. The storage helper acquires a SQLite writer lock with a bounded wait, takes a consistent SQLite backup that includes committed WAL data, and verifies its integrity and per-table record counts. A verified copy is promoted under the new filename without overwriting an existing file. The original and backup are retained. The registry is updated only after the new file is verified. If restarting the backend fails, the previous registry entry is restored and the desktop reopens the previous file. Unreferenced files left by an interruption are never automatically selected or overwritten.

## Desktop interfaces

| IPC operation | Contract |
| --- | --- |
| `database:create-workspace` | Accepts an industry, chosen local filename and optional cloud credentials. Creates an empty workspace and returns its ID and whether it opened. |
| `database:rename-local` | Accepts a workspace ID, new local filename and owner credentials. Returns the chosen filename after backup, verification and registry update. |
| `workspace:open` | Accepts industry and optional workspace ID. Select a specific ID when there are several organizations. |
| `database:discover`, `database:use` | List and open the actual discovered workspace ID instead of resolving by industry. |
| `cloud:test-config` | Read-only connection and schema assessment. Optionally takes a target industry for the creation form. |
| `cloud:prepare-database` | Explicitly creates or initializes the cloud database for the active workspace's industry. |
| `cloud:save-config` | Rechecks compatibility before persisting encrypted connection details. Protects a populated target against an unrelated local workspace. |

The desktop invokes its trusted local helper for these operations. No public HTTP provisioning endpoints were added. The older Local API connection test remains for compatibility with existing callers. The desktop Database Configuration page and named workspace status checks use the read-only assessment.

## Integration handoff

The association and recovery implementation should use immutable registry, industry and organization identifiers and the verified cloud identity. It should reference the saved cloud configuration and selected local filename in the owning workspace. Association must verify that the databases belong to the same organization and store that identity separately from the schema profile. Initial synchronization, cloud recovery and industry service cloud replication are outside this storage change. The shared cloud schema for Beverage does not initialize Beverage's service databases in PostgreSQL or enable their synchronization.
