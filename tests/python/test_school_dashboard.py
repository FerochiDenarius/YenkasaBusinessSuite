import json
import sys
from datetime import datetime, timedelta
from pathlib import Path
from uuid import uuid4
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session as DbSession

LOCAL_API = Path(__file__).parents[2] / 'services' / 'local-api'
sys.path.insert(0, str(LOCAL_API))

from app.main import (  # noqa: E402
    AcademicTerm,
    AcademicYear,
    AuditLog,
    Base,
    Company,
    Owner,
    SchoolFeeLegacyBalance,
    SchoolFeePayment,
    SchoolFeePaymentAllocation,
    SchoolFeePaymentReversal,
    SchoolProfile,
    SchoolRecord,
    UserAccount,
    app,
    owner_sessions,
    school_user_sessions,
)
import app.main as main_module  # noqa: E402
import app.school_dashboard as dashboard_module  # noqa: E402


def add_record(session, company_id, resource, record_key, data, created_at='2026-09-01T00:00:00Z'):
    row = SchoolRecord(
        id=str(uuid4()),
        company_id=company_id,
        resource=resource,
        record_key=record_key,
        data_json=json.dumps(data),
        active=True,
        created_at=created_at,
        updated_at=created_at,
    )
    session.add(row)
    session.flush()
    return row


def create_dashboard_system(monkeypatch, tmp_path, *, seed=True):
    test_engine = create_engine(
        f"sqlite:///{tmp_path / 'school-dashboard.sqlite'}",
        connect_args={'check_same_thread': False},
    )
    Base.metadata.create_all(test_engine)
    monkeypatch.setattr(main_module, 'engine', test_engine)
    monkeypatch.setattr(dashboard_module, 'engine', test_engine)

    company = Company(
        id=1,
        registered_name='Dashboard Validation School',
        trading_name='Dashboard Validation School',
        category='Education',
        email='dashboard@example.invalid',
        phone='+233200000000',
        country='Ghana',
        address='Accra',
        currency='GHS',
        timezone='Africa/Accra',
        brand_color='#7146d9',
        industry_profile='SCHOOL_MANAGEMENT',
    )
    token = f'dashboard-test-{uuid4()}'
    owner_sessions[token] = 1
    system = {
        'engine': test_engine,
        'headers': {'X-Owner-Session': token},
        'client': TestClient(app),
        'ids': {},
    }

    with DbSession(test_engine) as session:
        session.add_all([
            company,
            Owner(
                id=1,
                company_id=1,
                full_name='Dashboard Owner',
                role='School Owner',
                phone='+233200000000',
                email='owner@example.invalid',
                password_hash='test-hash',
            ),
            SchoolProfile(
                id=str(uuid4()),
                company_id=1,
                school_name='Valley International School',
                school_abbreviation='VIS',
                school_type='BASIC_SCHOOL',
                school_levels_json=json.dumps(['PRIMARY', 'JUNIOR_HIGH']),
                country='Ghana',
                region='Greater Accra',
                address='Accra',
            ),
        ])
        if seed:
            year_id, term_id = str(uuid4()), str(uuid4())
            session.add_all([
                AcademicYear(
                    id=year_id,
                    company_id=1,
                    name='2026/2027',
                    start_date='2026-09-01',
                    end_date='2027-07-31',
                    active=True,
                ),
                AcademicTerm(
                    id=term_id,
                    company_id=1,
                    academic_year_id=year_id,
                    name='Term 1',
                    start_date='2026-09-01',
                    end_date='2026-12-20',
                    active=True,
                    is_current=True,
                ),
            ])
            class_primary = add_record(
                session, 1, 'classes', 'Primary 1',
                {'name': 'Primary 1', 'educationalLevel': 'PRIMARY'},
            )
            add_record(
                session, 1, 'classes', 'JHS 1',
                {'name': 'JHS 1', 'educationalLevel': 'JUNIOR_HIGH'},
            )
            add_record(session, 1, 'subjects', 'MATH', {'name': 'Mathematics', 'code': 'MATH'})
            add_record(session, 1, 'teachers', 'VIS-STF-2026-0001', {
                'fullName': 'Validation Teacher',
                'staffNumber': 'VIS-STF-2026-0001',
                'status': 'ACTIVE',
            })

            students = []
            for number, class_name in (
                ('VIS-STD-2026-0001', 'Primary 1'),
                ('VIS-STD-2026-0002', 'Primary 1'),
                ('VIS-STD-2026-0003', 'JHS 1'),
                ('VIS-STD-2026-0004', 'JHS 1'),
            ):
                students.append(add_record(
                    session, 1, 'students', number,
                    {'studentNumber': number, 'fullName': f'Student {number[-1]}', 'className': class_name, 'status': 'ACTIVE'},
                ))
            session.flush()
            rejected_student = students[3]
            add_record(session, 1, 'admissions', 'ADM-REJECTED', {
                'status': 'REJECTED',
                'studentRecordId': rejected_student.id,
                'studentNumber': rejected_student.record_key,
            })
            add_record(session, 1, 'admissions', 'ADM-PENDING', {
                'status': 'PENDING',
                'applicantName': 'Pending Applicant',
            })
            active_student_ids = [student.id for student in students[:3]]

            today = datetime.now(ZoneInfo('Africa/Accra')).date()
            attendance_student = students[0]
            add_record(session, 1, 'attendance', 'ATT-OLD', {
                'date': today.isoformat(),
                'studentNumber': attendance_student.record_key,
                'status': 'PRESENT',
            }, created_at=f'{today.isoformat()}T07:00:00Z')
            add_record(session, 1, 'attendance', 'ATT-NEW', {
                'date': today.isoformat(),
                'studentNumber': attendance_student.record_key,
                'status': 'ABSENT',
            }, created_at=f'{today.isoformat()}T08:00:00Z')
            add_record(session, 1, 'attendance', 'ATT-LATE', {
                'date': today.isoformat(),
                'studentNumber': students[1].record_key,
                'status': 'LATE',
            }, created_at=f'{today.isoformat()}T08:30:00Z')
            add_record(session, 1, 'attendance', 'ATT-REJECTED', {
                'date': today.isoformat(),
                'studentNumber': rejected_student.record_key,
                'status': 'PRESENT',
            }, created_at=f'{today.isoformat()}T08:45:00Z')

            exam_date = today + timedelta(days=3)
            add_record(session, 1, 'examinations', 'Midterm Examination', {
                'title': 'Midterm Examination',
                'className': 'Primary 1',
                'subject': 'Mathematics',
                'date': exam_date.isoformat(),
            })
            current_fee_one = add_record(session, 1, 'fees', 'FEE-ONE', {
                'studentNumber': students[0].record_key,
                'studentRecordId': students[0].id,
                'className': 'Primary 1',
                'feeName': 'Tuition',
                'amountPesewas': 10000,
                'academicYearId': year_id,
                'termId': term_id,
            })
            current_fee_two = add_record(session, 1, 'fees', 'FEE-TWO', {
                'studentNumber': students[1].record_key,
                'studentRecordId': students[1].id,
                'className': 'Primary 1',
                'feeName': 'Tuition',
                'amountPesewas': 5000,
                'academicYearId': year_id,
                'termId': term_id,
            })
            add_record(session, 1, 'fees', 'FEE-OLD-PERIOD', {
                'studentNumber': students[0].record_key,
                'studentRecordId': students[0].id,
                'className': 'Primary 1',
                'feeName': 'Old tuition',
                'amountPesewas': 99000,
                'academicYearId': str(uuid4()),
                'termId': str(uuid4()),
            })
            session.add(SchoolFeeLegacyBalance(
                id=str(uuid4()),
                company_id=1,
                fee_record_id=current_fee_one.id,
                amount_pesewas=1000,
                created_at='2026-09-01T00:00:00Z',
            ))
            completed_payment_id = str(uuid4())
            reversed_payment_id = str(uuid4())
            session.add_all([
                SchoolFeePayment(
                    id=completed_payment_id,
                    company_id=1,
                    student_id=students[0].id,
                    academic_year_id=year_id,
                    term_id=term_id,
                    receipt_number='VIS-RCP-2026-TEST-0001',
                    amount_pesewas=3000,
                    method='cash',
                    transaction_reference='',
                    notes='',
                    cashier_id='owner',
                    cashier_name='Dashboard Owner',
                    installation_id='test-install',
                    idempotency_key='dashboard-payment-completed',
                    payload_fingerprint='a' * 64,
                    status='COMPLETED',
                    snapshot_json='{}',
                    created_at='2026-09-01T00:00:00Z',
                ),
                SchoolFeePayment(
                    id=reversed_payment_id,
                    company_id=1,
                    student_id=students[1].id,
                    academic_year_id=year_id,
                    term_id=term_id,
                    receipt_number='VIS-RCP-2026-TEST-0002',
                    amount_pesewas=5000,
                    method='cash',
                    transaction_reference='',
                    notes='',
                    cashier_id='owner',
                    cashier_name='Dashboard Owner',
                    installation_id='test-install',
                    idempotency_key='dashboard-payment-reversed',
                    payload_fingerprint='b' * 64,
                    status='REVERSED',
                    snapshot_json='{}',
                    created_at='2026-09-01T00:00:00Z',
                ),
            ])
            session.flush()
            session.add_all([
                SchoolFeePaymentAllocation(
                    id=str(uuid4()),
                    company_id=1,
                    payment_id=completed_payment_id,
                    fee_record_id=current_fee_one.id,
                    amount_pesewas=3000,
                    created_at='2026-09-01T00:00:00Z',
                ),
                SchoolFeePaymentAllocation(
                    id=str(uuid4()),
                    company_id=1,
                    payment_id=reversed_payment_id,
                    fee_record_id=current_fee_two.id,
                    amount_pesewas=5000,
                    created_at='2026-09-01T00:00:00Z',
                ),
                SchoolFeePaymentReversal(
                    id=str(uuid4()),
                    company_id=1,
                    payment_id=reversed_payment_id,
                    reason='Synthetic validation reversal',
                    reversed_by='owner',
                    reversed_by_name='Dashboard Owner',
                    created_at='2026-09-02T00:00:00Z',
                ),
            ])
            session.add_all([
                AuditLog(
                    id=str(uuid4()),
                    company_id=1,
                    branch_id='',
                    actor_user_id='owner',
                    action='school_students_created',
                    target_user_id=students[0].id,
                    created_at='2026-09-03T00:00:00Z',
                ),
                AuditLog(
                    id=str(uuid4()),
                    company_id=1,
                    branch_id='',
                    actor_user_id='owner',
                    action='school_fee_payment_created',
                    target_user_id=completed_payment_id,
                    created_at='2026-09-04T00:00:00Z',
                ),
            ])
            other_company = Company(
                id=2,
                registered_name='Other School',
                trading_name='Other School',
                category='Education',
                email='other@example.invalid',
                phone='+233200000001',
                country='Ghana',
                address='Kumasi',
                currency='GHS',
                timezone='Africa/Accra',
                brand_color='#123456',
                industry_profile='SCHOOL_MANAGEMENT',
            )
            session.add(other_company)
            add_record(session, 2, 'students', 'OTHER-STD-1', {
                'studentNumber': 'OTHER-STD-1',
                'className': 'Other Class',
                'status': 'ACTIVE',
            })
            add_record(session, 2, 'teachers', 'OTHER-STF-1', {'fullName': 'Other Teacher'})
            system['ids'] = {
                'year': year_id,
                'term': term_id,
                'activeStudents': active_student_ids,
                'rejectedStudent': rejected_student.id,
                'primaryClass': class_primary.id,
            }
        session.commit()

    return system


@pytest.fixture
def dashboard_system(monkeypatch, tmp_path):
    system = create_dashboard_system(monkeypatch, tmp_path)
    try:
        yield system
    finally:
        owner_sessions.pop(system['headers']['X-Owner-Session'], None)
        test_tokens = [
            token for token in school_user_sessions
            if token.startswith('dashboard-staff-test-')
        ]
        for token in test_tokens:
            school_user_sessions.pop(token, None)
        system['engine'].dispose()


@pytest.fixture
def empty_dashboard_system(monkeypatch, tmp_path):
    system = create_dashboard_system(monkeypatch, tmp_path, seed=False)
    try:
        yield system
    finally:
        owner_sessions.pop(system['headers']['X-Owner-Session'], None)
        system['engine'].dispose()


def test_dashboard_aggregates_school_records_and_company_scope(dashboard_system):
    response = dashboard_system['client'].get(
        '/api/school/dashboard',
        headers=dashboard_system['headers'],
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload['school']['name'] == 'Valley International School'
    assert payload['academicPeriod'] == {
        'academicYear': '2026/2027',
        'term': 'Term 1',
    }
    assert payload['studentCount'] == 3
    assert payload['enrolmentByLevel'] == [
        {'level': 'PRIMARY', 'count': 2},
        {'level': 'JUNIOR_HIGH', 'count': 1},
    ]
    assert payload['staffCount'] == 1
    assert payload['classCount'] == 2
    assert payload['subjectCount'] == 1
    assert payload['upcomingEvents'][0]['title'] == 'Midterm Examination'
    assert 'Fee payment recorded' in [item['title'] for item in payload['recentActivities']]


def test_dashboard_deduplicates_attendance_and_distinguishes_unrecorded(dashboard_system):
    response = dashboard_system['client'].get(
        '/api/school/dashboard',
        headers=dashboard_system['headers'],
    )

    assert response.status_code == 200
    payload = response.json()
    today = payload['attendance']['today']
    assert today['totalStudents'] == 3
    assert today['recorded'] == 2
    assert today['present'] == 0
    assert today['absent'] == 1
    assert today['late'] == 1
    assert today['excused'] == 0
    assert today['unrecorded'] == 1
    assert today['attendanceRatePercent'] == 50.0
    assert len(payload['attendance']['weekly']) == 7


def test_dashboard_uses_active_period_and_ledger_reversals(dashboard_system):
    response = dashboard_system['client'].get(
        '/api/school/dashboard',
        headers=dashboard_system['headers'],
    )

    assert response.status_code == 200
    financial = response.json()['financial']
    assert financial == {
        'available': True,
        'academicYear': '2026/2027',
        'term': 'Term 1',
        'assignedPesewas': 15000,
        'collectedPesewas': 4000,
        'outstandingPesewas': 11000,
    }


def test_dashboard_requires_dashboard_permission_and_filters_staff_data(dashboard_system):
    with DbSession(dashboard_system['engine']) as session:
        no_dashboard_id = str(uuid4())
        teacher_id = str(uuid4())
        session.add_all([
            UserAccount(
                id=no_dashboard_id,
                company_id=1,
                branch_id='',
                username='no-dashboard',
                email='no-dashboard@example.invalid',
                full_name='No Dashboard',
                role='TEACHER',
                password_hash='test-hash',
                active=True,
                permissions_json=json.dumps(['students_view']),
            ),
            UserAccount(
                id=teacher_id,
                company_id=1,
                branch_id='',
                username='dashboard-teacher',
                email='teacher@example.invalid',
                full_name='Dashboard Teacher',
                role='TEACHER',
                password_hash='test-hash',
                active=True,
                permissions_json=json.dumps([
                    'school_dashboard_view',
                    'students_view',
                    'attendance_view',
                ]),
            ),
        ])
        session.commit()

    denied_token = f'dashboard-staff-test-{uuid4()}'
    school_user_sessions[denied_token] = no_dashboard_id
    denied = dashboard_system['client'].get(
        '/api/school/dashboard',
        headers={'X-School-User-Session': denied_token},
    )
    assert denied.status_code == 403

    teacher_token = f'dashboard-staff-test-{uuid4()}'
    school_user_sessions[teacher_token] = teacher_id
    teacher = dashboard_system['client'].get(
        '/api/school/dashboard',
        headers={'X-School-User-Session': teacher_token},
    )
    assert teacher.status_code == 200
    payload = teacher.json()
    assert payload['studentCount'] == 3
    assert 'attendance' in payload
    assert 'staffCount' not in payload
    assert 'classCount' not in payload
    assert 'subjectCount' not in payload
    assert 'financial' not in payload
    assert payload['upcomingEvents'] == []


def test_cashier_sees_financial_aggregate_without_student_details(dashboard_system):
    with DbSession(dashboard_system['engine']) as session:
        user_id = str(uuid4())
        session.add(UserAccount(
            id=user_id,
            company_id=1,
            branch_id='',
            username='dashboard-cashier',
            email='cashier@example.invalid',
            full_name='Dashboard Cashier',
            role='CASHIER',
            password_hash='test-hash',
            active=True,
            permissions_json=json.dumps([
                'school_dashboard_view',
                'school_fees_view',
                'school_payments_view',
            ]),
        ))
        session.commit()
    token = f'dashboard-staff-test-{uuid4()}'
    school_user_sessions[token] = user_id
    try:
        response = dashboard_system['client'].get(
            '/api/school/dashboard',
            headers={'X-School-User-Session': token},
        )
    finally:
        school_user_sessions.pop(token, None)

    assert response.status_code == 200
    payload = response.json()
    assert payload['financial']['collectedPesewas'] == 4000
    assert payload['financial']['outstandingPesewas'] == 11000
    assert 'studentCount' not in payload
    assert 'enrolmentByLevel' not in payload
    assert 'attendance' not in payload
    assert 'staffCount' not in payload


def test_dashboard_rejects_anonymous_and_keeps_financial_data_hidden(empty_dashboard_system):
    anonymous = empty_dashboard_system['client'].get('/api/school/dashboard')
    assert anonymous.status_code == 401

    with DbSession(empty_dashboard_system['engine']) as session:
        user_id = str(uuid4())
        session.add(UserAccount(
            id=user_id,
            company_id=1,
            branch_id='',
            username='dashboard-only',
            email='dashboard-only@example.invalid',
            full_name='Dashboard Only',
            role='TEACHER',
            password_hash='test-hash',
            active=True,
            permissions_json=json.dumps(['school_dashboard_view']),
        ))
        session.commit()
    token = f'dashboard-staff-test-{uuid4()}'
    school_user_sessions[token] = user_id
    try:
        response = empty_dashboard_system['client'].get(
            '/api/school/dashboard',
            headers={'X-School-User-Session': token},
        )
    finally:
        school_user_sessions.pop(token, None)
    assert response.status_code == 200
    payload = response.json()
    assert 'studentCount' not in payload
    assert 'financial' not in payload
    assert payload['recentActivities'] == []
    assert payload['upcomingEvents'] == []


def test_dashboard_empty_school_returns_empty_and_not_zero_percent(empty_dashboard_system):
    response = empty_dashboard_system['client'].get(
        '/api/school/dashboard',
        headers=empty_dashboard_system['headers'],
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload['studentCount'] == 0
    assert payload['staffCount'] == 0
    assert payload['classCount'] == 0
    assert payload['subjectCount'] == 0
    assert payload['enrolmentByLevel'] == [
        {'level': 'PRIMARY', 'count': 0},
        {'level': 'JUNIOR_HIGH', 'count': 0},
    ]
    assert payload['attendance']['today']['hasRecords'] is False
    assert payload['attendance']['today']['attendanceRatePercent'] is None
    assert payload['financial']['available'] is False
    assert payload['recentActivities'] == []
    assert payload['upcomingEvents'] == []


def test_report_context_requires_session_and_limits_school_data(dashboard_system):
    endpoint = '/api/school/report-context'
    client = dashboard_system['client']
    assert client.get(endpoint).status_code == 401
    payload = client.get(endpoint, headers=dashboard_system['headers'])
    assert payload.status_code == 200
    assert payload.json()['profile']['schoolName']
    assert payload.json()['academicYears']
    assert {row['companyId'] for row in payload.json()['academicYears']} == {1}

    with DbSession(dashboard_system['engine']) as session:
        for suffix, permissions in [('reader', ['school_reports_view']), ('denied', ['students_view'])]:
            user_id = str(uuid4())
            session.add(UserAccount(
                id=user_id, company_id=1, branch_id='', username=f'report-{suffix}',
                email=f'report-{suffix}@example.invalid', full_name=f'Report {suffix}',
                role='TEACHER', password_hash='test-hash', active=True,
                permissions_json=json.dumps(permissions),
            ))
            school_user_sessions[f'dashboard-staff-test-report-{suffix}'] = user_id
        session.commit()

    assert client.get(endpoint, headers={
        'X-School-User-Session': 'dashboard-staff-test-report-reader',
    }).status_code == 200
    assert client.get(endpoint, headers={
        'X-School-User-Session': 'dashboard-staff-test-report-denied',
    }).status_code == 403
