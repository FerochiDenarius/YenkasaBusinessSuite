import json
import os
import sys
from pathlib import Path

os.environ['LOCAL_DATABASE_URL'] = 'sqlite://'
os.environ['APP_ENV'] = 'testing'
os.environ['DEVICE_ACTIVATION_REQUIRED'] = 'false'
sys.path.insert(0, str(Path(__file__).parents[2] / 'services' / 'local-api'))
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.main import Base, Company, SchoolProfile, SchoolRecord, SyncOutboxModel, app


@pytest.fixture()
def admission_engine(monkeypatch):
    test_engine = create_engine('sqlite://', connect_args={'check_same_thread': False}, poolclass=StaticPool)
    Base.metadata.create_all(test_engine)
    monkeypatch.setattr('app.main.engine', test_engine)
    with Session(test_engine) as session:
        session.add(Company(id=1, registered_name='Test School', trading_name='Test School', category='Education', email='school@example.test', phone='0200000000', country='Ghana', address='Accra', currency='GHS', timezone='Africa/Accra', brand_color='#6d20dc', industry_profile='SCHOOL_MANAGEMENT'))
        session.add(SchoolProfile(id=str(uuid4()), company_id=1, school_name='Test School', school_type='BASIC_SCHOOL', school_levels_json='["PRIMARY"]', country='Ghana', region='Greater Accra', address='Accra', setup_status='COMPLETED'))
        session.add(SchoolRecord(id=str(uuid4()), company_id=1, resource='classes', record_key='Primary 1', data_json=json.dumps({'name':'Primary 1','educationalLevel':'PRIMARY','capacity':40}), active=True, created_at='2026-12-01T00:00:00Z', updated_at='2026-12-01T00:00:00Z'))
        session.commit()
    yield test_engine
    test_engine.dispose()


def admission_payload(student_number: str):
    return {
        'studentNumber': student_number, 'fullName': 'Ama Validation', 'firstName': 'Ama', 'lastName': 'Validation',
        'gender': 'Female', 'dateOfBirth': '2015-06-10', 'className': 'Primary 1', 'admissionDate': '2026-12-01',
        'academicYear': '2026/2027', 'term': 'Term 1', 'status': 'ACTIVE',
        'contacts': [{'fullName': 'Kofi Validation', 'phone': '0201112222', 'type': 'Guardian', 'primary': True}],
        'documents': [{'category': 'Birth Certificate', 'name': 'birth.pdf', 'type': 'application/pdf', 'size': 4, 'dataUrl': 'data:application/pdf;base64,VEVTVA=='}],
    }


def test_admission_completion_is_atomic_queued_and_duplicate_safe(admission_engine):
    client = TestClient(app); headers = {'X-Role': 'HQ_ADMIN'}
    generated = client.get('/api/school/admissions/next-student-number', headers=headers)
    assert generated.status_code == 200
    student_number = generated.json()['studentNumber']
    completed = client.post('/api/school/admissions/complete', headers=headers, json={'data': admission_payload(student_number)})
    assert completed.status_code == 200, completed.text
    assert completed.json()['student']['recordKey'] == student_number
    assert client.get('/api/school/records/students', headers=headers).json()['records'][0]['data']['fullName'] == 'Ama Validation'
    duplicate = client.post('/api/school/admissions/complete', headers=headers, json={'data': admission_payload(student_number)})
    assert duplicate.status_code == 409
    with Session(admission_engine) as session:
        assert session.query(SchoolRecord).filter_by(resource='students').count() == 1
        assert session.query(SchoolRecord).filter_by(resource='admissions').count() == 1
        assert {row.entity_type for row in session.query(SyncOutboxModel).all()} == {'school_students', 'school_admissions'}

