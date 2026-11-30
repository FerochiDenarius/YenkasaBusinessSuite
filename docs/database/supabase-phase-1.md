# Supabase PostgreSQL — Phase 1

## Connection boundary

The Electron renderer never receives a PostgreSQL URL, database password,
service-role key or Supabase secret. The desktop app continues to use the
loopback FastAPI service and its branch-local SQLite database for offline work.
The cloud FastAPI service in `services/cloud-api` is the only component that
opens the central Supabase PostgreSQL connection.

The School Management database is configured per environment. Set its Supabase
project URL and reference from the `yk_school_management` project; never reuse
the previous shared-project values for this database.

Set `DATABASE_URL` in an untracked backend-only `.env` file. Use the Supabase
Session Pooler URI from Dashboard → Connect → PostgreSQL → URI with
`sslmode=require` and port `5432`. Set `SUPABASE_URL`,
`SUPABASE_PROJECT_REF`, and `SUPABASE_PUBLISHABLE_KEY` from the same project for
safe project identification and API checks. The publishable key is not a
PostgreSQL password and cannot replace the backend-only connection URI used by
Alembic and the current outbox synchronizer. `CLOUD_DATABASE_URL` remains an
accepted compatibility alias.

## Migration

The versioned migration is:

The current cloud migration chain includes the shared core tables required by
the application plus School Management tables. The School Management tables
receive fail-closed company-scoped Supabase RLS policies in
`services/cloud-api/alembic/versions/0010_school_tenant_rls.py`.

It covers companies, owners, branches, roles, role permissions, user accounts,
permission overrides, device activation, products, stock movements, suppliers,
customers, purchases, sales/invoices, payments, receipts, material releases,
document templates, audit logs and the synchronization outbox. Company and
branch scope is present on every branch-owned record. Unique constraints protect
branch document numbers and idempotency keys.

Apply it only after `DATABASE_URL` is configured:

```sh
cd services/cloud-api
python -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m alembic -c alembic.ini upgrade head
```

## Validation

Run:

```sh
.venv/bin/python ../../scripts/validate_supabase.py
```

The validation records use the explicit `validation-cloud-*` identifiers and
are retained for inspection. Phase 1 does not run automatic SQLite-to-cloud
synchronization. That is intentionally deferred until the outbox contract,
conflict policy and retry behavior are tested in Phase 2.

## Installer behavior

JavaScript/React dependencies are included in the npm lockfile and bundled by
the Electron renderer build. The Python local API must also be packaged as the
installer's `resources/local-api` executable; the existing Electron main process
already looks for that packaged service. A production installer build should
therefore build the local API executable (for example with PyInstaller) and
include it as an Electron resource. Supabase credentials must remain on the
backend deployment, never inside that renderer or installer.
