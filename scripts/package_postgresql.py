"""Stage a trusted, redistributable PostgreSQL distribution for macOS builds.

Set YENKASA_POSTGRESQL_ROOT to the root of a complete relocatable distribution
(bin, lib, share, licenses). Do not copy only individual Homebrew executables.
No download or installation is performed on customer machines.
"""
import os
import platform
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
        # Postgres.app embeds its original installation prefix in some Mach-O
        # commands. Relocate only paths whose targets exist inside this copy.
        original_prefix = '/Applications/Postgres.app/Contents/Versions/18/'
        for binary in staged.rglob('*'):
            if binary.is_symlink() or not binary.is_file():
                continue
            if binary.parent != bin_dir and binary.suffix not in ('.dylib', '.so'):
                continue
            if 'Mach-O' not in run(['/usr/bin/file', '-b', binary], capture_output=True, text=True).stdout:
                continue

            def relocate(value):
                target = staged / value.removeprefix(original_prefix)
                if not target.exists() or not target.resolve().is_relative_to(staged):
                    raise SystemExit(f'Missing relocation target: {value}')
                return '@loader_path/' + os.path.relpath(target, binary.parent)

            commands = run(['/usr/bin/otool', '-l', binary], capture_output=True, text=True).stdout.splitlines()
            edits = []
            for index, line in enumerate(commands):
                command = line.strip()
                if command not in ('cmd LC_RPATH', 'cmd LC_ID_DYLIB', 'cmd LC_LOAD_DYLIB',
                                   'cmd LC_LOAD_WEAK_DYLIB', 'cmd LC_REEXPORT_DYLIB',
                                   'cmd LC_LOAD_UPWARD_DYLIB'):
                    continue
                for field in commands[index + 1:index + 5]:
                    value = field.strip()
                    if value.startswith(('path ', 'name ')):
                        value = value.split(' ', 1)[1].split(' (', 1)[0]
                        if value.startswith(original_prefix):
                            replacement = relocate(value)
                            if command == 'cmd LC_RPATH':
                                edits.extend(['-rpath', value, replacement])
                            elif command == 'cmd LC_ID_DYLIB':
                                edits.extend(['-id', replacement])
                            else:
                                edits.extend(['-change', value, replacement])
                        break
            if edits:
                run(['/usr/bin/install_name_tool', *edits, binary])
                run(['/usr/bin/codesign', '--force', '--sign', '-', binary])
        # Reject dependencies that would only resolve on the build machine.
        # Apple system libraries may be supplied by macOS's shared cache.
        def system_library(value):
            return value.startswith(('/usr/lib/', '/System/Library/'))

        for binary in staged.rglob('*'):
            if not binary.is_file() or binary.is_symlink():
                continue
            if binary.parent == bin_dir or binary.suffix in ('.dylib', '.so'):
                description = run(['/usr/bin/file', '-b', binary], capture_output=True, text=True).stdout
                if 'Mach-O' not in description:
                    continue
                architectures = run(['/usr/bin/lipo', '-archs', binary], capture_output=True, text=True).stdout.split()
                if platform.machine() not in architectures:
                    raise SystemExit(f'Wrong PostgreSQL runtime architecture: {binary.name}')
                libraries = run(['/usr/bin/otool', '-L', binary], capture_output=True, text=True).stdout.splitlines()[1:]
                for line in libraries:
                    dependency = line.strip().split(' (', 1)[0]
                    if dependency.startswith('/') and not system_library(dependency):
                        raise SystemExit(f'Non-relocatable library in {binary.name}: {dependency}')
                load_commands = run(['/usr/bin/otool', '-l', binary], capture_output=True, text=True).stdout.splitlines()
                for index, line in enumerate(load_commands):
                    if line.strip() == 'cmd LC_RPATH':
                        for field in load_commands[index + 1:index + 5]:
                            if field.strip().startswith('path '):
                                rpath = field.strip()[5:].split(' (', 1)[0]
                                if rpath.startswith('/') and not system_library(rpath):
                                    raise SystemExit(f'Non-relocatable runtime search path in {binary.name}: {rpath}')
        # A real init/start/query/stop smoke test detects missing support files.
        with tempfile.TemporaryDirectory(prefix='ykpg-', dir='/tmp') as work:
            data = Path(work) / 'data'
            socket = Path(work) / 's'
            socket.mkdir(mode=0o700)
            run([bin_dir / 'initdb', '-D', data, '-U', 'yk_verify', '--auth=trust', '--no-sync'])
            with (data / 'postgresql.conf').open('a', encoding='utf-8') as config:
                config.write("\nlisten_addresses = ''\nunix_socket_directories = '" +
                             str(socket).replace("'", "''") + "'\nunix_socket_permissions = 0700\n")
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
