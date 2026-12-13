"""PostgreSQL logical archive creation. Restore verification is a separate gate."""
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path
import os
import subprocess
import tempfile


@dataclass(frozen=True)
class CloudArchive:
    path: Path
    digest: str
    size: int


def archive_digest(path: Path) -> str:
    with path.open('rb') as stream:
        digest = sha256()
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
        return digest.hexdigest()


def create_cloud_archive(*, pg_dump: Path, pg_restore: Path, directory: Path,
                         host: str, port: int, database: str, username: str,
                         password: str) -> CloudArchive:
    """Create a private custom-format archive, without credentials in argv.

    Executable paths must be supplied by trusted application configuration.
    Archive listing and hashing do not establish successful restoration.
    """
    if not pg_dump.is_absolute() or not pg_restore.is_absolute():
        raise ValueError('Trusted absolute PostgreSQL tool paths are required.')
    if not all((host, database, username, password)) or not 1 <= port <= 65535:
        raise ValueError('Incomplete cloud connection configuration.')
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd, filename = tempfile.mkstemp(prefix='cloud-', suffix='.dump', dir=directory)
    os.close(fd)
    path = Path(filename)
    env = {key: value for key, value in os.environ.items() if not key.startswith('PG')}
    env.update(PGPASSWORD=password, PGSSLMODE='verify-full', PGCONNECT_TIMEOUT='10')
    try:
        subprocess.run([str(pg_dump), '--format=custom', '--no-password',
                        '--host', host, '--port', str(port), '--username', username,
                        '--dbname', database, '--file', str(path)],
                       env=env, check=True, timeout=1800,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.run([str(pg_restore), '--list', str(path)], check=True,
                       timeout=60, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        with path.open('rb') as stream:
            os.fsync(stream.fileno())
        size = path.stat().st_size
        if size == 0:
            raise RuntimeError('Empty PostgreSQL archive.')
        return CloudArchive(path, archive_digest(path), size)
    except BaseException:
        path.unlink(missing_ok=True)
        raise


def verify_archive_integrity(archive: CloudArchive) -> bool:
    return (archive.path.is_file() and not archive.path.is_symlink()
            and archive.path.stat().st_size == archive.size
            and archive_digest(archive.path) == archive.digest)


def verify_archive_payload(archive: CloudArchive, pg_restore: Path) -> None:
    """Decode the entire archive without connecting to any database.

    This checks archive readability, not successful database restoration.
    """
    if not pg_restore.is_absolute():
        raise ValueError('Trusted absolute PostgreSQL tool path is required.')
    if not verify_archive_integrity(archive):
        raise RuntimeError('PostgreSQL archive integrity check failed.')
    subprocess.run([str(pg_restore), '--exit-on-error', '--file', os.devnull,
                    str(archive.path)], check=True, timeout=1800,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if not verify_archive_integrity(archive):
        raise RuntimeError('PostgreSQL archive changed during verification.')
