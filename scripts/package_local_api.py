"""Build the local FastAPI service as an installer-ready executable."""

from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import os


ROOT = Path(__file__).resolve().parents[1]
SERVICE = ROOT / 'services' / 'local-api'
OUTPUT = ROOT / 'apps' / 'desktop' / 'packaging' / 'local-api'
DEFAULT_PYINSTALLER = SERVICE / ('.venv/Scripts/pyinstaller.exe' if sys.platform == 'win32' else '.venv/bin/pyinstaller')


def main() -> None:
    pyinstaller = Path(os.environ.get('YENKASA_PYINSTALLER', str(DEFAULT_PYINSTALLER)))
    if not pyinstaller.exists():
        raise SystemExit(
            'PyInstaller is not installed. Run: '
            'services/local-api/.venv/bin/pip install -r services/local-api/requirements-build.txt'
        )
    if OUTPUT.exists():
        shutil.rmtree(OUTPUT)
    OUTPUT.mkdir(parents=True)
    work = Path(tempfile.gettempdir()) / 'ykbuildstock-pyinstaller'
    config = Path(tempfile.gettempdir()) / 'ykbuildstock-pyinstaller-config'
    config.mkdir(parents=True, exist_ok=True)
    environment = os.environ.copy()
    environment.setdefault('PYINSTALLER_CONFIG_DIR', str(config))
    command = [
        str(pyinstaller), '--noconfirm', '--clean', '--onefile', '--name', 'local-api',
        '--distpath', str(OUTPUT), '--workpath', str(work), '--specpath', str(work),
        '--collect-submodules', 'uvicorn', '--collect-submodules', 'fastapi',
        '--collect-submodules', 'sqlalchemy', '--collect-submodules', 'pydantic',
        '--collect-submodules', 'yenkasa_telemetry',
        str(SERVICE / 'entrypoint.py'),
    ]
    subprocess.run(command, cwd=SERVICE, check=True, env=environment)
    print(OUTPUT / 'local-api')


if __name__ == '__main__':
    main()
