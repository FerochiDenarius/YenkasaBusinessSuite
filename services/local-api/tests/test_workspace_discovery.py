import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from workspace_storage import discover_cloud_workspace, discover_workspace


def create_workspace(tmp_path: Path, *, industry: str = 'BUILDERS_STOCK_MANAGEMENT') -> Path:
    database = tmp_path / 'data' / 'yenkasa-local.db'
    database.parent.mkdir(parents=True)
    with sqlite3.connect(database) as connection:
        connection.execute('''CREATE TABLE companies (
            id TEXT PRIMARY KEY, workspace_id TEXT UNIQUE, industry_profile TEXT,
            registered_name TEXT, trading_name TEXT, created_at TEXT
        )''')
        connection.execute('''INSERT INTO companies VALUES
            ('org-1', 'workspace-1', ?, 'Yenkasa Builders Stock Ltd', 'Yenkasa Builders Stock', '2026-12-10T10:00:00Z')''', (industry,))
        connection.execute('CREATE TABLE user_accounts (id TEXT PRIMARY KEY)')
        connection.execute("INSERT INTO user_accounts VALUES ('user-1')")
    return database


def test_discovery_reads_organization_metadata_without_writing(tmp_path):
    database = create_workspace(tmp_path)
    before = database.read_bytes()

    result = discover_workspace(str(tmp_path))

    assert result['available'] is True
    assert result['compatible'] is True
    assert result['workspaceId'] == 'workspace-1'
    assert result['industryId'] == 'BUILDERS_STOCK_MANAGEMENT'
    assert result['organizationName'] == 'Yenkasa Builders Stock'
    assert result['recordCounts']['user_accounts'] == 1
    assert database.read_bytes() == before


def test_discovery_does_not_guess_industry_for_legacy_company(tmp_path):
    database = create_workspace(tmp_path)
    with sqlite3.connect(database) as connection:
        connection.execute('UPDATE companies SET industry_profile = NULL')

    result = discover_workspace(str(tmp_path))

    assert result['compatible'] is False
    assert result['reason'] == 'workspace_identity_invalid'


def test_discovery_marks_multiple_organizations_incompatible(tmp_path):
    database = create_workspace(tmp_path)
    with sqlite3.connect(database) as connection:
        connection.execute("INSERT INTO companies VALUES ('org-2', 'workspace-2', 'BUILDERS_STOCK_MANAGEMENT', 'Other', 'Other', NULL)")

    result = discover_workspace(str(tmp_path))

    assert result['compatible'] is False
    assert result['reason'] == 'organization_count_invalid'


def test_cloud_discovery_requires_credentials_without_attempting_connection():
    result = discover_cloud_workspace({'databaseName': 'yk_beverages'})

    assert result == {'available': False, 'compatible': False, 'reason': 'credentials_unavailable'}


def test_legacy_recovery_snapshot_preserves_records(tmp_path):
    from workspace_storage import inspect_workspace, verify_backup

    database = create_workspace(tmp_path)
    with sqlite3.connect(database) as connection:
        connection.execute('UPDATE companies SET workspace_id = NULL')
        connection.execute('CREATE TABLE sales_records (id INTEGER PRIMARY KEY, amount INTEGER)')
        connection.execute('INSERT INTO sales_records VALUES (1, 250)')
    before = database.read_bytes()
    discovered = discover_workspace(str(tmp_path))
    assert discovered['reason'] == 'legacy_migration_required'
    assert discovered['organizationId'] == 'org-1'
    snapshot = inspect_workspace(str(tmp_path))
    assert snapshot['organizationId'] == discovered['organizationId']
    assert snapshot['industryId'] == discovered['industryId']
    assert snapshot['workspaceId'] is None
    backup = Path(snapshot['backupPath'])
    assert verify_backup(backup) == snapshot['recordCounts']
    with sqlite3.connect(backup) as connection:
        assert connection.execute('SELECT amount FROM sales_records').fetchall() == [(250,)]
        assert connection.execute('SELECT id FROM user_accounts').fetchall() == [('user-1',)]
    assert database.read_bytes() == before


def test_legacy_recovery_refuses_multiple_organizations(tmp_path):
    from workspace_storage import inspect_workspace

    database = create_workspace(tmp_path)
    with sqlite3.connect(database) as connection:
        connection.execute("INSERT INTO companies VALUES ('org-2', NULL, 'BUILDERS_STOCK_MANAGEMENT', 'Other', NULL, NULL)")
    assert inspect_workspace(str(tmp_path))['backupPath'] is None
