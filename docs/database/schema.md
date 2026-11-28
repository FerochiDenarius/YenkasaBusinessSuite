# Database foundation

The local service currently owns the SQLite `companies` table through SQLAlchemy and Alembic. The cloud service defines the initial `companies` and `branches` model boundary without connecting to or provisioning PostgreSQL in Phase 0.

Future business tables must carry `company_id` and, where branch-scoped, `branch_id`. Synchronization records should additionally carry an idempotency key, origin device, operation timestamp, and conflict status.

School Management setup records are company-scoped in `school_profiles` and `school_setup_progress`. The profile logo is stored in the local database as validated PNG/JPEG/WebP data and is emitted through the existing durable outbox for the central school setup schema; student, guardian, fee and examination records are not part of this phase.
# Industry selection and distribution

Local SQLite stores a first-run selection in `industry_selections` before the organization setup flow. It is unique per installation and does not migrate or delete manufacturing/school records. The organization `industry_profile` remains authoritative after registration.

The central PostgreSQL/Supabase registry migration `0007_industry_package_registry` creates `industry_packages`, `industry_package_versions`, `organization_industries`, `industry_licenses` and `device_package_installations`. Package binaries stay in GitHub Releases. License keys are represented only by hashes. RLS is enabled on the tables; the cloud API uses its backend-only database connection. The migration has not yet been applied to a live Supabase project.
