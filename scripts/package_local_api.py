"""Build the local FastAPI service as an installer-ready executable."""

from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import os
import json


ROOT = Path(__file__).resolve().parents[1]
SERVICE = ROOT / 'services' / 'local-api'
DEFAULT_OUTPUT = ROOT / 'apps' / 'desktop' / 'packaging' / 'local-api'
TELEMETRY_CONFIG = ROOT / 'apps' / 'desktop' / 'packaging' / 'telemetry-client.json'
SCHOOL_CLOUD_MIGRATIONS = ROOT / 'services' / 'cloud-api' / 'industry_migrations' / 'school_management'
CLOUD_MIGRATIONS = ROOT / 'services' / 'cloud-api' / 'alembic'
DEFAULT_PYINSTALLER = SERVICE / ('.venv/Scripts/pyinstaller.exe' if sys.platform == 'win32' else '.venv/bin/pyinstaller')


def main() -> None:
    pyinstaller = Path(os.environ.get('YENKASA_PYINSTALLER', str(DEFAULT_PYINSTALLER)))
    if not pyinstaller.exists():
        raise SystemExit(
            'PyInstaller is not installed. Run: '
            'services/local-api/.venv/bin/pip install -r services/local-api/requirements-build.txt'
        )
    if not SCHOOL_CLOUD_MIGRATIONS.is_dir() or not CLOUD_MIGRATIONS.is_dir():
        raise SystemExit('Cloud migrations are missing; refusing to build without schema upgrades.')
    custom_output = os.environ.get('YENKASA_LOCAL_API_OUTPUT')
    output = Path(custom_output).resolve() if custom_output else DEFAULT_OUTPUT
    if custom_output:
        output.mkdir(parents=True, exist_ok=False)
    else:
        if output.exists():
            shutil.rmtree(output)
        output.mkdir(parents=True)
    work = Path(tempfile.mkdtemp(prefix='yenkasa-pyinstaller-'))
    config = Path(tempfile.gettempdir()) / 'ykbuildstock-pyinstaller-config'
    config.mkdir(parents=True, exist_ok=True)
    environment = os.environ.copy()
    if sys.platform == 'darwin' and not environment.get('YENKASA_TELEMETRY_API_URL', '').strip():
        environment['YENKASA_TELEMETRY_API_URL'] = 'https://zzbdrzxyrwywrbmqietk.supabase.co/functions/v1/registration-api'
    environment.setdefault('PYINSTALLER_CONFIG_DIR', str(config))
    crypto_options = ['--hidden-import', '_hashlib', '--hidden-import', '_ssl'] if sys.platform == 'darwin' else []
    command = [
        str(pyinstaller), '--noconfirm', '--clean', '--onefile', '--name', 'local-api',
        '--distpath', str(output), '--workpath', str(work), '--specpath', str(work),
        '--collect-submodules', 'uvicorn', '--collect-submodules', 'fastapi',
        '--collect-submodules', 'sqlalchemy', '--collect-submodules', 'pydantic',
        '--collect-submodules', 'yenkasa_telemetry', '--collect-submodules', 'psycopg',
        '--add-data', f'{SCHOOL_CLOUD_MIGRATIONS}{os.pathsep}cloud-api/industry_migrations/school_management',
        '--add-data', f'{CLOUD_MIGRATIONS}{os.pathsep}cloud-api/alembic',
        '--collect-submodules', 'alembic',
        *crypto_options,
        str(SERVICE / 'entrypoint.py'),
    ]
    if sys.platform == 'darwin':
        # Isolate the driver wheel from the development environment. Both
        # consumers must use the same compatible OpenSSL 3 library pair.
        import importlib.util
        spec = importlib.util.find_spec('psycopg_binary')
        if spec is None or not spec.origin:
            raise SystemExit('macOS packaging requires psycopg_binary.')
        source = Path(spec.origin).parent
        with tempfile.TemporaryDirectory(prefix='yenkasa-mac-driver-') as staging:
            driver = Path(staging) / 'psycopg_binary'
            shutil.copytree(source, driver)
            openssl = Path('/usr/local/opt/openssl@3/lib' if os.uname().machine == 'x86_64'
                           else '/opt/homebrew/opt/openssl@3/lib')
            for name in ('libcrypto.3.dylib', 'libssl.3.dylib'):
                target = driver / '.dylibs' / name
                if not target.is_file() or not (openssl / name).is_file():
                    raise SystemExit(f'Missing required OpenSSL library: {name}')
                shutil.copy2(openssl / name, target)
            # PyInstaller resolves imports using its analysis search paths.
            command[1:1] = ['--paths', staging]
            environment['PYTHONPATH'] = staging + os.pathsep + environment.get('PYTHONPATH', '')
            subprocess.run(command, cwd=SERVICE, check=True, env=environment)
    else:
        subprocess.run(command, cwd=SERVICE, check=True, env=environment)
    if sys.platform == 'darwin':
        subprocess.run([str(output / 'local-api'), '--crypto-self-test'],
                       cwd=SERVICE, check=True, timeout=60, env=environment)
    if custom_output:
        print(output / "local-api")
        return
    TELEMETRY_CONFIG.write_text(json.dumps({
        'apiUrl': environment.get('YENKASA_TELEMETRY_API_URL', '').strip(),
        # Enrollment tokens are deliberately omitted from ordinary production
        # builds. A revocable, time-limited token may be embedded only in an
        # explicitly marked installer-validation build.
        'enrollmentToken': environment.get('YENKASA_TELEMETRY_ENROLLMENT_TOKEN', '').strip()
        if environment.get('YENKASA_EMBED_TEST_ENROLLMENT_TOKEN', '') == '1' else '',
    }, indent=2))
    TELEMETRY_CONFIG.chmod(0o600)
    print(output / 'local-api')


if __name__ == '__main__':
    main()
