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
    if directory.is_symlink() or (os.name == 'posix' and directory.stat().st_mode & 0o077):
        raise ValueError('Cloud backups require a private directory.')
    fd, filename = tempfile.mkstemp(prefix='cloud-', suffix='.dump', dir=directory)
    os.close(fd)
    path = Path(filename)
    env = {key: value for key, value in os.environ.items() if not key.startswith('PG')}
    import certifi
    env.update(PGPASSWORD=password, PGSSLMODE='verify-full', PGCONNECT_TIMEOUT='10',
               PGSSLROOTCERT=certifi.where())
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


def verify_archive_in_disposable_cluster(archive: CloudArchive, *, initdb: Path,
                                         postgres: Path, pg_ctl: Path,
                                         pg_restore: Path,
                                         expected_school_identity: tuple[str, str, str] | None = None,
                                         expected_school_records: int | None = None) -> None:
    """Restore into a fresh private Unix-socket cluster, never a remote server.

    Requires trusted, compatible PostgreSQL binaries and a non-root runtime.
    Unsupported platforms must fail closed rather than skip verification.
    """
    if os.name != 'posix':
        raise RuntimeError('Private Unix-socket restore verification is unavailable.')
    if not all(p.is_absolute() for p in (initdb, postgres, pg_ctl, pg_restore)):
        raise ValueError('Trusted absolute PostgreSQL tool paths are required.')
    verify_archive_payload(archive, pg_restore)
    env = {k: v for k, v in os.environ.items() if not k.startswith('PG')}
    def run(args, timeout=120, capture=False):
        return subprocess.run([str(a) for a in args], env=env, check=True,
                              timeout=timeout, text=True,
                              stdout=subprocess.PIPE if capture else subprocess.DEVNULL,
                              stderr=subprocess.DEVNULL).stdout
    with tempfile.TemporaryDirectory(prefix='ykpg-', dir='/tmp') as root:
        directory = Path(root)
        data = directory / 'data'
        socket = directory / 'socket'
        socket.mkdir(mode=0o700)
        run([initdb, '-D', data, '-U', 'yk_cluster_admin', '--auth=trust', '--no-sync'])
        # No TCP listener; the socket is accessible only inside the private directory.
        with (data / 'postgresql.conf').open('a', encoding='utf-8') as config:
            config.write("\nlisten_addresses = ''\nunix_socket_directories = '" +
                         str(socket).replace("'", "''") + "'\nunix_socket_permissions = 0700\n")
        try:
            run([pg_ctl, '-D', data, '-p', postgres, '-w', '-l', directory / 'server.log', 'start'])
            # Do not execute archive SQL as the cluster superuser. Extensions or
            # commands that require elevated privileges must fail verification.
            import csv
            import io
            psql = pg_restore.parent / 'psql'

            def query(user, database, sql):
                output = run([psql, '--no-psqlrc', '--no-password', '--host', socket,
                              '--port', '5432', '--username', user, '--dbname', database,
                              '--set', 'ON_ERROR_STOP=1', '--csv', '--tuples-only',
                              '--command', sql], capture=True)
                return list(csv.reader(io.StringIO(output)))

            query('yk_cluster_admin', 'postgres',
                  'CREATE ROLE yk_verify LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION')
            query('yk_cluster_admin', 'postgres', 'CREATE DATABASE yk_restore OWNER yk_verify')
            run([pg_restore, '--exit-on-error', '--no-owner', '--no-privileges',
                 '--no-password', '--host', socket, '--port', '5432',
                 '--username', 'yk_verify', '--dbname', 'yk_restore', archive.path], timeout=1800)
            if query('yk_verify', 'yk_restore', 'SELECT current_database()') != [['yk_restore']]:
                raise RuntimeError('Unexpected restore verification database.')
            if expected_school_identity is not None:
                rows = query('yk_verify', 'yk_restore',
                             'SELECT id::text, workspace_id::text, industry_profile::text FROM public.companies LIMIT 2')
                if rows != [list(expected_school_identity)]:
                    raise RuntimeError('Restored school identity does not match the backup source.')
            if expected_school_records is not None:
                count = query('yk_verify', 'yk_restore', 'SELECT count(*) FROM public.school_records')
                if count != [[str(expected_school_records)]]:
                    raise RuntimeError('Restored school record count does not match the backup source.')
            if not verify_archive_integrity(archive):
                raise RuntimeError('Archive changed during isolated restoration.')
        finally:
            if (data / 'postmaster.pid').exists():
                run([pg_ctl, '-D', data, '-w', '-m', 'immediate', 'stop'])
