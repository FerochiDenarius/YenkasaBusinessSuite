"""Read and back up an existing workspace before the application imports its ORM."""
import json
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path


def inspect_workspace(directory: str) -> dict:
    database = Path(directory).resolve() / 'data' / 'yenkasa-local.db'
    if not database.exists():
        return {'industryId': None, 'backupPath': None}
    with sqlite3.connect(database.as_uri() + '?mode=ro', uri=True) as source:
        tables = {row[0] for row in source.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        industry = None
        if 'companies' in tables:
            columns = {row[1] for row in source.execute('PRAGMA table_info(companies)')}
            rows = source.execute('SELECT industry_profile FROM companies' if 'industry_profile' in columns else "SELECT 'BLOCK_FACTORY_MANUFACTURING' FROM companies").fetchall()
            industries = {row[0] or 'BLOCK_FACTORY_MANUFACTURING' for row in rows}
            if len(industries) > 1:
                raise ValueError('Database contains multiple industries; manual review required')
            industry = next(iter(industries), None)
        if not industry:
            return {'industryId': None, 'backupPath': None}
        backup_dir = database.parent / 'backups'
        backup_dir.mkdir(exist_ok=True)
        backup = backup_dir / ('workspace-registration-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ') + '.db')
        with sqlite3.connect(backup) as target:
            source.backup(target)
            if target.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
                raise ValueError('Workspace backup integrity check failed')
    return {'industryId': industry, 'backupPath': str(backup)}


def discover_workspace(directory: str) -> dict:
    """Return workspace metadata without changing the database or its directory."""
    database = Path(directory).resolve() / 'data' / 'yenkasa-local.db'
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
            if not identity_columns.issubset(columns):
                return {'available': True, 'compatible': False, 'reason': 'workspace_identity_missing'}
            if 'user_accounts' not in tables:
                return {'available': True, 'compatible': False, 'reason': 'authentication_table_missing'}
            selected = [name for name in ('id', 'workspace_id', 'industry_profile', 'registered_name', 'trading_name', 'created_at') if name in columns]
            records = source.execute(f"SELECT {', '.join(selected)} FROM companies").fetchmany(2)
            if len(records) != 1:
                return {'available': True, 'compatible': False, 'reason': 'organization_count_invalid'}
            company = dict(zip(selected, records[0]))
            known_industries = {
                'SCHOOL_MANAGEMENT', 'BUILDERS_STOCK_MANAGEMENT',
                'BLOCK_FACTORY_MANUFACTURING', 'BEVERAGE_WATER_MANUFACTURING',
            }
            industry = company.get('industry_profile')
            if not company.get('workspace_id') or industry not in known_industries:
                return {'available': True, 'compatible': False, 'reason': 'workspace_identity_invalid'}
            counts = {}
            for table in ('user_accounts', 'sales_records', 'product_catalog_items', 'school_profiles'):
                if table in tables:
                    # Table names come from this fixed allowlist, never from user input.
                    counts[table] = int(source.execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0])
            created_at = company.get('created_at')
            return {
                'available': True,
                'compatible': True,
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
                    WHERE table_schema = current_schema() AND table_name IN ('companies', 'user_accounts')
                """)
                columns: dict[str, set[str]] = {}
                for item in cursor.fetchall():
                    columns.setdefault(item['table_name'], set()).add(item['column_name'])
                if 'user_accounts' not in columns:
                    return {'available': True, 'compatible': False, 'databaseName': database_name, 'reason': 'authentication_table_missing'}
                company_columns = columns.get('companies', set())
                if not {'id', 'workspace_id', 'industry_profile'}.issubset(company_columns):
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
                if not company.get('workspace_id') or industry not in known_industries:
                    return {'available': True, 'compatible': False, 'databaseName': database_name, 'reason': 'workspace_identity_invalid'}
                return {
                    'available': True,
                    'compatible': True,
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
