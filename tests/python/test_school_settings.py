import json
import os
import sys
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

os.environ['LOCAL_DATABASE_URL'] = 'sqlite://'
os.environ['APP_ENV'] = 'testing'
os.environ['DEVICE_ACTIVATION_REQUIRED'] = 'false'
sys.path.insert(0, str(Path(__file__).parents[2] / 'services' / 'local-api'))

from app.main import (
    Base,
    Company,
    SchoolProfile,
    SchoolRecord,
    SyncOutboxModel,
    app,
    school_exam_result_sync_decision,
    validate_school_record_links,
)


@pytest.fixture()
def school_settings_engine(monkeypatch):
    test_engine = create_engine(
        'sqlite://',
        connect_args={'check_same_thread': False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(test_engine)
    monkeypatch.setattr('app.main.engine', test_engine)
    with Session(test_engine) as session:
        session.add(
            Company(
                id=1,
                registered_name='Test School',
                trading_name='Test School',
                category='Education',
                email='school@example.test',
                phone='0200000000',
                country='Ghana',
                address='Accra',
                currency='GHS',
                timezone='Africa/Accra',
                brand_color='#7146d9',
                industry_profile='SCHOOL_MANAGEMENT',
            )
        )
        session.add(
            SchoolProfile(
                id=str(uuid4()),
                company_id=1,
                school_name='Test School',
                school_type='BASIC_SCHOOL',
                school_levels_json='["PRIMARY"]',
                country='Ghana',
                region='Greater Accra',
                address='Accra',
                setup_status='COMPLETED',
            )
        )
        session.commit()
    yield test_engine
    test_engine.dispose()


def test_school_settings_records_validate_and_queue_for_sync(school_settings_engine):
    client = TestClient(app)
    headers = {'X-Role': 'HQ_ADMIN'}
    receipt_template = {
        'settingsType': 'RECEIPT_TEMPLATE',
        'receiptTemplate': {
            'accentColor': '#7146d9',
            'footerMessage': 'Thank you.',
            'showSchoolLogo': True,
            'showSchoolContact': True,
            'showSignatureLine': False,
        },
    }

    receipt = client.post(
        '/api/school/records/school-settings',
        headers=headers,
        json={'recordKey': 'RECEIPT_TEMPLATE', 'data': receipt_template},
    )
    assert receipt.status_code == 200, receipt.text
    assert receipt.json()['record']['data'] == receipt_template
    updated_template = {**receipt_template['receiptTemplate'], 'title': 'SCHOOL PAYMENT RECEIPT',
        'paperSize': 'A5', 'headerAlignment': 'left', 'logoSize': 80, 'fontSize': 12,
        'marginMm': 8, 'spacingMm': 3, 'showStudentInfo': True}
    updated = client.put(
        f"/api/school/records/school-settings/{receipt.json()['record']['id']}",
        headers=headers,
        json={'recordKey': 'RECEIPT_TEMPLATE', 'data': {**receipt_template, 'receiptTemplate': updated_template}},
    )
    assert updated.status_code == 200, updated.text
    reopened = TestClient(app).get('/api/school/records/school-settings', headers=headers)
    assert reopened.status_code == 200
    assert reopened.json()['records'][0]['data']['receiptTemplate'] == updated_template

    invalid = client.post(
        '/api/school/records/school-settings',
        headers=headers,
        json={
            'recordKey': 'INVALID',
            'data': {
                'settingsType': 'RECEIPT_TEMPLATE',
                'receiptTemplate': {'accentColor': 'purple'},
            },
        },
    )
    assert invalid.status_code == 422

    prospectus = client.post(
        '/api/school/records/prospectus',
        headers=headers,
        json={
            'recordKey': 'Primary Programme',
            'data': {
                'title': 'Primary Programme',
                'educationalLevel': 'PRIMARY',
                'academicYear': '2026/2027',
                'description': 'A broad primary curriculum.',
                'admissionRequirements': 'Birth certificate',
                'applicationDeadline': '',
            },
        },
    )
    assert prospectus.status_code == 200, prospectus.text

    allocation = client.post(
        '/api/school/records/class-book-allocations',
        headers=headers,
        json={
            'recordKey': 'Primary 1:English:Reader',
            'data': {
                'className': 'Primary 1',
                'subject': 'English',
                'bookTitle': 'English Reader',
                'isbn': '',
                'copies': 30,
                'notes': '',
            },
        },
    )
    assert allocation.status_code == 200, allocation.text
    listed = client.get(
        '/api/school/records/class-book-allocations', headers=headers,
    )
    assert listed.status_code == 200
    assert listed.json()['records'][0]['data']['copies'] == 30

    invalid_allocation = client.post(
        '/api/school/records/class-book-allocations',
        headers=headers,
        json={
            'recordKey': 'bad-quantity',
            'data': {
                'className': 'Primary 1',
                'subject': 'English',
                'bookTitle': 'English Reader',
                'copies': 0,
            },
        },
    )
    assert invalid_allocation.status_code == 422

    with Session(school_settings_engine) as session:
        entity_types = {
            row.entity_type for row in session.query(SyncOutboxModel).all()
        }
    assert entity_types == {
        'school_school_settings',
        'school_prospectus',
        'school_class_book_allocations',
    }


def test_prospectus_items_archive_and_restore_without_duplicate(school_settings_engine):
    client = TestClient(app)
    headers = {'X-Role': 'HQ_ADMIN'}
    payload = {
        'recordKey': 'Primary Programme',
        'data': {
            'title': 'Primary Programme',
            'educationalLevel': 'PRIMARY',
            'academicYear': '2026/2027',
            'description': 'A broad primary curriculum.',
            'items': [
                {
                    'label': 'Textbooks',
                    'quantity': 25,
                    'description': 'Core learning materials.',
                    'sortOrder': 0,
                },
                {
                    'label': 'Uniform',
                    'quantity': 2,
                    'description': 'Two sets per student.',
                    'sortOrder': 1,
                },
            ],
        },
    }

    created = client.post(
        '/api/school/records/prospectus', headers=headers, json=payload,
    )
    assert created.status_code == 200, created.text
    record = created.json()['record']
    assert record['data']['items'][0]['quantity'] == 25

    invalid = {
        **payload,
        'recordKey': 'Invalid Prospectus',
        'data': {
            **payload['data'],
            'items': [{**payload['data']['items'][0], 'quantity': 0}],
        },
    }
    assert client.post(
        '/api/school/records/prospectus', headers=headers, json=invalid,
    ).status_code == 422

    archived = client.delete(
        f"/api/school/records/prospectus/{record['id']}", headers=headers,
    )
    assert archived.status_code == 200, archived.text
    inactive = client.get(
        '/api/school/records/prospectus?include_inactive=true', headers=headers,
    )
    assert inactive.status_code == 200
    assert len(inactive.json()['records']) == 1
    assert inactive.json()['records'][0]['active'] is False

    restored = client.put(
        f"/api/school/records/prospectus/{record['id']}",
        headers=headers,
        json={**payload, 'active': True},
    )
    assert restored.status_code == 200, restored.text
    active = client.get('/api/school/records/prospectus', headers=headers)
    assert [item['id'] for item in active.json()['records']] == [record['id']]


def test_legacy_exam_results_keep_student_link_validation(school_settings_engine):
    with Session(school_settings_engine) as session:
        session.add_all([
            SchoolRecord(
                id='student-1',
                company_id=1,
                resource='students',
                record_key='STU-001',
                data_json='{"studentNumber":"STU-001"}',
                active=True,
                created_at='',
                updated_at='',
            ),
            SchoolRecord(
                id='exam-1',
                company_id=1,
                resource='examinations',
                record_key='Midyear',
                data_json='{"title":"Midyear"}',
                active=True,
                created_at='',
                updated_at='',
            ),
        ])
        session.commit()

        validate_school_record_links(
            session,
            1,
            'exam-results',
            {'examName': 'Midyear', 'studentNumber': 'STU-001'},
        )
        with pytest.raises(HTTPException) as error:
            validate_school_record_links(
                session,
                1,
                'exam-results',
                {'examName': 'Midyear', 'studentNumber': 'MISSING'},
            )
        assert error.value.status_code == 422

        # Composite submissions validate student membership through their examination rows.
        validate_school_record_links(
            session,
            1,
            'exam-results',
            {
                'submissionType': 'EXAM_RESULTS_SUBMISSION',
                'examinationId': 'exam-1',
                'results': [{'studentNumber': 'STU-001'}],
            },
        )


def test_examination_submission_requires_complete_class_and_publishes_immutably(
    school_settings_engine, monkeypatch,
):
    with Session(school_settings_engine) as session:
        seed_records = [
            SchoolRecord(
                id='exam-review',
                company_id=1,
                resource='examinations',
                record_key='Midyear Primary 1',
                data_json=json.dumps({
                    'title': 'Midyear Primary 1',
                    'className': 'Primary 1',
                    'subject': 'English',
                    'date': '2026-05-01',
                    'academicYear': '2025/2026',
                    'period': 'Term 2',
                }),
                active=True,
                created_at='',
                updated_at='',
            ),
            SchoolRecord(
                id='exam-student-1',
                company_id=1,
                resource='students',
                record_key='STU-001',
                data_json=json.dumps({
                    'studentNumber': 'STU-001',
                    'firstName': 'Ama',
                    'lastName': 'Mensah',
                    'className': 'Primary 1',
                }),
                active=True,
                created_at='',
                updated_at='',
            ),
            SchoolRecord(
                id='exam-student-2',
                company_id=1,
                resource='students',
                record_key='STU-002',
                data_json=json.dumps({
                    'studentNumber': 'STU-002',
                    'firstName': 'Kojo',
                    'lastName': 'Owusu',
                    'className': 'Primary 1',
                }),
                active=True,
                created_at='',
                updated_at='',
            ),
            SchoolRecord(
                id='grading-review',
                company_id=1,
                resource='grading',
                record_key='default',
                data_json=json.dumps({
                    'assessments': [
                        {'name': 'Class Test', 'weight': 40},
                        {'name': 'Final Exam', 'weight': 60},
                    ],
                    'gradeBoundaries': [
                        {'minimum': 0, 'maximum': 49, 'grade': 'F'},
                        {'minimum': 50, 'maximum': 100, 'grade': 'A'},
                    ],
                    'passMark': 50,
                }),
                active=True,
                created_at='',
                updated_at='',
            ),
        ]
        session.add_all(seed_records)
        session.commit()

    client = TestClient(app)
    from app.main import Owner, owner_sessions
    with Session(school_settings_engine) as session:
        owner = Owner(company_id=1, full_name='Test Owner', role='School Owner',
                      phone='0200000000', email='owner@example.test', password_hash='test-hash')
        session.add(owner)
        session.commit()
        owner_id = owner.id
    token = str(uuid4())
    monkeypatch.setitem(owner_sessions, token, owner_id)
    headers = {'X-Owner-Session': token}
    incomplete = {
        'recordKey': 'exam-review-submission',
        'data': {
            'submissionType': 'EXAM_RESULTS_SUBMISSION',
            'examinationId': 'exam-review',
            'status': 'DRAFT',
            'results': [{
                'studentNumber': 'STU-001',
                'scores': {'Class Test': 32, 'Final Exam': 54},
                'absent': False,
            }],
        },
    }
    unauthorized = client.post('/api/school/records/exam-results', headers={'X-Role': 'HQ_ADMIN'}, json=incomplete)
    assert unauthorized.status_code == 403
    created = client.post(
        '/api/school/records/exam-results', headers=headers, json=incomplete,
    )
    assert created.status_code == 200, created.text
    record = created.json()['record']
    failed_submit = client.put(
        f"/api/school/records/exam-results/{record['id']}",
        headers=headers,
        json={
            'recordKey': record['recordKey'],
            'data': {**record['data'], 'status': 'SUBMITTED'},
        },
    )
    assert failed_submit.status_code == 422
    assert 'every student' in failed_submit.text.lower()

    incomplete_scores = client.put(
        f"/api/school/records/exam-results/{record['id']}",
        headers=headers,
        json={
            'recordKey': record['recordKey'],
            'data': {
                **record['data'],
                'status': 'SUBMITTED',
                'results': [
                    {
                        'studentNumber': 'STU-001',
                        'scores': {'Class Test': 32, 'Final Exam': None},
                        'absent': False,
                    },
                    {
                        'studentNumber': 'STU-002',
                        'scores': {'Class Test': None, 'Final Exam': None},
                        'absent': True,
                    },
                ],
            },
        },
    )
    assert incomplete_scores.status_code == 422
    assert 'complete every assessment score' in incomplete_scores.text.lower()

    full_rows = [
        {
            'studentNumber': 'STU-001',
            'scores': {'Class Test': 32, 'Final Exam': 54},
            'absent': False,
        },
        {
            'studentNumber': 'STU-002',
            'scores': {'Class Test': None, 'Final Exam': None},
            'absent': True,
        },
    ]
    submitted = client.put(
        f"/api/school/records/exam-results/{record['id']}",
        headers=headers,
        json={
            'recordKey': record['recordKey'],
            'data': {
                **record['data'],
                'status': 'SUBMITTED',
                'results': full_rows,
            },
        },
    )
    assert submitted.status_code == 200, submitted.text
    assert submitted.json()['record']['data']['status'] == 'SUBMITTED'
    assert submitted.json()['record']['data']['assessmentSnapshot'] == [{'name': 'Class Test', 'weight': 40}, {'name': 'Final Exam', 'weight': 60}]
    assert submitted.json()['record']['data']['passMarkSnapshot'] == 50
    assert submitted.json()['record']['data']['results'][0]['score'] == 86
    assert submitted.json()['record']['data']['results'][1]['remark'] == 'Absent'

    from app.main import UserAccount, school_user_sessions
    headmaster_id = str(uuid4())
    with Session(school_settings_engine) as session:
        session.add(UserAccount(
            id=headmaster_id, company_id=1, branch_id='',
            username='exam-headmaster', email='exam-headmaster@example.invalid',
            full_name='Exam Headmaster', role='HEADMASTER',
            password_hash='test-hash', active=True,
            permissions_json=json.dumps(['examinations_review', 'examinations_approve', 'examinations_publish']),
        ))
        session.commit()
    headmaster_token = str(uuid4())
    monkeypatch.setitem(school_user_sessions, headmaster_token, headmaster_id)
    headmaster_headers = {'X-School-User-Session': headmaster_token}
    denied = client.put(
        f"/api/school/records/exam-results/{record['id']}",
        headers=headers,
        json={'recordKey': record['recordKey'], 'data': {**submitted.json()['record']['data'], 'status': 'APPROVED'}},
    )
    assert denied.status_code == 403, denied.text

    approved = client.put(
        f"/api/school/records/exam-results/{record['id']}",
        headers=headmaster_headers,
        json={
            'recordKey': record['recordKey'],
            'data': {**submitted.json()['record']['data'], 'status': 'APPROVED'},
        },
    )
    assert approved.status_code == 200, approved.text
    published = client.put(
        f"/api/school/records/exam-results/{record['id']}",
        headers=headmaster_headers,
        json={
            'recordKey': record['recordKey'],
            'data': {**approved.json()['record']['data'], 'status': 'PUBLISHED'},
        },
    )
    assert published.status_code == 200, published.text
    assert published.json()['record']['data']['reviewHistory'][-1]['status'] == 'PUBLISHED'
    immutable = client.put(
        f"/api/school/records/exam-results/{record['id']}",
        headers=headmaster_headers,
        json={
            'recordKey': record['recordKey'],
            'data': published.json()['record']['data'],
        },
    )
    assert immutable.status_code == 409


def test_result_sync_rejects_stale_regressions_and_preserves_valid_transitions():
    published = {
        'submissionType': 'EXAM_RESULTS_SUBMISSION',
        'status': 'PUBLISHED',
        'results': [{'studentNumber': 'STU-001', 'score': 85}],
    }
    stale_draft = {**published, 'status': 'DRAFT'}
    assert school_exam_result_sync_decision(published, stale_draft) == 'CONFLICT'
    assert school_exam_result_sync_decision(published, published.copy()) == 'UNCHANGED'
    assert school_exam_result_sync_decision(
        {'submissionType': 'EXAM_RESULTS_SUBMISSION', 'status': 'SUBMITTED'},
        {'submissionType': 'EXAM_RESULTS_SUBMISSION', 'status': 'APPROVED'},
    ) == 'ALLOW'
    assert school_exam_result_sync_decision(
        {'submissionType': 'EXAM_RESULTS_SUBMISSION', 'status': 'APPROVED'},
        {'submissionType': 'EXAM_RESULTS_SUBMISSION', 'status': 'SUBMITTED'},
    ) == 'CONFLICT'
