from pathlib import Path
import sys
from unittest.mock import patch

import pytest

sys.path.insert(0, str(Path(__file__).parents[2] / 'services' / 'local-api'))
from app.cloud_backup import create_cloud_archive, verify_archive_integrity, verify_archive_payload


def make_archive(tmp_path):
    return create_cloud_archive(pg_dump=Path('/trusted/pg_dump'),
                                pg_restore=Path('/trusted/pg_restore'),
                                directory=tmp_path, host='example.invalid',
                                port=5432, database='school', username='owner',
                                password='test-secret')


def fake_run(args, **kwargs):
    assert 'test-secret' not in args
    if args[0].endswith('/pg_dump'):
        assert kwargs['env']['PGSSLMODE'] == 'verify-full'
        Path(args[args.index('--file') + 1]).write_bytes(b'archive payload')


def test_archive_integrity_and_corruption(tmp_path):
    with patch('app.cloud_backup.subprocess.run', side_effect=fake_run):
        archive = make_archive(tmp_path)
        assert verify_archive_integrity(archive)
        verify_archive_payload(archive, Path('/trusted/pg_restore'))
        archive.path.write_bytes(b'corrupted')
        assert not verify_archive_integrity(archive)
        with pytest.raises(RuntimeError, match='integrity'):
            verify_archive_payload(archive, Path('/trusted/pg_restore'))


def test_failed_backup_removes_partial_archive(tmp_path):
    with patch('app.cloud_backup.subprocess.run', side_effect=RuntimeError('failed')):
        with pytest.raises(RuntimeError):
            make_archive(tmp_path)
    assert list(tmp_path.iterdir()) == []


def test_relative_tool_paths_rejected(tmp_path):
    with pytest.raises(ValueError, match='absolute'):
        create_cloud_archive(pg_dump=Path('pg_dump'), pg_restore=Path('pg_restore'),
                             directory=tmp_path, host='example.invalid', port=5432,
                             database='school', username='owner', password='secret')


@pytest.mark.parametrize('changes', [
    {'databaseHost': 'aws-1.pooler.supabase.com.evil.invalid'},
    {'databaseHost': 'localhost'},
    {'databaseUser': 'postgres.otherproject'},
    {'databasePort': 6543},
    {'databaseName': 'postgres host=evil.invalid'},
    {'databasePassword': ''},
])
def test_recovery_rejects_unverified_cloud_associations(changes):
    from app.school_recovery_service import validated_cloud_connection
    from app.workspace_recovery import WorkspaceMismatch
    project = 'abcdefghijklmnopqrst'
    config = dict(projectRef=project, databaseHost='aws-1-eu-west-1.pooler.supabase.com',
                  databasePort=5432, databaseName='yk_school_management',
                  databaseUser='postgres.' + project, databasePassword='fixture')
    config.update(changes)
    with pytest.raises(WorkspaceMismatch):
        validated_cloud_connection(config)


@pytest.mark.parametrize('direct', [True, False])
def test_recovery_accepts_exact_saved_supabase_association(direct):
    from app.school_recovery_service import validated_cloud_connection
    project = 'abcdefghijklmnopqrst'
    config = dict(projectRef=project, databaseHost=('db.' + project + '.supabase.co' if direct
                  else 'aws-1-eu-west-1.pooler.supabase.com'),
                  databasePort=5432, databaseName='yk_school_management',
                  databaseUser='postgres' if direct else 'postgres.' + project, databasePassword='fixture')
    assert validated_cloud_connection(config)['dbname'] == 'yk_school_management'


def test_archive_rejects_symlink_backup_directory(tmp_path):
    target = tmp_path / 'target'
    target.mkdir(mode=0o700)
    linked = tmp_path / 'linked'
    linked.symlink_to(target, target_is_directory=True)
    with patch('app.cloud_backup.subprocess.run') as run:
        with pytest.raises(ValueError, match='private'):
            make_archive(linked)
        run.assert_not_called()
