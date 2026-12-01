import importlib.util
import sqlite3
from pathlib import Path

spec = importlib.util.spec_from_file_location('workspace_storage', Path(__file__).parents[2] / 'services/local-api/workspace_storage.py')
storage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(storage)


def test_workspace_backup_includes_committed_wal_and_preserves_source(tmp_path):
    (tmp_path / 'data').mkdir()
    database = tmp_path / 'data/yenkasa-local.db'
    with sqlite3.connect(database) as source:
        source.execute('PRAGMA journal_mode=WAL')
        source.execute('CREATE TABLE companies (id INTEGER PRIMARY KEY, industry_profile TEXT)')
        source.execute("INSERT INTO companies VALUES (1, 'BLOCK_FACTORY_MANUFACTURING')")
        source.commit()
        result = storage.inspect_workspace(str(tmp_path))
        assert result['industryId'] == 'BLOCK_FACTORY_MANUFACTURING'
        with sqlite3.connect(result['backupPath']) as backup:
            assert backup.execute('SELECT * FROM companies').fetchall() == source.execute('SELECT * FROM companies').fetchall()
            assert backup.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'


def test_legacy_database_without_industry_column_is_adopted_as_block_factory(tmp_path):
    (tmp_path / 'data').mkdir()
    with sqlite3.connect(tmp_path / 'data/yenkasa-local.db') as db:
        db.execute('CREATE TABLE companies (id INTEGER PRIMARY KEY)')
        db.execute('INSERT INTO companies VALUES (1)')
    assert storage.inspect_workspace(str(tmp_path))['industryId'] == 'BLOCK_FACTORY_MANUFACTURING'


def test_empty_workspace_does_not_create_organization_or_backup(tmp_path):
    assert storage.inspect_workspace(str(tmp_path)) == {'industryId': None, 'backupPath': None}
