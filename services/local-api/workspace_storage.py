"""Read and back up an existing workspace before the application imports its ORM."""
import json
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path


def inspect_workspace(directory: str) -> dict:
    database = Path(directory).resolve() / 'data' / 'yenkasa-local.db'
    if not database.exists():
        return {'industryId': None, 'backupPath': None}
    with sqlite3.connect(database.as_uri() + '?mode=ro', uri=True) as source:
        tables = {row[0] for row in source.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        industry = None
        if 'companies' in tables:
            columns = {row[1] for row in source.execute('PRAGMA table_info(companies)')}
            rows = source.execute('SELECT industry_profile FROM companies' if 'industry_profile' in columns else "SELECT 'BLOCK_FACTORY_MANUFACTURING' FROM companies").fetchall()
            industries = {row[0] or 'BLOCK_FACTORY_MANUFACTURING' for row in rows}
            if len(industries) > 1:
                raise ValueError('Database contains multiple industries; manual review required')
            industry = next(iter(industries), None)
        if not industry:
            return {'industryId': None, 'backupPath': None}
        backup_dir = database.parent / 'backups'
        backup_dir.mkdir(exist_ok=True)
        backup = backup_dir / ('workspace-registration-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ') + '.db')
        with sqlite3.connect(backup) as target:
            source.backup(target)
            if target.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
                raise ValueError('Workspace backup integrity check failed')
    return {'industryId': industry, 'backupPath': str(backup)}


if __name__ == '__main__':
    print(json.dumps(inspect_workspace(sys.argv[1])))
