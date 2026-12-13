"""Stage a trusted, redistributable PostgreSQL distribution for macOS builds.

Set YENKASA_POSTGRESQL_ROOT to the root of a complete relocatable distribution
(bin, lib, share, licenses). Do not copy only individual Homebrew executables.
No download or installation is performed on customer machines.
"""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / 'apps' / 'desktop' / 'packaging' / 'postgresql'
TOOLS = ('pg_dump', 'pg_restore', 'initdb', 'postgres', 'pg_ctl', 'psql')


def main():
    if sys.platform != 'darwin':
        raise SystemExit('This recovery runtime staging script targets macOS.')
    supplied = os.environ.get('YENKASA_POSTGRESQL_ROOT')
    if not supplied:
        raise SystemExit('Set YENKASA_POSTGRESQL_ROOT to a trusted relocatable PostgreSQL distribution.')
    source = Path(supplied).resolve(strict=True)
    if not all((source / name).is_dir() for name in ('bin', 'lib', 'share')):
        raise SystemExit('The PostgreSQL distribution must contain bin, lib and share.')
    if source == TARGET.resolve() or TARGET.resolve().is_relative_to(source):
        raise SystemExit('Choose a PostgreSQL distribution outside the packaging directory.')
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=TARGET.parent, prefix='pg-stage-') as staging:
        staged = Path(staging) / 'postgresql'
        # Copy the full tree, including the supplied license and extension files.
        shutil.copytree(source, staged, symlinks=True)
        for path in staged.rglob('*'):
            if path.is_symlink() and not path.resolve(strict=True).is_relative_to(staged):
                raise SystemExit(f'Non-relocatable PostgreSQL symlink: {path.name}')
        env = {k: v for k, v in os.environ.items() if not k.startswith(('PG', 'DYLD_'))}
        def run(args, **kwargs):
            return subprocess.run([str(a) for a in args], check=True, timeout=120, env=env, **kwargs)
        bin_dir = staged / 'bin'
        for tool in TOOLS:
            executable = bin_dir / tool
            if not executable.is_file() or not os.access(executable, os.X_OK):
                raise SystemExit(f'PostgreSQL runtime is missing {tool}.')
            run([executable, '--version'])
        # A real init/start/query/stop smoke test detects missing support files.
        with tempfile.TemporaryDirectory(prefix='ykpg-') as work:
            data = Path(work) / 'data'
            socket = Path(work) / 's'
            socket.mkdir(mode=0o700)
            run([bin_dir / 'initdb', '-D', data, '-U', 'yk_verify', '--auth=trust', '--no-sync'])
            with (data / 'postgresql.conf').open('a', encoding='utf-8') as config:
                config.write("\\nlisten_addresses = ''\\nunix_socket_directories = '" +
                             str(socket).replace("'", "''") + "'\\nunix_socket_permissions = 0700\\n")
            try:
                run([bin_dir / 'pg_ctl', '-D', data, '-p', bin_dir / 'postgres', '-w', '-l', Path(work) / 'server.log', 'start'])
                run([bin_dir / 'psql', '-h', socket, '-U', 'yk_verify', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', 'SELECT 1'])
            finally:
                if (data / 'postmaster.pid').exists():
                    run([bin_dir / 'pg_ctl', '-D', data, '-w', '-m', 'immediate', 'stop'])
        if TARGET.exists():
            shutil.rmtree(TARGET)
        staged.rename(TARGET)
    print(f'PostgreSQL recovery runtime staged at {TARGET}')


if __name__ == '__main__':
    main()
