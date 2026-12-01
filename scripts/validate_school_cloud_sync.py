"""Destructive only to a new synthetic tenant in the dedicated School test database."""
from __future__ import annotations
import json, os, sqlite3, tempfile
import sys
from datetime import datetime, timezone
from pathlib import Path

cloud_url = os.environ['CLOUD_DATABASE_URL']
temporary = Path(tempfile.mkdtemp(prefix='yenkasa-school-cloud-sync-'))
database = temporary / 'school.sqlite'
os.environ.update({
    'LOCAL_DATABASE_URL': f'sqlite:///{database}', 'APP_ENV': 'testing',
    'DEVICE_ACTIVATION_REQUIRED': 'false', 'YENKASA_WORKSPACE_ID': 'cloud-sync-validation',
    'YENKASA_WORKSPACE_INDUSTRY': 'SCHOOL_MANAGEMENT',
})

import psycopg
from fastapi.testclient import TestClient
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'services/local-api'))
from app.main import app

headers = {'X-Role': 'HQ_ADMIN'}
profile_payload = {
    'schoolName': 'Cloud Sync Validation Academy', 'schoolType': 'BASIC_SCHOOL',
    'schoolLevels': ['PRIMARY'], 'registrationNumber': 'SYNTHETIC-ONLY',
    'motto': 'Validation only', 'country': 'Ghana', 'region': 'Greater Accra',
    'district': 'Synthetic', 'address': 'Synthetic validation address',
    'telephone': '+233 20 000 0000', 'email': 'validation@example.invalid', 'logoRef': '',
}
results = {'database': 'yk_school_management', 'localDatabase': str(database), 'tests': []}

def cloud_connection():
    return psycopg.connect(cloud_url.replace('postgresql+psycopg://', 'postgresql://'), connect_timeout=15)

with cloud_connection() as connection:
    with connection.cursor() as cursor:
        cursor.execute('SELECT count(*) FROM companies')
        if cursor.fetchone()[0]:
            raise RuntimeError('Cloud sync validation requires an empty dedicated School database; no records were changed')
        cursor.execute("SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name")
        tables = [row[0] for row in cursor.fetchall()]
        forbidden = [name for name in tables if name in {'production_batches','production_formulas','inventory_configurations','product_catalog_items','sales_records'}]
        assert not forbidden, forbidden
        assert {'companies','school_profiles','school_setup_progress','academic_years','academic_terms','school_records','industry_schema_migrations'} <= set(tables)
        results['cloudTables'] = tables
        results['tests'].append({'name': 'School-only cloud schema; no manufacturing tables', 'status': 'PASS'})

client = TestClient(app)
selected = client.put('/api/industry/selection', headers=headers, json={'industryProfile': 'SCHOOL_MANAGEMENT'})
assert selected.status_code == 200, selected.text
saved = client.put('/api/school/profile', headers=headers, json=profile_payload)
assert saved.status_code == 200, saved.text
academic = client.post('/api/school/academic-years', headers=headers, json={
    'name': '2026/2027', 'startDate': '2026-09-01', 'endDate': '2027-07-31',
    'periodType': 'TERMS', 'isActive': True,
    'periods': [{'name': 'Term 1', 'startDate': '2026-09-01', 'endDate': '2026-12-18', 'isCurrent': True}],
})
assert academic.status_code == 200, academic.text
first_sync = client.post('/api/school/sync/run', headers=headers)
assert first_sync.status_code == 200, first_sync.text
first_body = first_sync.json()
assert first_body['syncedCount'] >= 4 and first_body['pendingCount'] == 0 and first_body['syncState'] == 'SYNCED', first_body

with cloud_connection() as connection:
    with connection.cursor() as cursor:
        cursor.execute("SELECT school_name FROM school_profiles WHERE company_id='1'")
        assert cursor.fetchone()[0] == profile_payload['schoolName']
        cursor.execute("SELECT count(*) FROM academic_years WHERE company_id='1'")
        assert cursor.fetchone()[0] == 1
        cursor.execute("SELECT count(*) FROM academic_terms WHERE company_id='1'")
        assert cursor.fetchone()[0] == 1
results['tests'].append({'name': 'SQLite to Supabase profile and academic setup upload', 'status': 'PASS', 'uploaded': first_body['syncedCount']})

# A cloud-side update must return to SQLite when no local edit is pending.
with cloud_connection() as connection:
    with connection.cursor() as cursor:
        cursor.execute("UPDATE school_profiles SET school_name='Cloud Updated Academy', updated_at=CURRENT_TIMESTAMP + interval '5 minutes' WHERE company_id='1'")
    connection.commit()
pulled = client.post('/api/school/sync/run', headers=headers).json()
assert pulled['pulledCount'] >= 1 and pulled['conflictCount'] == 0, pulled
assert client.get('/api/school/setup', headers=headers).json()['profile']['schoolName'] == 'Cloud Updated Academy'
results['tests'].append({'name': 'Supabase to SQLite remote-newer update', 'status': 'PASS', 'downloaded': pulled['pulledCount']})

# Duplicate prevention: a no-change retry leaves one row per stable identifier.
retry = client.post('/api/school/sync/run', headers=headers).json()
with cloud_connection() as connection:
    with connection.cursor() as cursor:
        cursor.execute("SELECT count(*), count(DISTINCT id) FROM school_profiles WHERE company_id='1'")
        profile_counts = cursor.fetchone()
assert profile_counts == (1, 1) and retry['pendingCount'] == 0
results['tests'].append({'name': 'Idempotent retry and duplicate prevention', 'status': 'PASS'})

# Failed delivery retains the outbox; restoring connectivity delivers it.
created_class = client.post('/api/school/records/classes', headers=headers, json={
    'recordKey': 'Primary 1', 'active': True,
    'data': {'name': 'Primary 1', 'educationalLevel': 'PRIMARY', 'capacity': 35, 'campus': 'Main'},
})
assert created_class.status_code == 200, created_class.text
os.environ['CLOUD_DATABASE_URL'] = 'postgresql://invalid:invalid@127.0.0.1:1/invalid'
failed = client.post('/api/school/sync/run', headers=headers).json()
assert failed['syncState'] == 'SYNC_ERROR' and failed['pendingCount'] > 0, failed
os.environ['CLOUD_DATABASE_URL'] = cloud_url
recovered = client.post('/api/school/sync/run', headers=headers).json()
assert recovered['syncedCount'] >= 1 and recovered['pendingCount'] == 0, recovered
with cloud_connection() as connection:
    with connection.cursor() as cursor:
        cursor.execute("SELECT count(*) FROM school_records WHERE company_id='1' AND resource='classes' AND record_key='Primary 1'")
        assert cursor.fetchone()[0] == 1
results['tests'].append({'name': 'Failed request recovery and retained outbox', 'status': 'PASS'})

# A newer cloud edit and pending local edit are retained as an explicit conflict.
local_conflict = dict(profile_payload, schoolName='Local Pending Academy')
assert client.put('/api/school/profile', headers=headers, json=local_conflict).status_code == 200
with cloud_connection() as connection:
    with connection.cursor() as cursor:
        cursor.execute("UPDATE school_profiles SET school_name='Remote Pending Academy', updated_at=CURRENT_TIMESTAMP + interval '10 minutes' WHERE company_id='1'")
    connection.commit()
conflicted = client.post('/api/school/sync/run', headers=headers).json()
assert conflicted['syncState'] == 'CONFLICT' and conflicted['conflictCount'] >= 1 and conflicted['pendingCount'] >= 1, conflicted
assert client.get('/api/school/setup', headers=headers).json()['profile']['schoolName'] == 'Local Pending Academy'
with cloud_connection() as connection:
    with connection.cursor() as cursor:
        cursor.execute("SELECT school_name FROM school_profiles WHERE company_id='1'")
        assert cursor.fetchone()[0] == 'Remote Pending Academy'
results['tests'].append({'name': 'Remote-newer conflict detection without data overwrite', 'status': 'PASS'})

with sqlite3.connect(database) as local:
    local_profile = local.execute('SELECT school_name FROM school_profiles').fetchone()[0]
    pending_conflicts = local.execute("SELECT count(*) FROM sync_outbox WHERE status='PENDING' AND conflict_status='REMOTE_NEWER'").fetchone()[0]
assert local_profile == 'Local Pending Academy' and pending_conflicts >= 1
results['tests'].append({'name': 'SQLite persistence and conflict state after API restart boundary', 'status': 'PASS'})

# Remove only this script's synthetic company after all presence checks.
with cloud_connection() as connection:
    with connection.cursor() as cursor: cursor.execute("DELETE FROM companies WHERE id='1'")
    connection.commit()
results['syntheticCloudRecordsRemoved'] = True
results['completedAt'] = datetime.now(timezone.utc).isoformat()
output = Path('Validation Reports/Workspaces/school-cloud-sync-results.json')
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(json.dumps(results, indent=2))
print(json.dumps(results))
