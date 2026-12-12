import hashlib
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
from uuid import uuid4

import pytest

from workspace_storage import discover_workspace, inspect_workspace, migrate_local_database


def test_rename_preserves_rows_in_wal_and_leaves_legacy_database_and_siblings(tmp_path):
    workspace = tmp_path / 'workspace'
    data = workspace / 'data'
    data.mkdir(parents=True)
    path = data / 'yenkasa-local.db'
    workspace_id = str(uuid4())
    salt = bytes(range(16))
    digest = hashlib.pbkdf2_hmac('sha256', b'fixture-password', salt, 210000)
    account_hash = f'pbkdf2_sha256$210000${salt.hex()}${digest.hex()}'
    for name in ('credentials.json', 'beverage-licensing.sqlite', 'telemetry-outbox.sqlite'):
        (data / name).write_text('preserved')
    with sqlite3.connect(path) as writer:
        writer.execute('PRAGMA journal_mode=WAL')
        writer.executescript("""
            CREATE TABLE companies(id INTEGER, workspace_id TEXT, industry_profile TEXT, trading_name TEXT);
            CREATE TABLE owners(username TEXT, email TEXT, password_hash TEXT);
            CREATE TABLE user_accounts(id TEXT);
            CREATE TABLE device_activations(installation_id TEXT);
            CREATE TABLE sync_outbox(id INTEGER);
        """)
        writer.execute('PRAGMA wal_checkpoint(TRUNCATE)')
        writer.execute("INSERT INTO companies VALUES (1, ?, 'BEVERAGE_WATER_MANUFACTURING', 'Fixture')", (workspace_id,))
        writer.execute("INSERT INTO owners VALUES ('owner', 'owner@example.test', ?)", (account_hash,))
        writer.execute("INSERT INTO user_accounts VALUES ('staff')")
        writer.execute("INSERT INTO device_activations VALUES ('installation')")
        writer.execute('INSERT INTO sync_outbox VALUES (77)')
        writer.commit()
        assert (data / 'yenkasa-local.db-wal').stat().st_size > 0
        with pytest.raises(ValueError, match='owner credentials'):
            migrate_local_database(data, path.name, 'chosen.db', 'owner', 'incorrect')
        assert not (data / 'chosen.db').exists()
        migrated = migrate_local_database(data, path.name, 'chosen.db', 'owner@example.test', 'fixture-password')
        assert migrated['recordCounts'] == {table: 1 for table in ('companies', 'owners', 'user_accounts', 'device_activations', 'sync_outbox')}
    assert path.is_file()
    for name in ('credentials.json', 'beverage-licensing.sqlite', 'telemetry-outbox.sqlite'):
        assert (data / name).read_text() == 'preserved'
    for copy in (data / 'chosen.db', Path(migrated['backupPath'])):
        with sqlite3.connect(copy) as check:
            assert check.execute('SELECT * FROM sync_outbox').fetchone() == (77,)
            assert check.execute('SELECT installation_id FROM device_activations').fetchone() == ('installation',)
            assert check.execute('SELECT password_hash FROM owners').fetchone() == (account_hash,)
    discovered = discover_workspace(workspace, 'chosen.db')
    assert discovered['workspaceId'] == workspace_id
    assert discovered['databaseName'] == 'chosen.db'
    assert inspect_workspace(workspace, 'chosen.db')['workspaceId'] == workspace_id
    with pytest.raises(ValueError, match='unused'):
        migrate_local_database(data, path.name, 'chosen.db', 'owner', 'fixture-password')


@pytest.mark.parametrize('industry', ['SCHOOL_MANAGEMENT', 'BUILDERS_STOCK_MANAGEMENT',
                                     'BLOCK_FACTORY_MANUFACTURING', 'BEVERAGE_WATER_MANUFACTURING'])
def test_explicit_create_uses_existing_schema_and_starts_empty(tmp_path, industry):
    script = Path(__file__).resolve().parents[1] / 'entrypoint.py'
    payload = dict(operation='create', directory=str(tmp_path / 'data'), name='my_workspace.db',
                   industry=industry, workspace=str(uuid4()))
    proc = subprocess.run([sys.executable, str(script), '--local-database-admin'], capture_output=True,
                          text=True, input=json.dumps(payload), check=True, timeout=25)
    result = json.loads(proc.stdout)
    assert result['ok'], proc.stdout
    assert result['recordCounts']['companies'] == result['recordCounts']['owners'] == 0
    assert (tmp_path / 'data' / 'my_workspace.db').is_file()
    assert not (tmp_path / 'data' / 'yenkasa-local.db').exists()
    second = subprocess.run([sys.executable, str(script), '--local-database-admin'], capture_output=True,
                            text=True, input=json.dumps(payload), check=True, timeout=25)
    assert json.loads(second.stdout)['ok'] is False


def test_desktop_startup_does_not_recreate_a_missing_selected_database(tmp_path):
    script = Path(__file__).resolve().parents[1] / 'entrypoint.py'
    proc = subprocess.run([sys.executable, str(script)], capture_output=True, text=True, timeout=15,
                          env={**os.environ, 'YENKASA_DATA_DIR': str(tmp_path), 'YENKASA_LOCAL_DATABASE_NAME': 'missing.db'})
    assert proc.returncode != 0
    assert not (tmp_path / 'missing.db').exists()


def test_desktop_startup_does_not_populate_an_unrelated_selected_file(tmp_path):
    script = Path(__file__).resolve().parents[1] / 'entrypoint.py'
    database = tmp_path / 'unrelated.db'
    with sqlite3.connect(database) as connection:
        connection.execute('CREATE TABLE external_records(id int)')
    original = database.read_bytes()
    proc = subprocess.run([sys.executable, str(script)], capture_output=True, text=True, timeout=15,
                          env={**os.environ, 'YENKASA_DATA_DIR': str(tmp_path), 'YENKASA_LOCAL_DATABASE_NAME': database.name})
    assert proc.returncode != 0
    assert database.read_bytes() == original
