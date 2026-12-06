# Cloud Database Maintenance

The desktop Cloud Database Configuration flow applies the ordered SQL migrations
in `services/cloud-api/industry_migrations/school_management` before saving a
connection and before School cloud synchronization. The migration runner uses a
transaction-scoped advisory lock and records completed migration IDs in
`public.yenkasa_schema_migrations`; a failed migration rolls back and remains
eligible for retry. Local records and pending synchronization operations are
not deleted or marked successful by a schema failure.

The migrations establish the 18 School Management tables:

- `0001_school_cloud.sql`: six core organization, profile, setup, academic and
  record tables.
- `0002_account_recovery.sql`: four account security and recovery tables.
- `0003_school_profile_abbreviation.sql`: additive `VARCHAR(12) NOT NULL
  DEFAULT ''` upgrade for existing school profiles.
- `0004_school_fee_ledger.sql`: the staff ID sequence and seven School Fees
  ledger tables, with their constraints, indexes, grants and tenant policies.

The migrations use additive/idempotent DDL and preserve existing records.
Migration errors are reported in the existing configuration UI; retry after
the database role or schema issue is corrected. No `.env` file or manual SQL
step is required by the installed application.

For authorized, one-off database maintenance, use a direct PostgreSQL
connection with `psycopg` 3 and SSL. Prompt for passwords with Python's
`getpass`, confirm `SELECT current_database()` is the intended database before
DDL, and use the smallest authoritative migration. Never hard-code or log
passwords, place credentials in `.env` files, or run validation against a
customer database.

The historical `school_abbreviation` repair is safe to repeat:

```sql
ALTER TABLE public.school_profiles
  ADD COLUMN IF NOT EXISTS school_abbreviation VARCHAR(12) NOT NULL DEFAULT '';
```

Verify it through `information_schema.columns` and expect a character-varying
column of length 12 with `is_nullable = 'NO'`.
