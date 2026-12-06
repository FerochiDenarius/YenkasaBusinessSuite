import json
import os
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import uuid4

os.environ.setdefault('LOCAL_DATABASE_URL', 'sqlite://')
os.environ.setdefault('APP_ENV', 'testing')
os.environ.setdefault('DEVICE_ACTIVATION_REQUIRED', 'false')
sys.path.insert(0, str(Path(__file__).parents[2] / 'services' / 'local-api'))

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.main import (
    Base,
    Company,
    Owner,
    SchoolProfile,
    SchoolRecord,
    StaffIdReservation,
    UserAccount,
    app,
)


@pytest.fixture
def staff_engine(monkeypatch, tmp_path):
    database_path = tmp_path / 'staff-id-tests.db'
    test_engine = create_engine(
        f'sqlite:///{database_path}',
        connect_args={'check_same_thread': False, 'timeout': 15},
    )
    Base.metadata.create_all(test_engine)
    monkeypatch.setattr('app.main.engine', test_engine)
    with Session(test_engine) as session:
        session.add(Company(
            id=1,
            registered_name='Valley International School',
            trading_name='Valley International School',
            category='Education',
            email='school@example.test',
            phone='+233200000000',
            country='Ghana',
            address='Accra',
            currency='GHS',
            timezone='Africa/Accra',
            brand_color='#123B70',
            industry_profile='SCHOOL_MANAGEMENT',
        ))
        session.add(SchoolProfile(
            id=str(uuid4()),
            company_id=1,
            school_name='Valley International School',
            school_abbreviation='VIS',
            school_type='BASIC_SCHOOL',
            school_levels_json='["PRIMARY"]',
            country='Ghana',
            region='Greater Accra',
            address='Accra',
            setup_status='COMPLETED',
        ))
        session.commit()
    yield test_engine
    test_engine.dispose()


def use_mock_cloud_ranges(monkeypatch):
    next_numbers = {}
    lock = threading.Lock()

    def reserve(_url, company_id, year):
        key = (company_id, year)
        with lock:
            start = next_numbers.get(key, 1)
            next_numbers[key] = start + 100
        return start, start + 99

    monkeypatch.delenv('SYNC_BACKEND_URL', raising=False)
    monkeypatch.delenv('DATABASE_URL', raising=False)
    monkeypatch.setenv('CLOUD_DATABASE_URL', 'postgresql://example.invalid/test')
    monkeypatch.setattr('app.main.reserve_cloud_staff_id_range', reserve)
    return reserve


def owner_headers(engine):
    from app.main import owner_sessions

    with Session(engine) as session:
        owner = Owner(
            company_id=1,
            full_name='Validation Owner',
            role='School Owner',
            phone='+233200000001',
            email='owner@example.test',
            password_hash='test-hash',
        )
        session.add(owner)
        session.commit()
        owner_id = owner.id
    token = str(uuid4())
    owner_sessions[token] = owner_id
    return {'X-Owner-Session': token}, token


def create_staff(client, name, role='Teacher', headers=None, manual_id='CLIENT-SUPPLIED'):
    response = client.post(
        '/api/school/records/teachers',
        headers=headers or {'X-Role': 'HQ_ADMIN'},
        json={
            'recordKey': manual_id,
            'data': {'fullName': name, 'role': role, 'staffNumber': manual_id},
        },
    )
    assert response.status_code == 200, response.text
    return response.json()['record']


def test_backend_generates_sequential_ids_and_preserves_existing_ids(staff_engine, monkeypatch):
    use_mock_cloud_ranges(monkeypatch)
    client = TestClient(app)
    headers = {'X-Role': 'HQ_ADMIN'}

    with Session(staff_engine) as session:
        legacy = SchoolRecord(
            id=str(uuid4()),
            company_id=1,
            resource='teachers',
            record_key='LEGACY-STAFF-14',
            data_json=json.dumps({'fullName': 'Existing Staff', 'staffNumber': 'LEGACY-STAFF-14'}),
            active=True,
        )
        session.add(legacy)
        session.commit()
        legacy_id = legacy.id

    first = create_staff(client, 'Ama Mensah', 'Teacher', headers)
    second = create_staff(client, 'Kojo Asare', 'Accountant', headers)
    year = first['data']['staffIdYear']
    assert first['id'] != second['id']
    assert first['recordKey'] == f'VIS-STF-{year}-0001'
    assert second['recordKey'] == f'VIS-STF-{year}-0002'
    assert first['data']['staffNumber'] == first['recordKey']
    assert first['data']['staffIdStatus'] == 'FINAL'

    attempted_change = client.put(
        f"/api/school/records/teachers/{first['id']}",
        headers=headers,
        json={
            'recordKey': 'FORGED-ID',
            'data': {
                'fullName': 'Ama Mensah Updated',
                'role': 'Headmaster',
                'staffNumber': 'FORGED-ID',
            },
        },
    )
    assert attempted_change.status_code == 200, attempted_change.text
    assert attempted_change.json()['record']['recordKey'] == first['recordKey']
    assert attempted_change.json()['record']['data']['staffNumber'] == first['recordKey']

    assert client.delete(
        f"/api/school/records/teachers/{first['id']}",
        headers=headers,
    ).status_code == 200
    third = create_staff(client, 'Esi Owusu', 'Teacher', headers)
    assert third['recordKey'] == f'VIS-STF-{year}-0003'

    with Session(staff_engine) as session:
        unchanged = session.get(SchoolRecord, legacy_id)
        assert unchanged.record_key == 'LEGACY-STAFF-14'
        assert json.loads(unchanged.data_json)['staffNumber'] == 'LEGACY-STAFF-14'
        duplicate = SchoolRecord(
            id=str(uuid4()),
            company_id=1,
            resource='teachers',
            record_key=second['recordKey'],
            data_json='{"fullName":"Duplicate"}',
            active=True,
        )
        session.add(duplicate)
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()


def test_ids_are_scoped_by_organization_and_registration_year(staff_engine, monkeypatch):
    use_mock_cloud_ranges(monkeypatch)
    from app.main import allocate_school_staff_id

    with Session(staff_engine) as session:
        first_school, first_status = allocate_school_staff_id(session, 1, 'VIS', 2026)
        second_school, second_status = allocate_school_staff_id(session, 2, 'JIS', 2026)
        next_year, next_year_status = allocate_school_staff_id(session, 1, 'VIS', 2027)
        session.commit()

    assert (first_school, first_status) == ('VIS-STF-2026-0001', 'FINAL')
    assert (second_school, second_status) == ('JIS-STF-2026-0001', 'FINAL')
    assert (next_year, next_year_status) == ('VIS-STF-2027-0001', 'FINAL')
    with Session(staff_engine) as session:
        ranges = session.query(StaffIdReservation).all()
        assert {(item.company_id, item.registration_year) for item in ranges} == {
            (1, 2026), (1, 2027), (2, 2026),
        }


def test_offline_staff_ids_finalize_during_sync_and_follow_account_link(staff_engine, monkeypatch):
    from app.main import owner_sessions

    monkeypatch.delenv('SYNC_BACKEND_URL', raising=False)
    monkeypatch.delenv('DATABASE_URL', raising=False)
    monkeypatch.delenv('CLOUD_DATABASE_URL', raising=False)
    client = TestClient(app)
    headers, token = owner_headers(staff_engine)
    try:
        provisional = create_staff(client, 'Offline Teacher', headers=headers)
        assert provisional['data']['staffIdStatus'] == 'PROVISIONAL'
        assert provisional['recordKey'].startswith('PROV-STF-')

        account_response = client.post('/api/school/users', headers=headers, json={
            'fullName': 'Offline Teacher',
            'username': 'offline.teacher',
            'email': '',
            'phone': '',
            'role': 'TEACHER',
            'staffId': 'MANUAL-ACCOUNT-ID',
            'staffRecordId': provisional['id'],
            'position': 'Teacher',
            'department': 'Teaching',
            'password': 'TeacherPass123',
            'active': True,
        })
        assert account_response.status_code == 200, account_response.text
        assert account_response.json()['staffId'] == provisional['recordKey']

        role_change = client.patch(
            f"/api/school/users/{account_response.json()['id']}",
            headers=headers,
            json={'role': 'ACCOUNTANT', 'staffId': 'ROLE-CHANGE-MUST-NOT-EDIT-ID'},
        )
        assert role_change.status_code == 200, role_change.text
        assert role_change.json()['staffId'] == provisional['recordKey']

        year = provisional['data']['staffIdYear']
        use_mock_cloud_ranges(monkeypatch)
        uploaded = []

        def fake_pull(_session, _company_id, _cloud_url):
            return 0, 0

        def fake_sync(session, entries, _cloud_url):
            for entry in entries:
                uploaded.append(json.loads(entry.payload_json))
                entry.status = 'SYNCED'
            return len(entries)

        monkeypatch.setattr('app.main.ensure_school_cloud_schema', lambda _cloud_url: None)
        monkeypatch.setattr('app.main.pull_school_cloud_changes', fake_pull)
        monkeypatch.setattr('app.main.sync_school_outbox_entries', fake_sync)
        sync = client.post('/api/school/sync/run', headers=headers)
        assert sync.status_code == 200, sync.text
        assert sync.json().get('finalizedStaffIds') == 1, sync.text

        with Session(staff_engine) as session:
            record = session.get(SchoolRecord, provisional['id'])
            account = session.get(UserAccount, account_response.json()['id'])
            assert record.record_key == f'VIS-STF-{year}-0001'
            assert record.data_json
            assert account.staff_record_id == provisional['id']
            assert account.staff_id == record.record_key
        assert any(
            entry.get('recordKey') == f'VIS-STF-{year}-0001'
            for entry in uploaded
        )
    finally:
        owner_sessions.pop(token, None)


def test_concurrent_staff_registration_has_unique_ids(staff_engine, monkeypatch):
    use_mock_cloud_ranges(monkeypatch)
    client = TestClient(app)
    headers = {'X-Role': 'HQ_ADMIN'}

    def register(index):
        return create_staff(client, f'Concurrent Staff {index}', headers=headers)['recordKey']

    with ThreadPoolExecutor(max_workers=8) as pool:
        ids = list(pool.map(register, range(16)))

    assert len(set(ids)) == 16
    assert all(staff_id.startswith('VIS-STF-') for staff_id in ids)
    assert sorted(int(staff_id.rsplit('-', 1)[1]) for staff_id in ids) == list(range(1, 17))
