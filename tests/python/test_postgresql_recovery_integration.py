"""Opt-in real PostgreSQL integration test; never connects to saved customer data."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from uuid import uuid4

import pytest

sys.path.insert(0, str(Path(__file__).parents[2] / 'services' / 'local-api'))

from app.cloud_backup import create_cloud_archive, verify_archive_in_disposable_cluster
from app.workspace_recovery import WorkspaceIdentity, WorkspaceMismatch, reconcile_legacy_school_cloud_identity


@pytest.mark.skipif(not os.environ.get('YENKASA_TEST_POSTGRESQL_BIN'), reason='Explicit disposable PostgreSQL test runtime required')
def test_real_archive_restore_reconciliation_and_rollback(tmp_path):
    import psycopg
    bin_dir = Path(os.environ['YENKASA_TEST_POSTGRESQL_BIN']).resolve(strict=True)
    tools = {key: bin_dir / key for key in ('pg_dump', 'pg_restore', 'initdb', 'postgres', 'pg_ctl')}
    env = {k: v for k, v in os.environ.items() if not k.startswith('PG')}

    def run(*args):
        subprocess.run([str(a) for a in args], env=env, check=True, timeout=120,
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE)

    with tempfile.TemporaryDirectory(prefix='ykpg-test-', dir='/tmp') as work:
        data = Path(work) / 'data'
        socket = Path(work) / 's'
        socket.mkdir(mode=0o700)
        run(tools['initdb'], '-D', data, '-U', 'yk_test', '--auth=trust', '--no-sync')
        with (data / 'postgresql.conf').open('a', encoding='utf-8') as config:
            config.write("\nlisten_addresses = ''\nunix_socket_directories = '" +
                         str(socket).replace("'", "''") + "'\nunix_socket_permissions = 0700\n")
        try:
            run(tools['pg_ctl'], '-D', data, '-p', tools['postgres'], '-w', '-l', Path(work) / 'server.log', 'start')
            with psycopg.connect(host=str(socket), dbname='postgres', user='yk_test') as connection:
                connection.execute('CREATE TABLE companies (id varchar(36) PRIMARY KEY, workspace_id varchar(36) UNIQUE, industry_profile text)')
                connection.execute("INSERT INTO companies VALUES ('1', '1', 'SCHOOL_MANAGEMENT')")
                connection.execute('CREATE TABLE school_account_credentials (company_id varchar(36), account_type text, account_id text, password_hash text, active boolean)')
                connection.execute("INSERT INTO school_account_credentials VALUES ('1', 'OWNER', '1', 'fixture-hash', true)")
                connection.execute('CREATE TABLE school_records (id integer PRIMARY KEY, content text)')
                connection.execute("INSERT INTO school_records SELECT n, 'fixture' FROM generate_series(1,35) n")
                migration = Path(__file__).parents[2] / 'services/cloud-api/industry_migrations/school_management/0006_workspace_manifest.sql'
                connection.execute(migration.read_text(encoding='utf-8'))
                connection.commit()
                archive = create_cloud_archive(pg_dump=tools['pg_dump'], pg_restore=tools['pg_restore'],
                                               directory=tmp_path, host=str(socket), port=5432,
                                               database='postgres', username='yk_test', password='fixture-only')
                restore_tools = {k: tools[k] for k in ('initdb', 'postgres', 'pg_ctl', 'pg_restore')}
                with pytest.raises(RuntimeError, match='record count'):
                    verify_archive_in_disposable_cluster(archive, **restore_tools,
                        expected_school_identity=('1', '1', 'SCHOOL_MANAGEMENT'),
                        expected_school_records=36)
                verify_archive_in_disposable_cluster(archive, **restore_tools,
                    expected_school_identity=('1', '1', 'SCHOOL_MANAGEMENT'),
                    expected_school_records=35)
                local = WorkspaceIdentity('1', str(uuid4()), 'SCHOOL_MANAGEMENT')
                def reconcile(backup):
                    return reconcile_legacy_school_cloud_identity(connection, local, 1, 'fixture-hash', 'fixture-project', 'postgres', backup)
                with pytest.raises(WorkspaceMismatch):
                    reconcile(lambda evidence: {})
                assert connection.execute('SELECT workspace_id FROM companies').fetchone() == ('1',)
                connection.rollback()
                with pytest.raises(WorkspaceMismatch, match='owner evidence'):
                    reconcile_legacy_school_cloud_identity(connection, local, 1, 'wrong-hash',
                                                           'fixture-project', 'postgres', lambda evidence: evidence)
                assert reconcile(lambda evidence: evidence) == local.workspace_id
                assert connection.execute('SELECT workspace_id FROM companies').fetchone() == (local.workspace_id,)
                assert connection.execute('SELECT workspace_id FROM workspace_manifests').fetchone() == (local.workspace_id,)
                assert connection.execute('SELECT count(*) FROM school_records').fetchone() == (35,)
                assert connection.execute("SELECT count(*) FROM school_records WHERE content = 'fixture'").fetchone() == (35,)
        finally:
            if (data / 'postmaster.pid').exists():
                run(tools['pg_ctl'], '-D', data, '-w', '-m', 'immediate', 'stop')
