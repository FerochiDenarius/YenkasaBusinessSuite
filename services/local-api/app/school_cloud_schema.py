from contextlib import nullcontext
from pathlib import Path
import re
import sys


def without_missing_roles(migration: str, roles: set[str]) -> str:
    """Keep RLS enabled without creating provider roles or granting extra access."""
    def rewrite(match):
        statement = match.group()
        if statement.upper().startswith('CREATE POLICY'):
            return statement if 'authenticated' in roles else ''
        verb = ' FROM ' if statement.upper().startswith('REVOKE') else ' TO '
        body, _, recipients = statement[:-1].rpartition(verb)
        if not body:
            return statement
        allowed = [name.strip() for name in recipients.split(',') if name.strip() in roles | {'PUBLIC'}]
        return body + verb + ', '.join(allowed) + ';' if allowed else ''
    # Dollar-quoted PL/pgSQL bodies may contain words such as REVOKE inside
    # dynamic SQL strings. Rewriting those fragments corrupts the function.
    pieces = re.split(r'(\$\$.*?\$\$)', migration, flags=re.DOTALL)
    return ''.join(
        piece if index % 2 else re.sub(r'(?:CREATE POLICY|GRANT|REVOKE)\b[^;]*;', rewrite, piece)
        for index, piece in enumerate(pieces)
    )


def ensure_school_cloud_schema(database_url: str, *, existing_connection=None, support_plain_postgres=False) -> str:
    """Apply pending, transactional School cloud SQL migrations."""
    import psycopg

    connect_url = database_url.replace('postgresql+psycopg://', 'postgresql://', 1)
    bundle_root = Path(getattr(sys, '_MEIPASS', Path(__file__).resolve().parents[2]))
    migration_dir = bundle_root / 'cloud-api' / 'industry_migrations' / 'school_management'
    migrations = sorted(migration_dir.glob('[0-9][0-9][0-9][0-9]_*.sql'))
    if not migrations:
        raise RuntimeError('The School Management cloud migrations are missing.')

    context = nullcontext(existing_connection) if existing_connection is not None else psycopg.connect(connect_url, connect_timeout=10)
    with context as connection:
        with connection.cursor() as cursor:
            cursor.execute("SET LOCAL lock_timeout = '5s'")
            cursor.execute("SET LOCAL statement_timeout = '30s'")
            cursor.execute("SELECT pg_advisory_xact_lock(hashtext('yenkasa-school-schema-migrations'))")
            cursor.execute("SELECT to_regclass('public.companies') IS NOT NULL")
            had_school_schema = bool(cursor.fetchone()[0])
            cursor.execute(
                """CREATE TABLE IF NOT EXISTS public.yenkasa_schema_migrations (
                       migration_id VARCHAR(120) PRIMARY KEY,
                       applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
                   )"""
            )
            roles = {'anon', 'authenticated', 'service_role'}
            if support_plain_postgres:
                cursor.execute("SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')")
                roles = {row[0] for row in cursor.fetchall()}
            readonly_roles = ', '.join(['PUBLIC', *sorted(roles & {'anon', 'authenticated'})])
            cursor.execute('REVOKE ALL ON public.yenkasa_schema_migrations FROM ' + readonly_roles)
            # Custom PostgreSQL databases in a Supabase project may not have
            # the Supabase Auth schema. Keep RLS enabled and deny JWT-based
            # access there; the trusted direct database connection is unchanged.
            cursor.execute("SELECT to_regprocedure('auth.jwt()') IS NOT NULL")
            has_auth_jwt = bool(cursor.fetchone()[0])
            applied_count = 0
            for migration_path in migrations:
                migration_id = migration_path.stem
                cursor.execute(
                    'SELECT 1 FROM public.yenkasa_schema_migrations WHERE migration_id=%s',
                    (migration_id,),
                )
                if cursor.fetchone():
                    continue
                migration_sql = migration_path.read_text(encoding='utf-8')
                if not has_auth_jwt:
                    migration_sql = migration_sql.replace(
                        "company_id::text = COALESCE(auth.jwt() -> 'app_metadata' ->> 'company_id', '')",
                        "FALSE",
                    )
                if support_plain_postgres and roles != {'anon', 'authenticated', 'service_role'}:
                    migration_sql = without_missing_roles(migration_sql, roles)
                cursor.execute(migration_sql, prepare=False)
                cursor.execute(
                    'INSERT INTO public.yenkasa_schema_migrations (migration_id) VALUES (%s)',
                    (migration_id,),
                )
                applied_count += 1

            required_tables = {
                'companies', 'school_profiles', 'school_setup_progress',
                'academic_years', 'academic_terms', 'school_records',
                'school_account_credentials', 'password_recovery_requests',
                'school_user_accounts',
                'account_recovery_codes', 'account_security_events',
                'staff_id_sequences', 'school_fee_legacy_balances',
                'school_fee_payments', 'school_fee_payment_allocations',
                'school_fee_payment_reversals', 'school_fee_receipt_sequences',
                'school_fee_collection_authorities', 'school_fee_assignment_keys',
            }
            cursor.execute(
                """SELECT table_name FROM information_schema.tables
                   WHERE table_schema='public' AND table_type='BASE TABLE'"""
            )
            final_tables = {row[0] for row in cursor.fetchall()}
            missing_tables = sorted(required_tables - final_tables)
            if missing_tables:
                raise RuntimeError(
                    f'The School Management cloud schema is incomplete: {", ".join(missing_tables)}'
                )
            cursor.execute(
                """SELECT data_type, character_maximum_length, is_nullable
                   FROM information_schema.columns
                   WHERE table_schema='public' AND table_name='school_profiles'
                     AND column_name='school_abbreviation'"""
            )
            if cursor.fetchone() != ('character varying', 12, 'NO'):
                raise RuntimeError('The cloud school_abbreviation column has an incompatible definition.')
        if existing_connection is None:
            connection.commit()
    if not had_school_schema:
        return 'initialized'
    return 'upgraded' if applied_count else 'verified'

