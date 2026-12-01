"""Validate School Management feedback against the deployed Developer Console.

The script uses an isolated SQLite workspace and synthetic school/report data.
Secrets are loaded from the ignored local-api .env and are never written to the
result file.
"""

from __future__ import annotations

import json
import os
import sqlite3
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4


ROOT = Path(__file__).resolve().parents[1]
SERVICE = ROOT / 'services' / 'local-api'
RESULT = ROOT / 'Validation Reports' / 'Workspaces' / 'school-developer-console-results.json'


def load_ignored_environment() -> None:
    env_file = SERVICE / '.env'
    if not env_file.exists():
        raise RuntimeError('services/local-api/.env is required for the live validation')
    for raw_line in env_file.read_text().splitlines():
        line = raw_line.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        key, value = line.split('=', 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def main() -> None:
    load_ignored_environment()
    if not os.environ.get('YENKASA_TELEMETRY_API_URL') or not os.environ.get('YENKASA_TELEMETRY_ENROLLMENT_TOKEN'):
        raise RuntimeError('Developer Console URL and enrollment token must be configured')
    with tempfile.TemporaryDirectory(prefix='yenkasa-school-dev-console-') as temporary:
        workspace = Path(temporary)
        os.environ['LOCAL_DATABASE_URL'] = f"sqlite:///{workspace / 'school-validation.db'}"
        os.environ['YENKASA_DATA_DIR'] = str(workspace / 'data')
        os.environ['YENKASA_WORKSPACE_ID'] = f'dev-console-validation-{uuid4()}'
        os.environ['YENKASA_WORKSPACE_INDUSTRY'] = 'SCHOOL_MANAGEMENT'
        os.environ['APP_ENV'] = 'development'
        os.environ['DEVICE_ACTIVATION_REQUIRED'] = 'false'
        sys.path.insert(0, str(SERVICE))

        from fastapi.testclient import TestClient
        from app.main import app

        client = TestClient(app)
        selected = client.put('/api/industry/selection', headers={'X-Role': 'HQ_ADMIN'}, json={'industryProfile': 'SCHOOL_MANAGEMENT'})
        assert selected.status_code == 200, selected.text
        profile = client.put('/api/school/profile', headers={'X-Role': 'HQ_ADMIN'}, json={
            'schoolName': 'Yenkasa Developer Console Validation School',
            'schoolType': 'BASIC_SCHOOL', 'schoolLevels': ['PRIMARY'],
            'registrationNumber': 'SYNTHETIC-VALIDATION', 'motto': 'Synthetic test data only',
            'country': 'Ghana', 'region': 'Greater Accra', 'district': 'Test District',
            'address': 'Synthetic validation workspace', 'telephone': '+233 20 000 0000',
            'email': 'validation@example.com', 'logoRef': '',
        })
        assert profile.status_code == 200, profile.text
        owner = client.put('/api/owner/security', headers={'X-Role': 'HQ_ADMIN'}, json={
            'username': 'validation.owner', 'email': 'validation@example.com',
            'password': 'SyntheticPass123', 'twoFactorEnabled': True,
            'emailNotifications': False, 'smsNotifications': False,
            'recoveryPhone': '', 'recoveryEmail': '',
        })
        assert owner.status_code == 200, owner.text
        login = client.post('/api/owner/login', json={'username': 'validation.owner', 'password': 'SyntheticPass123'})
        assert login.status_code == 200, login.text
        headers = {'X-Owner-Session': login.json()['token']}
        timestamp = datetime.now(timezone.utc).isoformat()
        title = f'School feedback delivery validation {timestamp}'
        submitted = client.post('/api/school/feedback', headers=headers, json={
            'category': 'BUG', 'severity': 'LOW', 'module': 'School Feedback & Support',
            'subject': title,
            'description': 'Synthetic end-to-end validation report. Contains no student or operational school data.',
        })
        assert submitted.status_code == 200, submitted.text
        assert submitted.json()['sent'] is True, submitted.text
        history = client.get('/api/school/feedback', headers=headers)
        assert history.status_code == 200, history.text
        matching = [report for report in history.json()['reports'] if report['title'] == title]
        assert len(matching) == 1, history.text
        diagnostic = client.post('/api/school/diagnostics/report', headers=headers, json={
            'title': f'Synthetic school diagnostic {timestamp}',
            'message': 'Synthetic renderer diagnostic for delivery validation only.',
            'severity': 'LOW', 'component': 'School Management validation',
        })
        assert diagnostic.status_code == 200, diagnostic.text
        assert diagnostic.json()['sent'] is True, diagnostic.text
        queue_database = workspace / 'data' / 'telemetry-outbox.sqlite'
        with sqlite3.connect(queue_database) as database:
            statuses = database.execute('select event_type,status from telemetry_outbox order by rowid').fetchall()
        assert statuses and all(status == 'SENT' for _, status in statuses), statuses
        second_history = client.get('/api/school/feedback', headers=headers).json()['reports']
        assert len([report for report in second_history if report['title'] == title]) == 1
        result = {
            'executedAt': timestamp,
            'workspaceIndustry': 'SCHOOL_MANAGEMENT',
            'syntheticDataOnly': True,
            'feedbackEventId': submitted.json()['eventId'],
            'centralReportId': matching[0]['id'],
            'centralReportReference': matching[0]['reference'],
            'diagnosticEventId': diagnostic.json()['eventId'],
            'queueStatuses': [{'eventType': event_type, 'status': status} for event_type, status in statuses],
            'tests': {
                'schoolEnrollment': 'PASS',
                'feedbackAcceptedByDeveloperConsole': 'PASS',
                'feedbackReadBackFromDeveloperConsole': 'PASS',
                'diagnosticAcceptedByDeveloperConsole': 'PASS',
                'durableQueueDelivered': 'PASS',
                'duplicateFeedbackPrevented': 'PASS',
            },
        }
        RESULT.parent.mkdir(parents=True, exist_ok=True)
        RESULT.write_text(json.dumps(result, indent=2))
        print(json.dumps(result, indent=2))


if __name__ == '__main__':
    main()
