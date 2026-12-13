"""Owner-authorized recovery of the specific legacy School Management alias."""
from contextlib import closing
from pathlib import Path
import json
import os
import re
from uuid import UUID, uuid4

from app.cloud_backup import (
    create_cloud_archive, verify_archive_in_disposable_cluster, verify_archive_integrity,
)
from app.passwords import verify_password
from app.workspace_recovery import (
    WorkspaceIdentity, WorkspaceMismatch, verify_legacy_school_cloud_owner,
    reconcile_legacy_school_cloud_identity,
)
from workspace_storage import (
    database_file, open_database, backup_legacy_school_workspace, verify_backup,
)


def validated_cloud_connection(config):
    """Accept the Suite's saved Supabase session-pooler/direct association only."""
    project = config.get('projectRef', '')
    host = config.get('databaseHost', '')
    user = config.get('databaseUser', '')
    database = config.get('databaseName', '')
    port = int(config.get('databasePort', 0))
    password = config.get('databasePassword', '')
    if not re.fullmatch(r'[a-z0-9]{20}', project):
        raise WorkspaceMismatch('Saved cloud project reference is invalid.')
    pooler = (re.fullmatch(r'[a-z0-9-]+\.pooler\.supabase\.com', host)
              and user == 'postgres.' + project)
    direct = host == 'db.' + project + '.supabase.co' and user == 'postgres'
    if not (pooler or direct) or port != 5432:
        raise WorkspaceMismatch('Verified recovery requires the saved direct or session-pooler connection.')
    if not re.fullmatch(r'[A-Za-z0-9_][A-Za-z0-9_-]{0,62}', database) or not password:
        raise WorkspaceMismatch('Saved database credentials are incomplete or invalid.')
    return dict(host=host, port=port, dbname=database, user=user, password=password)


def recover_school_workspace(directory, name, username, password, config, tools):
    import certifi
    import psycopg

    connection_args = validated_cloud_connection(config)
    database = database_file(Path(directory) / 'data', name, allow_legacy=True)
    with closing(open_database(database, 'rw')) as local_db:
        local_db.execute('BEGIN IMMEDIATE')
        rows = local_db.execute('SELECT id, workspace_id, industry_profile FROM companies LIMIT 2').fetchall()
        if len(rows) != 1:
            raise WorkspaceMismatch('A single local organization is required.')
        local = WorkspaceIdentity(*(str(v or '') for v in rows[0]))
        if local.industry_id != 'SCHOOL_MANAGEMENT' or str(UUID(local.workspace_id)) != local.workspace_id:
            raise WorkspaceMismatch('An established school workspace UUID is required.')
        owners = local_db.execute('SELECT id, username, email, password_hash FROM owners WHERE company_id = ?', (local.organization_id,)).fetchall()
        login = username.strip().lower()
        matches = [row for row in owners if login and login in (str(row[1] or '').lower(), str(row[2] or '').lower())]
        if len(matches) != 1 or not matches[0][3] or not verify_password(password, matches[0][3]):
            raise WorkspaceMismatch('Existing owner authentication failed.')
        owner_id, _, _, owner_hash = matches[0]
        project = config['projectRef']
        snapshot = backup_legacy_school_workspace(directory, name, local.organization_id, local.workspace_id)
        backup_dir = Path(snapshot['backupPath']).parent
        with psycopg.connect(**connection_args, sslmode='verify-full', sslrootcert=certifi.where(),
                             connect_timeout=10, autocommit=True) as cloud:
            # Hold the identity/credential/record locks across backup and commit.
            # pg_dump uses ACCESS SHARE, which remains compatible with these locks.
            with cloud.transaction():
                with cloud.cursor() as cursor:
                    cursor.execute("SET LOCAL lock_timeout = '5s'")
                    cursor.execute("SET LOCAL statement_timeout = '30s'")
                    cursor.execute('SELECT current_database()')
                    if cursor.fetchone()[0] != connection_args['dbname']:
                        raise WorkspaceMismatch('Cloud database association differs.')
                    cursor.execute('LOCK TABLE public.companies, public.school_account_credentials, public.workspace_manifests, public.school_records IN SHARE ROW EXCLUSIVE MODE')
                    candidate = verify_legacy_school_cloud_owner(cursor, local, owner_id, owner_hash)
                    if candidate.workspace_id != candidate.organization_id:
                        raise WorkspaceMismatch('Cloud identity is not the supported legacy alias.')
                    cursor.execute('SELECT 1 FROM public.workspace_manifests LIMIT 1')
                    if cursor.fetchone() is not None:
                        raise WorkspaceMismatch('Existing cloud manifest requires authorized review.')
                    cursor.execute('SELECT count(*) FROM public.school_records')
                    expected_records = cursor.fetchone()[0]
                archive = create_cloud_archive(
                    pg_dump=Path(tools['pg_dump']), pg_restore=Path(tools['pg_restore']),
                    directory=backup_dir, host=connection_args['host'], port=connection_args['port'],
                    database=connection_args['dbname'], username=connection_args['user'],
                    password=connection_args['password'])
                verify_archive_in_disposable_cluster(
                    archive, **{key: Path(tools[key]) for key in ('initdb', 'postgres', 'pg_ctl', 'pg_restore')},
                    expected_school_identity=(candidate.organization_id, candidate.workspace_id, candidate.industry_id),
                    expected_school_records=expected_records,
                )

                def persist_identity(evidence):
                    if not verify_archive_integrity(archive):
                        raise WorkspaceMismatch('Cloud archive changed before reconciliation.')
                    verify_backup(Path(snapshot['backupPath']), snapshot['recordCounts'])
                    journal = backup_dir / ('recovery-' + uuid4().hex + '.json')
                    payload = {'schemaVersion': 1, 'state': 'prepared', 'identity': evidence,
                               'canonicalWorkspaceId': local.workspace_id,
                               'archive': archive.path.name, 'sha256': archive.digest,
                               'localBackup': Path(snapshot['backupPath']).name}
                    with os.fdopen(os.open(journal, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), 'w') as stream:
                        json.dump(payload, stream)
                        stream.flush()
                        os.fsync(stream.fileno())
                    if os.name == 'posix':
                        fd = os.open(backup_dir, os.O_RDONLY)
                        try:
                            os.fsync(fd)
                        finally:
                            os.close(fd)
                    saved = json.loads(journal.read_text(encoding='utf-8'))
                    if saved != payload:
                        raise WorkspaceMismatch('Recovery journal verification failed.')
                    return saved['identity']

                canonical = reconcile_legacy_school_cloud_identity(cloud, local, owner_id, owner_hash,
                                                                   project, connection_args['dbname'], persist_identity)
            # The outer transaction has committed successfully before returning.
        return {'workspaceId': canonical, 'backupPath': snapshot['backupPath'], 'cloudBackupPath': str(archive.path)}
