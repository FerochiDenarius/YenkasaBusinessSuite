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
