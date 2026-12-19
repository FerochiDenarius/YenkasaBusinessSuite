import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session as DbSession

LOCAL_API = Path(__file__).parents[2] / 'services' / 'local-api'
sys.path.insert(0, str(LOCAL_API))

from app.main import (  # noqa: E402
    AcademicTerm,
    AcademicYear,
    Base,
    Company,
    InstallationIdentity,
    Owner,
    SchoolFeeCollectionAuthority,
    SchoolFeePayment,
    SchoolProfile,
    SchoolRecord,
    SyncOutboxModel,
    UserAccount,
    app,
    owner_sessions,
    sync_school_outbox_entries,
)
import app.main as main_module  # noqa: E402
from app import school_fees, school_dashboard  # noqa: E402


@pytest.fixture
def fee_system(monkeypatch, tmp_path):
    test_engine = create_engine(
        f"sqlite:///{tmp_path / 'school-fees.sqlite'}",
        connect_args={'check_same_thread': False},
    )
    Base.metadata.create_all(test_engine)
    monkeypatch.setattr(main_module, 'engine', test_engine)
    monkeypatch.setattr(school_fees, 'engine', test_engine)
    monkeypatch.setattr(school_dashboard, 'engine', test_engine)
    monkeypatch.setattr(school_fees, 'get_installation_id', lambda _session: 'install-a')
    for key in ('SYNC_BACKEND_URL', 'DATABASE_URL', 'CLOUD_DATABASE_URL'):
        monkeypatch.setenv(key, '')

    company = Company(
        id=1,
        registered_name='Validation School',
        trading_name='Validation School',
        category='Education',
        email='validation@example.invalid',
        phone='+233200000000',
        country='Ghana',
        address='Accra',
        currency='GHS',
        timezone='Africa/Accra',
        brand_color='#123B70',
        industry_profile='SCHOOL_MANAGEMENT',
    )
    year_id, term_id, student_id, fee_id = (str(uuid4()) for _ in range(4))
    with DbSession(test_engine) as session:
        session.add_all([
            company,
            Owner(
                id=1,
                company_id=1,
                full_name='Validation Owner',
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
                country='Ghana',
                region='Greater Accra',
                address='Accra',
            ),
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
            SchoolRecord(
                id=student_id,
                company_id=1,
                resource='students',
                record_key='VIS-STD-2026-0001',
                data_json=json.dumps({
                    'fullName': 'Synthetic Student',
                    'className': 'Primary 1',
                    'status': 'ACTIVE',
                }),
                active=True,
                created_at='2026-09-01T00:00:00Z',
                updated_at='2026-09-01T00:00:00Z',
            ),
            SchoolRecord(
                id=str(uuid4()),
                company_id=1,
                resource='classes',
                record_key='Primary 1',
                data_json=json.dumps({'name': 'Primary 1'}),
                active=True,
                created_at='2026-09-01T00:00:00Z',
                updated_at='2026-09-01T00:00:00Z',
            ),
            SchoolRecord(
                id=fee_id,
                company_id=1,
                resource='fees',
                record_key='FEE-SYNTHETIC-001',
                data_json=json.dumps({
                    'studentNumber': 'VIS-STD-2026-0001',
                    'studentRecordId': student_id,
                    'className': 'Primary 1',
                    'feeName': 'Tuition',
                    'amountPesewas': 10000,
                    'paidAmount': 10,
                    'academicYearId': year_id,
                    'termId': term_id,
                }),
                active=True,
                created_at='2026-09-01T00:00:00Z',
                updated_at='2026-09-01T00:00:00Z',
            ),
            InstallationIdentity(
                id='local-installation',
                installation_id='install-a',
                created_at='2026-09-01T00:00:00Z',
            ),
        ])
        session.commit()

    token = f'fee-test-{uuid4()}'
    owner_sessions[token] = 1
    try:
        yield {
            'engine': test_engine,
            'headers': {'X-Owner-Session': token},
            'year_id': year_id,
            'term_id': term_id,
            'student_id': student_id,
            'fee_id': fee_id,
            'client': TestClient(app),
        }
    finally:
        owner_sessions.pop(token, None)
        test_engine.dispose()


def payment_payload(system, *, key='payment-request-0001', amount=3500):
    return {
        'student_id': system['student_id'],
        'academic_year_id': system['year_id'],
        'term_id': system['term_id'],
        'fee_ids': [system['fee_id']],
        'amount_pesewas': amount,
        'method': 'cash',
        'idempotency_key': key,
    }


def test_fee_template_targets_students_and_preserves_existing_obligations(fee_system):
    system = fee_system
    client, headers = system['client'], system['headers']
    selected_id, other_id, template_id, next_term_id = (str(uuid4()) for _ in range(4))
    with DbSession(system['engine']) as session:
        for student_id, class_name, stream in (
            (selected_id, 'Primary 2', 'A'),
            (other_id, 'Primary 2', 'B'),
        ):
            session.add(SchoolRecord(
                id=student_id, company_id=1, resource='students', record_key=student_id,
                data_json=json.dumps({'fullName': student_id, 'className': class_name, 'stream': stream}),
                active=True,
            ))
        session.add(AcademicTerm(
            id=next_term_id, company_id=1, academic_year_id=system['year_id'],
            name='Term 2', start_date='2027-01-01', end_date='2027-03-31',
        ))
        config = {
            'settingsType': 'FEE_STRUCTURE', 'academicYearId': system['year_id'],
            'termId': system['term_id'], 'className': 'Primary 2', 'stream': 'A',
            'studentIds': [selected_id],
            'items': [{'description': 'Exam Fee', 'amountPesewas': 6000, 'frequency': 'TERM'}],
        }
        session.add(SchoolRecord(
            id=template_id, company_id=1, resource='school-settings',
            record_key='FIXTURE-TEMPLATE', data_json=json.dumps(config), active=True,
        ))
        session.commit()

    def get_statement(student_id, term_id):
        response = client.get(
            f'/api/school/fees/students/{student_id}/statement',
            params={'academic_year_id': system['year_id'], 'term_id': term_id}, headers=headers,
        )
        assert response.status_code == 200, response.text
        return response.json()

    route = f'/api/school/fees/templates/{template_id}/apply'
    assert client.post(route, headers=headers).json() == {'created': 1, 'skipped': 0}
    with DbSession(system['engine']) as session:
        config['items'][0]['amountPesewas'] = 7000
        session.get(SchoolRecord, template_id).data_json = json.dumps(config)
        session.commit()
    assert client.post(route, headers=headers).json() == {'created': 0, 'skipped': 1}
    term_id = system['term_id']
    assert get_statement(selected_id, term_id)['outstandingPesewas'] == 6000
    assert get_statement(other_id, term_id)['fees'] == []
    assert get_statement(system['student_id'], term_id)['outstandingPesewas'] == 9000
    next_statement = get_statement(selected_id, next_term_id)
    assert next_statement['outstandingPesewas'] == 0
    assert next_statement['arrears'] == [{
        'academicYearId': system['year_id'], 'academicYear': '2026/2027',
        'termId': term_id, 'term': 'Term 1', 'outstandingPesewas': 6000,
    }]


def test_apply_school_fees_all_frequencies_and_admission_once(fee_system):
    system = fee_system
    client, headers = system['client'], system['headers']
    template_id, next_term_id = str(uuid4()), str(uuid4())
    with DbSession(system['engine']) as session:
        student = session.get(SchoolRecord, system['student_id'])
        student_data = json.loads(student.data_json)
        config = {
            'settingsType': 'FEE_STRUCTURE', 'academicYearId': system['year_id'],
            'termId': system['term_id'], 'className': student_data['className'],
            'studentIds': [student.id],
            'items': [
                {'description': 'New Exam Fee', 'amountPesewas': 20000, 'frequency': 'TERM'},
                {'description': 'New Admission Fee', 'amountPesewas': 30000, 'frequency': 'ADMISSION_ONCE'},
                {'description': 'New Manual Fee', 'amountPesewas': 10000, 'frequency': 'MANUAL'},
            ],
        }
        session.add(AcademicTerm(id=next_term_id, company_id=1, academic_year_id=system['year_id'],
                                 name='Term 2', start_date='2027-01-01', end_date='2027-03-31'))
        session.add(SchoolRecord(id=template_id, company_id=1, resource='school-settings',
                                 record_key='MIXED-TEMPLATE', data_json=json.dumps(config), active=True))
        session.commit()
    route = f'/api/school/fees/templates/{template_id}/apply'
    assert client.post(route, headers=headers).json() == {'created': 3, 'skipped': 0}
    assert client.post(route, headers=headers).json() == {'created': 0, 'skipped': 3}
    response = client.get(f"/api/school/fees/students/{system['student_id']}/statement",
                          params={'academic_year_id': system['year_id'], 'term_id': system['term_id']},
                          headers=headers)
    assert response.status_code == 200, response.text
    assert response.json()['outstandingPesewas'] == 69000
    with DbSession(system['engine']) as session:
        config['termId'] = next_term_id
        session.get(SchoolRecord, template_id).data_json = json.dumps(config)
        session.commit()
    assert client.post(route, headers=headers).json() == {'created': 2, 'skipped': 1}


def test_cashier_can_read_fees_but_cannot_configure_them(fee_system, monkeypatch):
    system = fee_system
    user_id = str(uuid4())
    token = f'fee-cashier-{uuid4()}'
    with DbSession(system['engine']) as session:
        session.add(UserAccount(
            id=user_id, company_id=1, branch_id='', username='fee-cashier', email='fees@example.invalid',
            full_name='Test Cashier', role='CASHIER', password_hash='test-hash', active=True,
            permissions_json=json.dumps(['school_fees_view', 'school_payments_create']),
        ))
        session.commit()
    monkeypatch.setitem(main_module.school_user_sessions, token, user_id)
    monkeypatch.setattr(main_module, 'device_activation_enforced', lambda: False)
    headers = {'X-School-User-Session': token}
    client = system['client']
    assert client.get('/api/school/fees/students', headers=headers).status_code == 200
    assert client.post(
        '/api/school/fees/templates/fixture/apply', headers=headers,
    ).status_code == 403
    assert client.put(f"/api/school/fees/assignments/{system['fee_id']}", headers=headers, json={
        'academic_year_id': system['year_id'], 'term_id': system['term_id'],
        'description': 'Unauthorized price', 'amount_pesewas': 1,
    }).status_code == 403
    for amount in (-1, 0, 1.5):
        assert client.post('/api/school/fees/payments', headers=headers, json={
            **payment_payload(system), 'amount_pesewas': amount,
        }).status_code == 422


def test_failed_payment_rolls_back_ledger_and_can_retry_same_key(fee_system, monkeypatch):
    system = fee_system
    with DbSession(system['engine']) as session:
        session.add(SchoolFeeCollectionAuthority(
            company_id=1, fee_record_id=system['fee_id'], installation_id='install-a',
            claimed_at='2026-09-01T00:00:00Z',
        ))
        session.commit()

    def fail_outbox(*args, **kwargs):
        raise RuntimeError('simulated outbox failure')

    draft = payment_payload(system, amount=9000)
    with monkeypatch.context() as patch:
        patch.setattr(school_fees, 'enqueue_outbox', fail_outbox)
        client = TestClient(app, raise_server_exceptions=False)
        assert client.post('/api/school/fees/payments', headers=system['headers'], json=draft).status_code == 500
    with DbSession(system['engine']) as session:
        assert session.scalars(select(SchoolFeePayment)).all() == []

    response = system['client'].post('/api/school/fees/payments', headers=system['headers'], json=draft)
    assert response.status_code == 200, response.text
    assert response.json()['statement']['outstandingPesewas'] == 0
    assert response.json()['payment']['receiptNumber'].endswith('-000001')
    assignments = system['client'].get('/api/school/fees/assignments', headers=system['headers'], params={
        'academic_year_id': system['year_id'], 'term_id': system['term_id'],
    }).json()['assignments']
    fee = next(row['data'] for row in assignments if row['id'] == system['fee_id'])
    assert (fee['billedPesewas'], fee['ledgerPaidPesewas'], fee['ledgerOutstandingPesewas']) == (10000, 10000, 0)


def test_cashier_flow_persists_receipt_history_and_reversal(fee_system, monkeypatch):
    system = fee_system
    client = system['client']
    headers = system['headers']
    query = client.get(
        '/api/school/fees/students',
        params={'q': 'VIS-STD-2026-0001'},
        headers=headers,
    )
    assert query.status_code == 200
    assert query.json()['students'][0]['fullName'] == 'Synthetic Student'

    statement = client.get(
        f"/api/school/fees/students/{system['student_id']}/statement",
        params={'academic_year_id': system['year_id'], 'term_id': system['term_id']},
        headers=headers,
    )
    assert statement.status_code == 200
    assert statement.json()['fees'][0]['paidPesewas'] == 1000
    assert statement.json()['outstandingPesewas'] == 9000

    offline_without_authority = client.post(
        '/api/school/fees/payments',
        headers=headers,
        json=payment_payload(system),
    )
    assert offline_without_authority.status_code == 503

    with DbSession(system['engine']) as session:
        session.add(SchoolFeeCollectionAuthority(
            company_id=1,
            fee_record_id=system['fee_id'],
            installation_id='install-a',
            claimed_at='2026-09-01T00:00:00Z',
        ))
        session.commit()

    created = client.post(
        '/api/school/fees/payments',
        headers=headers,
        json=payment_payload(system),
    )
    assert created.status_code == 200, created.text
    payment = created.json()['payment']
    assert payment['receiptNumber'].startswith('VIS-RCP-')
    assert payment['amountPesewas'] == 3500
    assert created.json()['statement']['fees'][0]['paidPesewas'] == 4500
    assert created.json()['statement']['outstandingPesewas'] == 5500

    retry = client.post(
        '/api/school/fees/payments',
        headers=headers,
        json=payment_payload(system),
    )
    assert retry.status_code == 200
    assert retry.json()['payment']['id'] == payment['id']
    assert retry.json()['payment']['receiptNumber'] == payment['receiptNumber']

    mismatch = client.post(
        '/api/school/fees/payments',
        headers=headers,
        json=payment_payload(system, amount=3600),
    )
    assert mismatch.status_code == 409

    receipt = client.get(
        f"/api/school/fees/payments/{payment['id']}/receipt",
        headers=headers,
    )
    assert receipt.status_code == 200
    assert receipt.json()['payment']['receiptNumber'] == payment['receiptNumber']
    assert receipt.json()['payment']['snapshot']['fees'][0]['remainingPesewas'] == 5500
    assert receipt.json()['payment']['snapshot']['remainingBalancePesewas'] == 5500
    history = client.get('/api/school/fees/payments', headers=headers)
    assert history.status_code == 200
    assert [entry['id'] for entry in history.json()['payments']] == [payment['id']]

    with DbSession(system['engine']) as session:
        saved = session.get(SchoolFeePayment, payment['id'])
        assert saved is not None
        payment_outbox = session.scalar(select(SyncOutboxModel).where(
            SyncOutboxModel.entity_type == 'school_fee_payment',
            SyncOutboxModel.entity_id == payment['id'],
        ))
        assert payment_outbox is not None

        class FakeCursor:
            def fetchall(self):
                return self.rows

            def __init__(self):
                self.result = None
                self.rows = []
                self.students = {}

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def execute(self, query, _params=()):
                sql = ' '.join(query.split())
                self.result = None
                self.rows = []

                if sql.startswith('INSERT INTO school_records'):
                    student_id, company_id, resource, record_key = _params[:4]
                    if resource == 'students':
                        self.students.setdefault(
                            student_id, (company_id, record_key)
                        )

                elif sql.startswith('SELECT id FROM school_records'):
                    company_id, student_id = _params[:2]

                    if len(_params) == 3:
                        record_key = _params[2]
                        self.rows = [
                            (sid,)
                            for sid, (cid, key) in self.students.items()
                            if cid == company_id and (
                                sid == student_id
                                or key.lower() == record_key.lower()
                            )
                        ]
                    elif student_id in self.students:
                        cid, _ = self.students[student_id]
                        if cid == company_id:
                            self.result = (student_id,)

                elif 'SELECT company_id, student_id, receipt_number' in query:
                    self.result = (
                        '1',
                        payment['studentId'],
                        payment['receiptNumber'],
                        payment['amountPesewas'],
                        payment['method'],
                        payment['idempotencyKey'],
                        payment['payloadFingerprint'],
                    )
                elif 'SELECT amount_pesewas FROM school_fee_payment_allocations' in query:
                    self.result = (payment['snapshot']['fees'][0]['allocatedPesewas'],)
                else:
                    self.result = None

            def fetchone(self):
                return self.result

        class FakeConnection:
            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def cursor(self):
                return FakeCursor()

            def commit(self):
                return None

        monkeypatch.setitem(
            sys.modules,
            'psycopg',
            SimpleNamespace(connect=lambda *_args, **_kwargs: FakeConnection()),
        )
        assert sync_school_outbox_entries(
            session,
            [payment_outbox],
            'postgresql://localhost/school',
        ) == 1
        assert payment_outbox.status == 'SYNCED'
        session.commit()

    reopened_client = TestClient(app)
    persisted = reopened_client.get('/api/school/fees/payments', headers=headers)
    assert persisted.status_code == 200
    assert persisted.json()['payments'][0]['id'] == payment['id']

    reversed_payment = client.post(
        f"/api/school/fees/payments/{payment['id']}/reverse",
        headers=headers,
        json={'reason': 'Synthetic validation reversal'},
    )
    assert reversed_payment.status_code == 200
    assert reversed_payment.json()['payment']['status'] == 'reversed'
    assert reversed_payment.json()['statement']['outstandingPesewas'] == 9000
    historical = client.get(f"/api/school/fees/payments/{payment['id']}/receipt", headers=headers).json()['payment']
    assert historical['snapshot']['fees'][0]['remainingPesewas'] == 5500
    assert historical['snapshot']['remainingBalancePesewas'] == 5500
    with DbSession(system['engine']) as session:
        outbox_types = set(session.scalars(select(SyncOutboxModel.entity_type)).all())
        assert 'school_fee_payment_reversal' in outbox_types


def test_class_books_apply_once_and_preserve_original_student_snapshot(fee_system):
    system = fee_system
    book_id = str(uuid4())
    initial = {
        'allocationType': 'CONFIGURATION', 'academicYearId': system['year_id'],
        'termId': system['term_id'], 'className': 'Primary 1', 'stream': '',
        'subject': 'English', 'bookTitle': 'Synthetic Reader', 'authorPublisher': 'Validation Press',
        'copies': 2, 'unitPricePesewas': 1200, 'required': True,
    }
    with DbSession(system['engine']) as session:
        session.add(SchoolRecord(id=book_id, company_id=1, resource='class-book-allocations',
            record_key=f'BOOK_CONFIG:{book_id}', data_json=json.dumps(initial), active=True))
        session.add(SchoolRecord(id=str(uuid4()), company_id=2, resource='class-book-allocations',
            record_key='BOOK_CONFIG:other-school', data_json=json.dumps({**initial, 'bookTitle': 'Other School Book'}), active=True))
        session.commit()
    params = {'academicYearId': system['year_id'], 'termId': system['term_id'], 'className': 'Primary 1'}
    first = system['client'].post('/api/school/books/apply', params=params, headers=system['headers'])
    assert first.status_code == 200, first.text
    assert first.json() == {'affectedStudents': 1, 'created': 1, 'skipped': 0}
    with DbSession(system['engine']) as session:
        config = session.get(SchoolRecord, book_id)
        config.data_json = json.dumps({**initial, 'copies': 3, 'unitPricePesewas': 2500})
        session.commit()
    again = system['client'].post('/api/school/books/apply', params=params, headers=system['headers'])
    assert again.status_code == 200, again.text
    assert again.json() == {'affectedStudents': 1, 'created': 0, 'skipped': 1}
    with DbSession(system['engine']) as session:
        assignments = [json.loads(row.data_json) for row in session.scalars(select(SchoolRecord).where(
            SchoolRecord.company_id == 1, SchoolRecord.resource == 'class-book-allocations'))
            if json.loads(row.data_json).get('allocationType') == 'STUDENT_ASSIGNMENT']
        assert len(assignments) == 1
        assert assignments[0]['copies'] == 2
        assert assignments[0]['unitPricePesewas'] == 1200
        assert assignments[0]['bookTitle'] == 'Synthetic Reader'
        assert not session.scalars(select(SchoolRecord).where(SchoolRecord.company_id == 2,
            SchoolRecord.record_key.like('BOOK:%'))).all()
        assert len(session.scalars(select(SchoolRecord).where(SchoolRecord.resource == 'fees')).all()) == 1


def test_financial_report_uses_fee_ledger_and_filters_payments(fee_system):
    system = fee_system
    with DbSession(system['engine']) as session:
        session.add(SchoolFeeCollectionAuthority(company_id=1, fee_record_id=system['fee_id'],
            installation_id='install-a', claimed_at='2026-09-01T00:00:00Z'))
        session.commit()
    result = system['client'].post('/api/school/fees/payments', headers=system['headers'],
        json=payment_payload(system, amount=3500))
    assert result.status_code == 200, result.text
    params = {'academic_year_id': system['year_id'], 'term_id': system['term_id']}
    report = system['client'].get('/api/school/fees/report', params=params, headers=system['headers'])
    assert report.status_code == 200, report.text
    assert report.json()['assignedPesewas'] == 10000
    assert report.json()['collectedPesewas'] == 4500
    assert report.json()['outstandingPesewas'] == 5500
    assert len(report.json()['payments']) == 1
    dashboard = system['client'].get('/api/school/dashboard', headers=system['headers'])
    assert dashboard.status_code == 200, dashboard.text
    assert dashboard.json()['financial']['assignedPesewas'] == report.json()['assignedPesewas']
    assert dashboard.json()['financial']['collectedPesewas'] == report.json()['collectedPesewas']
    assert dashboard.json()['financial']['outstandingPesewas'] == report.json()['outstandingPesewas']
    other_method = system['client'].get('/api/school/fees/report', params={**params, 'method': 'mobile_money'}, headers=system['headers'])
    assert other_method.status_code == 200
    assert other_method.json()['payments'] == []
    assert other_method.json()['collectedPesewas'] == 4500


def test_school_sync_status_shows_conflict_record_without_clearing_it(fee_system):
    system = fee_system
    record_id = str(uuid4())
    outbox_id = str(uuid4())
    with DbSession(system['engine']) as session:
        session.add(SchoolRecord(id=record_id, company_id=1, resource='school-settings',
            record_key='FEE_STRUCTURE:synthetic', data_json=json.dumps({'settingsType': 'FEE_STRUCTURE'}), active=True))
        session.add(SyncOutboxModel(id=outbox_id, company_id=1, branch_id='',
            entity_type='school_school_settings', entity_id=record_id, operation='UPSERT',
            payload_json='{}', idempotency_key=f'synthetic-conflict:{outbox_id}',
            status='PENDING', conflict_status='REMOTE_NEWER', created_at='2026-12-01T00:00:00Z'))
        session.commit()
    response = system['client'].get('/api/school/sync/status', headers=system['headers'])
    assert response.status_code == 200, response.text
    conflict = next(item for item in response.json()['pendingRecords'] if item['id'] == outbox_id)
    assert conflict['recordKey'] == 'FEE_STRUCTURE:synthetic'
    assert 'cloud record changed' in conflict['reason']
    with DbSession(system['engine']) as session:
        assert session.get(SyncOutboxModel, outbox_id).conflict_status == 'REMOTE_NEWER'


def test_receipt_reference_is_shorter_and_searchable_without_changing_identifier(fee_system, monkeypatch):
    system = fee_system
    installation = str(uuid4())
    monkeypatch.setattr(school_fees, 'get_installation_id', lambda _session: installation)
    with DbSession(system['engine']) as session:
        session.add(SchoolFeeCollectionAuthority(company_id=1, fee_record_id=system['fee_id'],
            installation_id=installation, claimed_at='2026-09-01T00:00:00Z'))
        session.commit()
    response = system['client'].post('/api/school/fees/payments', headers=system['headers'],
        json=payment_payload(system))
    assert response.status_code == 200, response.text
    payment = response.json()['payment']
    assert len(payment['receiptReference']) < len(payment['receiptNumber'])
    assert payment['receiptNumber'].endswith('-000001')
    found = system['client'].get('/api/school/fees/payments',
        params={'search': payment['receiptReference']}, headers=system['headers'])
    assert found.status_code == 200
    assert found.json()['payments'][0]['id'] == payment['id']

def test_cashier_rejects_overpayment_and_foreign_school_student(fee_system):
    system = fee_system
    client = system['client']
    headers = system['headers']
    with DbSession(system['engine']) as session:
        session.add(SchoolFeeCollectionAuthority(
            company_id=1,
            fee_record_id=system['fee_id'],
            installation_id='install-a',
            claimed_at='2026-09-01T00:00:00Z',
        ))
        session.commit()

    excessive = client.post(
        '/api/school/fees/payments',
        headers=headers,
        json=payment_payload(system, key='payment-request-0002', amount=9001),
    )
    assert excessive.status_code == 422

    foreign_student = str(uuid4())
    foreign_response = client.get(
        f'/api/school/fees/students/{foreign_student}/statement',
        params={'academic_year_id': system['year_id'], 'term_id': system['term_id']},
        headers=headers,
    )
    assert foreign_response.status_code == 404

    with DbSession(system['engine']) as session:
        assert session.scalar(select(SchoolFeePayment.id)) is None


def test_fee_assignment_creation_class_confirmation_and_correction(fee_system):
    system = fee_system
    client = system['client']
    headers = system['headers']
    draft = {
        'student_id': system['student_id'],
        'academic_year_id': system['year_id'],
        'term_id': system['term_id'],
        'description': 'Books',
        'amount_pesewas': 1200,
    }

    created = client.post('/api/school/fees/assignments', headers=headers, json=draft)
    assert created.status_code == 200
    assignment = created.json()['assignments'][0]
    assert assignment['data']['amountPesewas'] == 1200

    duplicate = client.post(
        '/api/school/fees/assignments',
        headers=headers,
        json={**draft, 'description': 'books'},
    )
    assert duplicate.status_code == 409

    class_draft = {
        **draft,
        'student_id': '',
        'class_name': 'Primary 1',
        'description': 'Class Materials',
    }
    unconfirmed = client.post(
        '/api/school/fees/assignments',
        headers=headers,
        json=class_draft,
    )
    assert unconfirmed.status_code == 422
    confirmed = client.post(
        '/api/school/fees/assignments',
        headers=headers,
        json={**class_draft, 'confirm_class_assignment': True},
    )
    assert confirmed.status_code == 200
    assert len(confirmed.json()['assignments']) == 1

    corrected = client.put(
        f"/api/school/fees/assignments/{assignment['id']}",
        headers=headers,
        json={
            'academic_year_id': system['year_id'],
            'term_id': system['term_id'],
            'description': 'Books Revised',
            'amount_pesewas': 1500,
        },
    )
    assert corrected.status_code == 200
    assert corrected.json()['assignment']['data']['amountPesewas'] == 1500

    with DbSession(system['engine']) as session:
        entity_types = set(session.scalars(select(SyncOutboxModel.entity_type)).all())
        assert 'school_fees' in entity_types
        assert 'school_fee_assignment_key' in entity_types


def test_automatic_sync_selects_fee_payment_outbox_entries(fee_system, monkeypatch):
    system = fee_system
    with DbSession(system['engine']) as session:
        session.add(SyncOutboxModel(
            id=str(uuid4()),
            company_id=1,
            branch_id='',
            entity_type='school_fee_payment',
            entity_id='payment-sync-test',
            operation='CREATE',
            payload_json='{}',
            idempotency_key='school-fee-payment:sync-test',
            status='PENDING',
            conflict_status='NONE',
            created_at='2026-09-01T00:00:00Z',
        ))
        session.commit()

    synced_types = []

    def fake_sync(_session, entries, _cloud_url):
        synced_types.extend(entry.entity_type for entry in entries)
        for entry in entries:
            entry.status = 'SYNCED'
        return len(entries)

    monkeypatch.setenv('SYNC_BACKEND_URL', 'postgresql://localhost/school')
    monkeypatch.setattr(main_module, 'ensure_school_cloud_schema', lambda *_args: 'verified')
    monkeypatch.setattr(main_module, 'pull_school_cloud_changes', lambda *_args: (0, 0))
    monkeypatch.setattr(main_module, 'finalize_provisional_staff_ids', lambda *_args: 0)
    monkeypatch.setattr(main_module, 'sync_school_outbox_entries', fake_sync)

    response = system['client'].post('/api/school/sync/run', headers=system['headers'])
    assert response.status_code == 200
    assert response.json()['syncedCount'] == 1
    assert response.json()['pendingCount'] == 0
    assert synced_types == ['school_fee_payment']


def test_school_sync_batches_keep_revisions_together_and_bound_large_queue():
    entries = []
    for index in range(3202):
        entries.append(SimpleNamespace(
            id=f'{index:05d}', company_id=1, branch_id='',
            entity_type='school_students', entity_id=f'student-{index // 2}',
            created_at=f'2026-12-01T{index:06d}',
        ))
    batches = main_module.school_sync_batches(entries, 150)
    assert sum(map(len, batches)) == 3202
    assert all(len(batch) <= 150 for batch in batches)
    assert len(batches) == 22
    assert all(batch[0].entity_id == batch[1].entity_id for batch in batches)


def test_school_sync_batches_keep_financial_dependencies_atomic():
    def entry(entity_type, entity_id, payload, created_at):
        return SimpleNamespace(
            id=str(uuid4()), company_id=1, branch_id='',
            entity_type=entity_type, entity_id=entity_id,
            payload_json=json.dumps(payload), created_at=created_at,
        )

    entries = [
        entry('school_fees', 'fee-1', {}, '1'),
        entry('school_fees', 'fee-2', {}, '2'),
        entry('school_fee_assignment_key', 'key-1', {'feeRecordId': 'fee-1'}, '3'),
        entry('school_fee_payment', 'pay-1', {}, '4'),
        entry('school_fee_payment_reversal', 'rev-1', {'paymentId': 'pay-1'}, '5'),
    ]
    batches = main_module.school_sync_batches(entries, 2)
    assert [[item.entity_id for item in batch] for batch in batches] == [
        ['fee-1', 'key-1'], ['fee-2'], ['pay-1', 'rev-1'],
    ]


def test_school_sync_keeps_committed_batches_after_later_failure(fee_system, monkeypatch):
    system = fee_system
    with DbSession(system['engine']) as session:
        for index in range(160):
            session.add(SyncOutboxModel(
                id=str(uuid4()), company_id=1, branch_id='',
                entity_type='school_students', entity_id=f'student-{index}',
                operation='UPSERT', payload_json='{}',
                idempotency_key=f'batch-failure-{index}', status='PENDING',
                conflict_status='NONE', created_at=f'2026-12-01T{index:06d}',
            ))
        session.commit()

    attempts = 0

    def fake_sync(_session, entries, _cloud_url):
        nonlocal attempts
        attempts += 1
        if attempts == 2:
            raise RuntimeError('cloud transaction failed')
        for entry in entries:
            entry.status = 'SYNCED'
        return len(entries)

    monkeypatch.setenv('SYNC_BACKEND_URL', 'postgresql://localhost/school')
    monkeypatch.setattr(main_module, 'ensure_school_cloud_schema', lambda *_: 'verified')
    monkeypatch.setattr(main_module, 'pull_school_cloud_changes', lambda *_: (0, 0))
    monkeypatch.setattr(main_module, 'finalize_provisional_staff_ids', lambda *_: 0)
    monkeypatch.setattr(main_module, 'sync_school_outbox_entries', fake_sync)

    response = system['client'].post('/api/school/sync/run', headers=system['headers'])
    assert response.status_code == 200
    assert response.json()['syncState'] == 'SYNC_ERROR'
    assert response.json()['syncedCount'] == 150
    assert response.json()['pendingCount'] == 10
    with DbSession(system['engine']) as session:
        assert session.query(SyncOutboxModel).filter_by(status='SYNCED').count() == 150


def test_cloud_schema_failure_keeps_school_outbox_pending(fee_system, monkeypatch):
    system = fee_system
    with DbSession(system['engine']) as session:
        entry = SyncOutboxModel(
            id=str(uuid4()),
            company_id=1,
            branch_id='',
            entity_type='school_students',
            entity_id=str(uuid4()),
            operation='UPSERT',
            payload_json='{}',
            idempotency_key='school-students:migration-failure',
            status='PENDING',
            conflict_status='NONE',
            created_at='2026-09-01T00:00:00Z',
        )
        entry_id = entry.id
        session.add(entry)
        session.commit()

    def fail_migration(_cloud_url):
        raise RuntimeError('migration unavailable')

    monkeypatch.setenv('SYNC_BACKEND_URL', 'postgresql://localhost/school')
    monkeypatch.setattr(main_module, 'ensure_school_cloud_schema', fail_migration)
    monkeypatch.setattr(
        main_module, 'pull_school_cloud_changes',
        lambda *_args: pytest.fail('Cloud pull must not run when migrations fail'),
    )
    response = system['client'].post('/api/school/sync/run', headers=system['headers'])

    assert response.status_code == 200
    assert response.json()['syncState'] == 'SYNC_ERROR'
    assert response.json()['pendingCount'] == 1
    with DbSession(system['engine']) as session:
        pending = session.get(SyncOutboxModel, entry_id)
        assert pending.status == 'PENDING'


def test_outbox_entries_remain_pending_when_remote_commit_fails(fee_system, monkeypatch):
    system = fee_system
    entry = SyncOutboxModel(
        id=str(uuid4()),
        company_id=1,
        branch_id='',
        entity_type='school_students',
        entity_id=str(uuid4()),
        operation='UPSERT',
        payload_json=json.dumps({
            'resource': 'students',
            'recordKey': 'STU-001',
            'active': True,
            'data': {'studentId': 'STU-001'},
        }),
        idempotency_key='school-students:commit-failure',
        status='PENDING',
        conflict_status='NONE',
        created_at='2026-09-01T00:00:00Z',
    )
    entry_id = entry.id

    class FakeCursor:
        def fetchall(self):
            # Simulate an initialized cloud database with no organization yet.
            return []

        def fetchone(self):
            return (entry_id, {'studentId': 'STU-001'}, True)

        rowcount = 0

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def execute(self, *_args, **_kwargs):
            return None

    class FakeConnection:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def cursor(self):
            return FakeCursor()

        def commit(self):
            raise RuntimeError('synthetic remote commit failure')

    monkeypatch.setitem(
        sys.modules,
        'psycopg',
        SimpleNamespace(connect=lambda *_args, **_kwargs: FakeConnection()),
    )
    with DbSession(system['engine']) as session:
        session.add(entry)
        session.commit()
        persisted = session.get(SyncOutboxModel, entry_id)
        with pytest.raises(RuntimeError, match='synthetic remote commit failure'):
            sync_school_outbox_entries(
                session,
                [persisted],
                'postgresql://localhost/school',
            )
        session.commit()

    with DbSession(system['engine']) as session:
        persisted = session.get(SyncOutboxModel, entry_id)
        assert persisted.status == 'PENDING'
        assert persisted.processed_at == ''


def test_concurrent_cashier_requests_cannot_overallocate_the_same_fee(fee_system):
    system = fee_system
    with DbSession(system['engine']) as session:
        session.add(SchoolFeeCollectionAuthority(
            company_id=1,
            fee_record_id=system['fee_id'],
            installation_id='install-a',
            claimed_at='2026-09-01T00:00:00Z',
        ))
        session.commit()

    def submit(key):
        return system['client'].post(
            '/api/school/fees/payments',
            headers=system['headers'],
            json=payment_payload(system, key=key, amount=6000),
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(submit, (
            'payment-request-concurrent-1',
            'payment-request-concurrent-2',
        )))

    assert sorted(response.status_code for response in responses) == [200, 422]
    history = system['client'].get('/api/school/fees/payments', headers=system['headers'])
    assert len(history.json()['payments']) == 1


@pytest.mark.parametrize("frequency", ["TERM", "ADMISSION_ONCE"])
def test_v020_reapply_revised_fees(fee_system, frequency):
    system = fee_system
    client = system["client"]
    headers = system["headers"]
    template_id = str(uuid4())

    config = {
        "settingsType": "FEE_STRUCTURE",
        "academicYearId": system["year_id"],
        "termId": system["term_id"],
        "className": "Primary 1",
        "items": [{
            "description": "Examination Fees",
            "amountPesewas": 40000,
            "frequency": frequency,
        }],
    }

    with DbSession(system["engine"]) as session:
        session.add(SchoolRecord(
            id=template_id,
            company_id=1,
            resource="school-settings",
            record_key="V020-REVISION-TEST",
            data_json=json.dumps(config),
            active=True,
        ))
        session.commit()

    route = (
        f"/api/school/fees/templates/{template_id}/apply"
        "?update_existing_unpaid=true"
    )

    first = client.post(route, headers=headers)
    assert first.status_code == 200, first.text
    assert first.json()["created"] == 1

    with DbSession(system["engine"]) as session:
        fee = next(
            r for r in session.scalars(select(SchoolRecord).where(
                SchoolRecord.resource == "fees"
            ))
            if json.loads(r.data_json).get("feeTemplateId") == template_id
        )
        fee_id = fee.id

        config["items"][0]["amountPesewas"] = 15000
        session.get(SchoolRecord, template_id).data_json = json.dumps(config)
        session.commit()

    revised = client.post(route, headers=headers)
    assert revised.status_code == 200, revised.text
    assert revised.json() == {
        "created": 0,
        "skipped": 0,
        "updated": 1,
        "protected": 0,
    }

    repeated = client.post(route, headers=headers)
    assert repeated.json() == {
        "created": 0,
        "skipped": 1,
        "updated": 0,
        "protected": 0,
    }

    with DbSession(system["engine"]) as session:
        fee = session.get(SchoolRecord, fee_id)
        data = json.loads(fee.data_json)

        assert data["amountPesewas"] == 15000
        assert data["amount"] == 150

        revisions = session.scalars(select(SyncOutboxModel).where(
            SyncOutboxModel.entity_id == fee_id,
            SyncOutboxModel.idempotency_key.like("school-fee-revision:%"),
        )).all()

        assert len(revisions) == 1
        assert revisions[0].status == "PENDING"

    statement = client.get(
        f"/api/school/fees/students/{system['student_id']}/statement",
        headers=headers,
        params={
            "academic_year_id": system["year_id"],
            "term_id": system["term_id"],
        },
    )

    assert statement.status_code == 200
    fee = next(
        f for f in statement.json()["fees"]
        if f["id"] == fee_id
    )

    assert fee["billedPesewas"] == 15000
    assert fee["balancePesewas"] == 15000


@pytest.mark.parametrize(
    "protection",
    ["legacy_payment", "ledger_payment", "other_template"]
)
def test_v020_protect_existing_financial_records(fee_system, protection):
    system = fee_system
    client = system["client"]
    headers = system["headers"]
    template_id = str(uuid4())

    config = {
        "settingsType": "FEE_STRUCTURE",
        "academicYearId": system["year_id"],
        "termId": system["term_id"],
        "className": "Primary 1",
        "items": [{
            "description": "Tuition",
            "amountPesewas": 5000,
            "frequency": "TERM",
        }],
    }

    with DbSession(system["engine"]) as session:
        fee = session.get(SchoolRecord, system["fee_id"])
        data = json.loads(fee.data_json)

        data["feeTemplateId"] = (
            str(uuid4()) if protection == "other_template"
            else template_id
        )

        data["paidAmount"] = (
            10 if protection == "legacy_payment" else 0
        )

        fee.data_json = json.dumps(data)

        session.add(SchoolRecord(
            id=template_id,
            company_id=1,
            resource="school-settings",
            record_key="V020-PROTECTION-TEST",
            data_json=json.dumps(config),
            active=True,
        ))

        if protection == "ledger_payment":
            session.add(SchoolFeeCollectionAuthority(
                company_id=1,
                fee_record_id=system["fee_id"],
                installation_id="install-a",
                claimed_at="2026-09-01T00:00:00Z",
            ))

        session.commit()

    if protection == "ledger_payment":
        payment = client.post(
            "/api/school/fees/payments",
            headers=headers,
            json=payment_payload(system, amount=2000),
        )
        assert payment.status_code == 200, payment.text

    result = client.post(
        f"/api/school/fees/templates/{template_id}/apply"
        "?update_existing_unpaid=true",
        headers=headers,
    )

    assert result.status_code == 200, result.text
    assert result.json()["protected"] == 1
    assert result.json()["updated"] == 0
    assert result.json()["created"] == 0

    with DbSession(system["engine"]) as session:
        fee = session.get(SchoolRecord, system["fee_id"])
        assert json.loads(fee.data_json)["amountPesewas"] == 10000

@pytest.mark.parametrize(
    "scenario, expected_writes, expected_status",
    [
        ("previous_upload", 1, "SYNCED"),
        ("already_current", 0, "SYNCED"),
        ("genuine_conflict", 0, "PENDING"),
        ("different_identity", 0, "PENDING"),
        ("remote_missing", 0, "PENDING"),
        ("new_template", 1, "SYNCED"),
        ("failed_commit", 1, "PENDING"),
        ("stale_queue", 0, "PENDING"),
    ],
)
def test_v020_fee_template_cloud_sync(
    fee_system, monkeypatch, scenario,
    expected_writes, expected_status,
):
    system = fee_system
    template_id = str(uuid4())
    record_key = "V020-SYNC-" + template_id

    def snapshot(amount):
        return {
            "id": template_id,
            "resource": "school-settings",
            "recordKey": record_key,
            "active": True,
            "data": {
                "settingsType": "FEE_STRUCTURE",
                "className": "J3",
                "academicYearId": system["year_id"],
                "termId": system["term_id"],
                "items": [{
                    "description": "Uniform Fees",
                    "amountPesewas": amount,
                    "frequency": "TERM",
                }],
            },
        }

    previous = snapshot(10000)
    intermediate = snapshot(12500)
    current = snapshot(15000)

    remote = previous

    if scenario == "already_current":
        remote = current

    elif scenario == "genuine_conflict":
        remote = snapshot(20000)

    elif scenario == "different_identity":
        remote = dict(previous, id=str(uuid4()))

    elif scenario in {"new_template", "remote_missing"}:
        remote = None

    writes = []

    class FakeCursor:
        rowcount = 1

        def __init__(self):
            self.rows = []

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def execute(self, sql, params=None):
            sql = " ".join(sql.split())
            self.rows = []

            if (
                "SELECT id, resource, record_key, data_json, active"
                in sql
            ):
                if remote is not None:
                    self.rows = [(
                        remote["id"],
                        remote["resource"],
                        remote["recordKey"],
                        json.dumps(remote["data"]),
                        remote["active"],
                    )]

            elif (
                sql.startswith("UPDATE public.school_records")
                or sql.startswith("INSERT INTO public.school_records")
            ):
                writes.append((sql, params))

        def fetchall(self):
            return self.rows

    class FakeConnection:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def cursor(self):
            return FakeCursor()

        def commit(self):
            if scenario == "failed_commit":
                raise RuntimeError("Synthetic cloud commit failure")

    monkeypatch.setitem(
        sys.modules,
        "psycopg",
        SimpleNamespace(
            connect=lambda *_args, **_kwargs: FakeConnection()
        ),
    )

    pending_ids = []

    with DbSession(system["engine"]) as session:
        session.add(SchoolRecord(
            id=template_id,
            company_id=1,
            resource="school-settings",
            record_key=record_key,
            data_json=json.dumps(current["data"]),
            active=True,
        ))

        versions = [
            (previous, "SYNCED", "NONE"),
            (intermediate, "PENDING", "REMOTE_NEWER"),
            (
                intermediate if scenario == "stale_queue"
                else current,
                "PENDING",
                "NONE",
            ),
        ]

        for index, (payload, status, conflict) in enumerate(versions):

            if scenario == "new_template" and status == "SYNCED":
                continue

            entry_id = str(uuid4())

            session.add(SyncOutboxModel(
                id=entry_id,
                company_id=1,
                branch_id="",
                entity_type="school_school_settings",
                entity_id=template_id,
                operation="UPSERT",
                payload_json=json.dumps(payload),
                idempotency_key="v020-sync:" + entry_id,
                status=status,
                conflict_status=conflict,
                created_at=f"2026-12-09T10:4{index}:00+00:00",
            ))

            if status == "PENDING":
                pending_ids.append(entry_id)

        session.commit()

        entries = [
            session.get(SyncOutboxModel, entry_id)
            for entry_id in pending_ids
        ]

        if scenario == "failed_commit":
            with pytest.raises(RuntimeError):
                sync_school_outbox_entries(
                    session, entries,
                    "postgresql://localhost/test"
                )
            session.rollback()

        else:
            count = sync_school_outbox_entries(
                session, entries,
                "postgresql://localhost/test"
            )

            assert count == (
                2 if expected_status == "SYNCED" else 0
            )

            session.commit()

    assert len(writes) == expected_writes

    if writes:
        params = writes[0][1]
        assert any(
            isinstance(value, str)
            and value == json.dumps(current["data"])
            for value in params
        )

    with DbSession(system["engine"]) as session:

        for entry_id in pending_ids:
            entry = session.get(SyncOutboxModel, entry_id)

            assert entry.status == expected_status

            if expected_status == "SYNCED":
                assert entry.conflict_status == "NONE"
                assert entry.processed_at

            elif scenario != "failed_commit":
                assert entry.conflict_status == "REMOTE_NEWER"

        local = session.get(SchoolRecord, template_id)
        assert json.loads(local.data_json) == current["data"]
