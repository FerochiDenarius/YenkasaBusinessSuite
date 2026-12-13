"""Read and back up an existing workspace before the application imports its ORM."""
import json
import os
import re
import shutil
from contextlib import closing
from tempfile import mkstemp
from uuid import uuid4
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path


LEGACY_DATABASE_NAME = 'yenkasa-local.db'
INDUSTRIES = {'SCHOOL_MANAGEMENT', 'BUILDERS_STOCK_MANAGEMENT', 'BLOCK_FACTORY_MANUFACTURING',
              'BEVERAGE_WATER_MANUFACTURING'}


def database_file(directory, name=None, *, allow_legacy=False):
    name = name or LEGACY_DATABASE_NAME if allow_legacy else name
    if (not isinstance(name, str) or not re.fullmatch(r'[a-z0-9][a-z0-9_-]{0,62}\.(db|sqlite|sqlite3)', name, re.I)
            or re.match(r'(con|prn|aux|nul|com[1-9]|lpt[1-9])\.', name, re.I)
            or (name.lower() == LEGACY_DATABASE_NAME and not allow_legacy)):
        raise ValueError('Choose a valid local SQLite database filename.')
    path = Path(directory).resolve() / name
    if path.is_symlink() or (path.exists() and not path.is_file()):
        raise ValueError('Invalid local database location.')
    return path


def open_database(path, mode='ro'):
    return sqlite3.connect(path.as_uri() + '?mode=' + mode, uri=True, timeout=4)


def validate_desktop_database(database, expected_industry):
    """Refuse an empty, unrelated, or damaged file before startup can change it."""
    with closing(open_database(database)) as source:
        columns = {row[1] for row in source.execute('PRAGMA table_info(companies)')}
        if not {'id', 'registered_name'}.issubset(columns):
            raise ValueError('The saved database does not contain a Suite organization schema.')
        if expected_industry and 'industry_profile' in columns:
            industries = {row[0] for row in source.execute(
                'SELECT DISTINCT industry_profile FROM companies WHERE industry_profile IS NOT NULL')}
            if industries - {expected_industry}:
                raise ValueError('The saved database belongs to a different industry.')


def record_counts(connection):
    return {
        table: connection.execute('SELECT count(*) FROM "' + table.replace('"', '""') + '"').fetchone()[0]
        for (table,) in connection.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
    }


def verify_backup(path, expected=None):
    with closing(open_database(path)) as database:
        if database.execute('PRAGMA integrity_check').fetchall() != [('ok',)]:
            raise ValueError('Local database integrity check failed.')
        counts = record_counts(database)
        if expected is not None and counts != expected:
            raise ValueError('The verified record counts do not match.')
        return counts


def backup_database(database, target, expected=None):
    """Use SQLite's backup API so committed WAL pages are included."""
    descriptor = os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    os.close(descriptor)
    try:
        with closing(open_database(database)) as source, closing(open_database(target, 'rw')) as copy:
            source.backup(copy)
        counts = verify_backup(target, expected)
        with target.open('rb') as file:
            os.fsync(file.fileno())
        return counts
    except BaseException:
        target.unlink(missing_ok=True)
        raise


def inspect_workspace(directory: str, name=None) -> dict:
    database = database_file(Path(directory).resolve() / 'data', name, allow_legacy=True)
    if not database.is_file():
        return {'industryId': None, 'backupPath': None}
    with closing(open_database(database)) as source:
        columns = {row[1] for row in source.execute('PRAGMA table_info(companies)')}
        if not columns:
            return {'industryId': None, 'backupPath': None}
        industry_column = 'industry_profile' if 'industry_profile' in columns else "'BLOCK_FACTORY_MANUFACTURING'"
        identity_column = 'workspace_id' if 'workspace_id' in columns else 'NULL'
        records = source.execute(f'SELECT {industry_column}, {identity_column} FROM companies LIMIT 2').fetchall()
        if len(records) != 1:
            return {'industryId': None, 'backupPath': None}
        industry, identity = records[0]
        if industry not in INDUSTRIES:
            return {'industryId': None, 'backupPath': None}
    backup_dir = database.parent / 'backups'
    backup_dir.mkdir(exist_ok=True, mode=0o700)
    backup = backup_dir / f'workspace-registration-{uuid4().hex}.db'
    if backup_dir.is_symlink():
        raise ValueError('Invalid database backup location.')
    counts = backup_database(database, backup)
    try:
        # Validate the snapshot itself, not just the source inspected earlier.
        with closing(open_database(backup)) as copy:
            saved = copy.execute(f'SELECT {industry_column}, {identity_column}, id FROM companies LIMIT 2').fetchall()
        if len(saved) != 1 or saved[0][:2] != (industry, identity):
            raise ValueError('Organization changed while preparing the backup.')
        return {'industryId': industry, 'workspaceId': identity,
                'organizationId': str(saved[0][2]), 'backupPath': str(backup),
                'recordCounts': counts}
    except BaseException:
        backup.unlink(missing_ok=True)
        raise


def migrate_local_database(directory, old_name, new_name, username, password):
    from app.passwords import verify_password

    database = database_file(directory, old_name, allow_legacy=True)
    destination = database_file(directory, new_name)
    if database.name.lower() == destination.name.lower() or destination.exists():
        raise ValueError('Choose an unused local database name.')
    if any(Path(str(destination) + suffix).exists() for suffix in ('-wal', '-shm', '-journal')):
        raise ValueError('The destination has existing SQLite recovery files.')
    backup_dir = database.parent / 'backups'
    backup_dir.mkdir(mode=0o700, exist_ok=True)
    if backup_dir.is_symlink():
        raise ValueError('Invalid database backup location.')
    backup = backup_dir / f'workspace-rename-{uuid4().hex}.db'
    # Hold SQLite's writer lock while taking and copying the backup. The
    # desktop has already stopped both workspace processes.
    with closing(open_database(database, 'rw')) as lock:
        lock.execute('BEGIN IMMEDIATE')
        owners = lock.execute('SELECT username, email, password_hash FROM owners WHERE password_hash <> ?',
                              ('',)).fetchall()
        registered = lock.execute('SELECT EXISTS(SELECT 1 FROM companies)').fetchone()[0]
        if owners or registered:
            name = username.strip().lower()
            matches = [record for record in owners
                       if name and name in (str(record[0] or '').lower(), str(record[1] or '').lower())]
            if len(matches) != 1 or not verify_password(password, matches[0][2]):
                raise ValueError('Sign in with the existing workspace owner credentials to rename the database.')
        counts = backup_database(database, backup, record_counts(lock))
        descriptor, temporary_name = mkstemp(dir=database.parent, prefix='.rename-')
        temporary = Path(temporary_name)
        try:
            with os.fdopen(descriptor, 'wb') as target, backup.open('rb') as source:
                shutil.copyfileobj(source, target)
                target.flush()
                os.fsync(target.fileno())
            verify_backup(temporary, counts)
            # The final name becomes visible atomically and is never overwritten.
            os.link(temporary, destination)
        finally:
            temporary.unlink(missing_ok=True)
    return {'backupPath': str(backup), 'localDatabaseName': destination.name, 'recordCounts': counts}


def initialize_local_database(directory, name, industry, workspace):
    if industry not in INDUSTRIES or not re.fullmatch(r'[a-f0-9-]{36}', workspace):
        raise ValueError('Invalid new workspace identity.')
    database = database_file(directory, name)
    database.parent.mkdir(mode=0o700, parents=True, exist_ok=False)
    descriptor = os.open(database, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    os.close(descriptor)
    os.environ.update(YENKASA_DATA_DIR=str(database.parent), YENKASA_LOCAL_DATABASE_NAME=name,
                      YENKASA_WORKSPACE_ID=workspace, YENKASA_WORKSPACE_INDUSTRY=industry,
                      YENKASA_INITIALIZING_LOCAL_DB='1', YENKASA_SKIP_SCHEMA_CREATE='0')
    # Reuse the same model and compatibility migrations as normal startup.
    from app.main import engine, IndustrySelection, Session, now_iso
    try:
        with Session(engine) as session:
            session.add(IndustrySelection(industry_profile=industry, selected_at=now_iso()))
            session.commit()
    finally:
        engine.dispose()
    counts = verify_backup(database)
    if 'companies' not in counts or counts['companies'] != 0:
        raise ValueError('The new local database was not initialized safely.')
    return {'localDatabaseName': name, 'recordCounts': counts}


def discover_workspace(directory: str, name=None) -> dict:
    """Return workspace metadata without changing the database or its directory."""
    database = database_file(Path(directory).resolve() / 'data', name, allow_legacy=True)
    if not database.is_file():
        return {'available': False, 'compatible': False, 'reason': 'database_missing'}
    try:
        with sqlite3.connect(database.as_uri() + '?mode=ro', uri=True, timeout=2) as source:
            source.execute('PRAGMA query_only = ON')
            tables = {row[0] for row in source.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if 'companies' not in tables:
                return {'available': True, 'compatible': False, 'reason': 'organization_table_missing'}
            columns = {row[1] for row in source.execute('PRAGMA table_info(companies)')}
            identity_columns = {'id', 'workspace_id', 'industry_profile'}
            if not {'id', 'industry_profile'}.issubset(columns):
                return {'available': True, 'compatible': False, 'reason': 'workspace_identity_missing'}
            if 'user_accounts' not in tables:
                return {'available': True, 'compatible': False, 'reason': 'authentication_table_missing'}
            selected = [name for name in ('id', 'workspace_id', 'industry_profile', 'registered_name', 'trading_name', 'created_at') if name in columns]
            records = source.execute(f"SELECT {', '.join(selected)} FROM companies").fetchmany(2)
            if not records:
                return {'available': True, 'compatible': False, 'reason': 'organization_pending',
                        'databaseName': database.name}
            if len(records) != 1:
                return {'available': True, 'compatible': False, 'reason': 'organization_count_invalid'}
            company = dict(zip(selected, records[0]))
            known_industries = {
                'SCHOOL_MANAGEMENT', 'BUILDERS_STOCK_MANAGEMENT',
                'BLOCK_FACTORY_MANUFACTURING', 'BEVERAGE_WATER_MANUFACTURING',
            }
            industry = company.get('industry_profile')
            if industry not in known_industries:
                return {'available': True, 'compatible': False, 'reason': 'workspace_identity_invalid'}
            if not identity_columns.issubset(columns) or not company.get('workspace_id'):
                return {'available': True, 'compatible': False, 'reason': 'legacy_migration_required',
                        'industryId': industry, 'databaseName': database.name,
                        'organizationName': company.get('trading_name') or company.get('registered_name'),
                        'organizationId': str(company['id'])}
            counts = {}
            for table in ('user_accounts', 'sales_records', 'product_catalog_items', 'school_profiles'):
                if table in tables:
                    # Table names come from this fixed allowlist, never from user input.
                    counts[table] = int(source.execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0])
            created_at = company.get('created_at')
            return {
                'available': True,
                'compatible': True,
                'databaseName': database.name,
                'organizationId': str(company.get('id') or ''),
                'workspaceId': str(company.get('workspace_id')),
                'industryId': industry,
                'organizationName': str(company.get('trading_name') or company.get('registered_name') or '').strip() or None,
                'createdAt': str(created_at) if created_at else None,
                'schemaVersion': 'compatible' if {'companies', 'user_accounts'}.issubset(tables) else 'partial',
                'recordCounts': counts,
            }
    except (sqlite3.Error, OSError):
        return {'available': True, 'compatible': False, 'reason': 'database_read_failed'}


def discover_cloud_workspace(config: dict) -> dict:
    """Inspect an existing PostgreSQL database in a read-only transaction."""
    required = ('databaseHost', 'databasePort', 'databaseName', 'databaseUser', 'databasePassword')
    if any(not str(config.get(key, '')).strip() for key in required):
        return {'available': False, 'compatible': False, 'reason': 'credentials_unavailable'}
    try:
        import psycopg
        from psycopg.rows import dict_row

        with psycopg.connect(
            host=config['databaseHost'], port=int(config['databasePort']),
            dbname=config['databaseName'], user=config['databaseUser'],
            password=config['databasePassword'], sslmode='require',
            connect_timeout=8, options='-c default_transaction_read_only=on -c statement_timeout=5000',
            row_factory=dict_row,
        ) as connection:
            with connection.cursor() as cursor:
                cursor.execute('SELECT current_database() AS database_name')
                database_name = cursor.fetchone()['database_name']
                cursor.execute("""
                    SELECT table_name, column_name FROM information_schema.columns
                    WHERE table_schema = current_schema() AND table_name IN ('companies', 'user_accounts', 'school_account_credentials')
                """)
                columns: dict[str, set[str]] = {}
                for item in cursor.fetchall():
                    columns.setdefault(item['table_name'], set()).add(item['column_name'])
                if not ({'user_accounts', 'school_account_credentials'} & columns.keys()):
                    return {'available': True, 'compatible': False, 'databaseName': database_name, 'reason': 'authentication_table_missing'}
                company_columns = columns.get('companies', set())
                if not {'id', 'industry_profile'}.issubset(company_columns):
                    return {'available': True, 'compatible': False, 'databaseName': database_name, 'reason': 'workspace_identity_missing'}
                selected = [name for name in ('id', 'workspace_id', 'industry_profile', 'registered_name', 'trading_name', 'created_at') if name in company_columns]
                quoted_columns = ', '.join('"' + name + '"' for name in selected)
                cursor.execute(f'SELECT {quoted_columns} FROM companies LIMIT 2')
                records = cursor.fetchall()
                if len(records) != 1:
                    return {'available': True, 'compatible': False, 'databaseName': database_name, 'reason': 'organization_count_invalid'}
                company = records[0]
                industry = company.get('industry_profile')
                known_industries = {
                    'SCHOOL_MANAGEMENT', 'BUILDERS_STOCK_MANAGEMENT',
                    'BLOCK_FACTORY_MANUFACTURING', 'BEVERAGE_WATER_MANUFACTURING',
                }
                if industry in known_industries and not company.get('workspace_id'):
                    return {
                        'available': True, 'compatible': False,
                        'reason': 'legacy_migration_required',
                        'databaseName': database_name,
                        'organizationId': str(company['id']),
                        'industryId': industry,
                        'organizationName': str(company.get('trading_name') or company.get('registered_name') or '').strip() or None,
                        'createdAt': str(company['created_at']) if company.get('created_at') else None,
                    }
                if not company.get('workspace_id') or industry not in known_industries:
                    return {'available': True, 'compatible': False, 'databaseName': database_name, 'reason': 'workspace_identity_invalid'}
                association_status = None
                if industry == 'BEVERAGE_WATER_MANUFACTURING':
                    cursor.execute("SELECT to_regclass('beverage_cloud_associations') AS relation")
                    if cursor.fetchone()['relation'] is None:
                        association_status = 'not_provisioned'
                    else:
                        cursor.execute("""SELECT count(*) AS total,
                            count(*) FILTER (WHERE workspace_id = %s AND company_id = %s) AS matching
                            FROM beverage_cloud_associations""",
                            (str(company['workspace_id']), str(company['id'])))
                        association_counts = cursor.fetchone()
                        association_status = ('matching' if association_counts['matching'] > 0
                            and association_counts['matching'] == association_counts['total']
                            else 'empty' if association_counts['total'] == 0 else 'identity_mismatch')
                return {
                    'beverageAssociationStatus': association_status,
                    'available': True,
                    'compatible': association_status != 'identity_mismatch',
                    'databaseName': database_name,
                    'organizationId': str(company.get('id') or ''),
                    'workspaceId': str(company.get('workspace_id')),
                    'industryId': industry,
                    'organizationName': str(company.get('trading_name') or company.get('registered_name') or '').strip() or None,
                    'createdAt': str(company['created_at']) if company.get('created_at') else None,
                }
    except Exception as error:
        # Do not return connection details or exception strings; drivers can include host/user.
        return {'available': False, 'compatible': False, 'reason': 'cloud_unavailable', 'detail': error.__class__.__name__}


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == '--discover-workspace':
        print(json.dumps(discover_workspace(sys.argv[2])))
    elif len(sys.argv) == 2 and sys.argv[1] == '--discover-cloud':
        print(json.dumps(discover_cloud_workspace(json.load(sys.stdin))))
    else:
        print(json.dumps(inspect_workspace(sys.argv[1])))


def probe_local_launch(directory, name=None):
    """Classify a local database without opening it for writes or changing identity."""
    metadata = discover_workspace(directory, name)
    industry = metadata.get('industryId')
    identity = {key: metadata[key] for key in ('industryId', 'workspaceId', 'organizationId') if key in metadata}
    if metadata.get('reason') not in ('organization_pending', 'legacy_migration_required') and not metadata.get('compatible'):
        return {'state': 'invalid', **identity}
    database = database_file(Path(directory).resolve() / 'data', name, allow_legacy=True)
    try:
        with closing(open_database(database)) as source:
            source.execute('PRAGMA query_only = ON')
            tables = {row[0] for row in source.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if metadata.get('reason') == 'organization_pending':
                # A missing company row does not establish that there is no data.
                # Never start new organization setup over orphaned business records.
                operational = ('owners', 'user_accounts', 'branches', 'school_profiles',
                               'school_records', 'sales_records', 'product_catalog_items',
                               'stock_movements', 'customers', 'purchase_records',
                               'payment_records', 'receipt_records', 'device_activations',
                               'production_batches', 'sync_outbox')
                if any(source.execute(f'SELECT EXISTS(SELECT 1 FROM "{table}")').fetchone()[0]
                       for table in operational if table in tables):
                    return {'state': 'invalid', **identity}
                if 'industry_selections' in tables:
                    selections = source.execute('SELECT DISTINCT industry_profile FROM industry_selections').fetchall()
                    if len(selections) > 1 or (selections and selections[0][0] not in INDUSTRIES):
                        return {'state': 'invalid', **identity}
                    if selections:
                        identity['industryId'] = selections[0][0]
                return {'state': 'pending', **identity}
            return {'state': 'existing', **identity}
    except (sqlite3.Error, OSError, ValueError):
        return {'state': 'invalid', **identity}
