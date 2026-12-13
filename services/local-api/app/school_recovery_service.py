"""Internal recovery orchestration; desktop must stop the workspace before calling."""
from contextlib import closing
from pathlib import Path
import json
import os
from uuid import uuid4

from app.cloud_backup import create_cloud_archive, verify_archive_in_disposable_cluster
from app.passwords import verify_password
from app.workspace_recovery import (
    WorkspaceIdentity, WorkspaceMismatch, verify_legacy_school_cloud_owner,
    reconcile_legacy_school_cloud_identity,
)
from workspace_storage import database_file, open_database, backup_legacy_school_workspace


def recover_school_workspace(directory, name, username, password, config, tools):
    import psycopg

    database = database_file(Path(directory) / 'data', name, allow_legacy=True)
    with closing(open_database(database, 'rw')) as local_db:
        local_db.execute('BEGIN IMMEDIATE')
        rows = local_db.execute('SELECT id, workspace_id, industry_profile FROM companies LIMIT 2').fetchall()
        if len(rows) != 1:
            raise WorkspaceMismatch('A single local organization is required.')
        local = WorkspaceIdentity(*(str(v or '') for v in rows[0]))
        owners = local_db.execute('SELECT id, username, email, password_hash FROM owners WHERE company_id = ?', (local.organization_id,)).fetchall()
        login = username.strip().lower()
        matches = [row for row in owners if login and login in (str(row[1] or '').lower(), str(row[2] or '').lower())]
        if len(matches) != 1 or not verify_password(password, matches[0][3]):
            raise WorkspaceMismatch('Existing owner authentication failed.')
        owner_id, _, _, owner_hash = matches[0]
        connection_args = dict(host=config['databaseHost'], port=int(config['databasePort']),
                               dbname=config['databaseName'], user=config['databaseUser'],
                               password=config['databasePassword'])
        project = config['projectRef']
        if not project or not connection_args['user'].endswith('.' + project):
            raise WorkspaceMismatch('Saved cloud project association could not be verified.')
        with psycopg.connect(**connection_args, sslmode='verify-full', connect_timeout=10) as cloud:
            with cloud.cursor() as cursor:
                verify_legacy_school_cloud_owner(cursor, local, owner_id, owner_hash)
            cloud.rollback()
            snapshot = backup_legacy_school_workspace(directory, name, local.organization_id, local.workspace_id)
            backup_dir = Path(snapshot['backupPath']).parent
            archive = create_cloud_archive(pg_dump=Path(tools['pg_dump']), pg_restore=Path(tools['pg_restore']),
                                           directory=backup_dir, host=connection_args['host'],
                                           port=connection_args['port'], database=connection_args['dbname'],
                                           username=connection_args['user'], password=connection_args['password'])
            verify_archive_in_disposable_cluster(archive, **{key: Path(tools[key]) for key in ('initdb', 'postgres', 'pg_ctl', 'pg_restore')})
            def persist_identity(evidence):
                journal = backup_dir / ('recovery-' + uuid4().hex + '.json')
                payload = {'identity': evidence, 'archive': archive.path.name, 'sha256': archive.digest,
                           'localBackup': Path(snapshot['backupPath']).name}
                with os.fdopen(os.open(journal, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), 'w') as stream:
                    json.dump(payload, stream)
                    stream.flush()
                    os.fsync(stream.fileno())
                return json.loads(journal.read_text(encoding='utf-8'))['identity']
            canonical = reconcile_legacy_school_cloud_identity(cloud, local, owner_id, owner_hash,
                                                               project, connection_args['dbname'], persist_identity)
        return {'workspaceId': canonical, 'backupPath': snapshot['backupPath'], 'cloudBackupPath': str(archive.path)}
