from pathlib import Path
import re
import sys

import psycopg

LOCAL_API = Path(__file__).parents[2] / 'services' / 'local-api'
sys.path.insert(0, str(LOCAL_API))

import app.main as main_module  # noqa: E402


EXPECTED_TABLES = {
    'companies', 'school_profiles', 'school_setup_progress', 'academic_years',
    'academic_terms', 'school_records', 'school_account_credentials',
    'password_recovery_requests', 'account_recovery_codes',
    'account_security_events', 'staff_id_sequences', 'school_fee_legacy_balances',
    'school_fee_payments', 'school_fee_payment_allocations',
    'school_fee_payment_reversals', 'school_fee_receipt_sequences',
    'school_fee_collection_authorities', 'school_fee_assignment_keys',
}
EXPECTED_MIGRATIONS = {
    '0001_school_cloud', '0002_account_recovery',
    '0003_school_profile_abbreviation', '0004_school_fee_ledger',
    '0005_workspace_identity',
}


class MigrationDatabase:
    def __init__(self, has_companies=False, applied=None):
        self.has_companies = has_companies
        self.applied = set(applied or ())
        self.executed_migrations = []

    def connect(self, _url, **_kwargs):
        return MigrationConnection(self)


class MigrationConnection:
    def __init__(self, database):
        self.database = database

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def cursor(self):
        return MigrationCursor(self.database)

    def commit(self):
        pass


class MigrationCursor:
    def __init__(self, database):
        self.database = database
        self.row = None

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def execute(self, query, params=None, prepare=None):
        statement = query.strip()
        if 'to_regclass' in statement:
            self.row = ('companies',) if self.database.has_companies else (None,)
        elif 'SELECT 1 FROM public.yenkasa_schema_migrations' in statement:
            self.row = (1,) if params[0] in self.database.applied else None
        elif 'INSERT INTO public.yenkasa_schema_migrations' in statement:
            self.database.applied.add(params[0])
        elif statement.startswith('SELECT table_name FROM information_schema.tables'):
            self.rows = [(name,) for name in EXPECTED_TABLES]
        elif statement.startswith('SELECT data_type, character_maximum_length, is_nullable'):
            self.row = ('character varying', 12, 'NO')
        elif prepare is False:
            self.database.executed_migrations.append(statement)

    def fetchone(self):
        return self.row

    def fetchall(self):
        return getattr(self, 'rows', [])


def test_standalone_migrations_define_all_eighteen_tables_and_fee_security():
    migration_dir = Path(__file__).parents[2] / 'services' / 'cloud-api' / 'industry_migrations' / 'school_management'
    migrations = sorted(migration_dir.glob('[0-9][0-9][0-9][0-9]_*.sql'))
    sql = '\n'.join(path.read_text(encoding='utf-8') for path in migrations)
    created_tables = set(re.findall(
        r'CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+(?:public\.)?([a-z_]+)',
        sql,
        re.IGNORECASE,
    ))
    assert created_tables == EXPECTED_TABLES
    fee_sql = (migration_dir / '0004_school_fee_ledger.sql').read_text(encoding='utf-8')
    assert 'CREATE INDEX IF NOT EXISTS' in fee_sql
    assert 'ENABLE ROW LEVEL SECURITY' in fee_sql
    assert 'WITH CHECK' in fee_sql
    assert 'ON CONFLICT (fee_record_id) DO NOTHING' in fee_sql
    identity_sql = (migration_dir / '0005_workspace_identity.sql').read_text(encoding='utf-8')
    assert 'ADD COLUMN IF NOT EXISTS workspace_id' in identity_sql
    assert 'SET workspace_id = id::text' in identity_sql
    assert 'CREATE UNIQUE INDEX IF NOT EXISTS uq_companies_workspace_id' in identity_sql
    abbreviation = (migration_dir / '0003_school_profile_abbreviation.sql').read_text(encoding='utf-8')
    assert 'ADD COLUMN IF NOT EXISTS school_abbreviation VARCHAR(12)' in abbreviation


def test_fresh_cloud_database_runs_all_sql_migrations(monkeypatch):
    database = MigrationDatabase()
    monkeypatch.setattr(psycopg, 'connect', database.connect)

    assert main_module.ensure_school_cloud_schema('postgresql://test') == 'initialized'
    assert database.applied == EXPECTED_MIGRATIONS
    assert len(database.executed_migrations) == 5


def test_partial_cloud_database_resumes_missing_migrations(monkeypatch):
    database = MigrationDatabase(has_companies=True, applied={'0001_school_cloud'})
    monkeypatch.setattr(psycopg, 'connect', database.connect)

    assert main_module.ensure_school_cloud_schema('postgresql://test') == 'upgraded'
    assert database.applied == EXPECTED_MIGRATIONS
    assert len(database.executed_migrations) == 4


def test_completed_cloud_migrations_are_not_replayed(monkeypatch):
    database = MigrationDatabase(has_companies=True, applied={
        *EXPECTED_MIGRATIONS,
    })
    monkeypatch.setattr(psycopg, 'connect', database.connect)

    assert main_module.ensure_school_cloud_schema('postgresql://test') == 'verified'
    assert database.executed_migrations == []
