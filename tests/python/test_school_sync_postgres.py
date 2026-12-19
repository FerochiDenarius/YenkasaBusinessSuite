"""Opt-in integration tests. Run only against a disposable local PostgreSQL database."""
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import uuid4

import psycopg
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

sys.path.insert(0, str(Path(__file__).parents[2] / 'services' / 'local-api'))

from app.main import (
    Base, Company, SchoolRecord, SyncOutboxModel, UserAccount, school_record_payload,
    school_sync_batches, sync_school_outbox_entries, pull_school_cloud_changes,
    queue_untracked_school_people, enqueue_school_credential, enqueue_school_user_account,
)
from app.school_cloud_schema import ensure_school_cloud_schema


def local_profile(path: Path, workspace_id: str):
    engine = create_engine(f'sqlite:///{path}', connect_args={'check_same_thread': False})
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        session.add(Company(
            id=1, workspace_id=workspace_id,
            registered_name='Disposable Test School', trading_name='Disposable Test School',
            category='Education', email='test@example.invalid', phone='', country='Ghana',
            address='', currency='GHS', timezone='Africa/Accra', brand_color='#123B70',
            industry_profile='SCHOOL_MANAGEMENT',
        ))
        session.commit()
    return engine


def add_school_record(session, resource, key, *, queue=True):
    record = SchoolRecord(
        id=str(uuid4()), company_id=1, resource=resource, record_key=key,
        data_json=json.dumps({'testKey': key}), active=True,
        created_at='2026-12-18T00:00:00+00:00',
        updated_at='2026-12-18T00:00:00+00:00',
    )
    session.add(record)
    session.flush()
    if queue:
        session.add(SyncOutboxModel(
            id=str(uuid4()), company_id=1, branch_id='',
            entity_type='school_' + resource.replace('-', '_'), entity_id=record.id,
            operation='UPSERT', payload_json=json.dumps(school_record_payload(record)),
            idempotency_key='integration:' + str(uuid4()), status='PENDING',
            conflict_status='NONE', created_at='2026-12-18T00:00:00+00:00',
        ))
    return record


@pytest.fixture(scope='module')
def disposable_postgres_url():
    url = os.getenv('SCHOOL_SYNC_TEST_DATABASE_URL', '')
    if not url:
        pytest.skip('Set SCHOOL_SYNC_TEST_DATABASE_URL for disposable PostgreSQL tests')
    from urllib.parse import urlsplit
    parts = urlsplit(url.replace('postgresql+psycopg://', 'postgresql://', 1))
    if parts.hostname not in {'localhost', '127.0.0.1', '::1'} or not parts.path.lstrip('/').startswith('yenkasa_sync_test_'):
        pytest.fail('Integration tests require a local disposable yenkasa_sync_test_* database')
    with psycopg.connect(url.replace('postgresql+psycopg://', 'postgresql://', 1)) as connection:
        with connection.cursor() as cursor:
            cursor.execute('DROP SCHEMA IF EXISTS public CASCADE')
            cursor.execute('CREATE SCHEMA public')
    ensure_school_cloud_schema(url, support_plain_postgres=True)
    return url


def test_real_postgres_batches_recovery_replay_and_cross_device(disposable_postgres_url, tmp_path):
    url = disposable_postgres_url
    workspace_id = str(uuid4())
    first_engine = local_profile(tmp_path / 'device-a.db', workspace_id)
    second_engine = local_profile(tmp_path / 'device-b.db', workspace_id)

    with Session(first_engine) as session:
        student = add_school_record(session, 'students', 'TEST-STUDENT-1')
        teacher = add_school_record(session, 'teachers', 'TEST-TEACHER-1')
        untracked = add_school_record(session, 'students', 'TEST-IMPORTED-1', queue=False)
        student_id, teacher_id, untracked_id = student.id, teacher.id, untracked.id
        session.commit()
        entries = session.scalars(select(SyncOutboxModel).where(SyncOutboxModel.status == 'PENDING')).all()
        assert sync_school_outbox_entries(session, entries, url) == 2
        session.commit()
        assert queue_untracked_school_people(session, 1) == 1
        session.commit()
        recovery = session.scalars(select(SyncOutboxModel).where(SyncOutboxModel.status == 'PENDING')).all()
        assert sync_school_outbox_entries(session, recovery, url) == 1
        session.commit()
        assert queue_untracked_school_people(session, 1) == 0

        account = UserAccount(
            id=str(uuid4()), company_id=1, branch_id='',
            username='test.teacher', email='teacher@example.invalid',
            full_name='Test Teacher', role='TEACHER', password_hash='test-hash',
            staff_record_id=teacher.id, staff_id=teacher.record_key,
            permissions_json='["students_view"]', active=True,
            created_at='2026-12-18T00:00:00+00:00',
        )
        account_id = account.id
        session.add(account)
        enqueue_school_credential(
            session, company_id=1, account_type='STAFF', account_id=account.id,
            branch_id='', role=account.role, password_hash=account.password_hash,
            password_version=1, active=True, active_version=1,
        )
        enqueue_school_user_account(session, account)
        session.commit()
        account_entries = session.scalars(select(SyncOutboxModel).where(
            SyncOutboxModel.status == 'PENDING')).all()
        assert sync_school_outbox_entries(session, account_entries, url) == 2
        session.commit()

    with Session(second_engine) as session:
        pulled, conflicts = pull_school_cloud_changes(session, 1, url)
        assert pulled >= 3 and conflicts == 0
        assert {student_id, teacher_id, untracked_id}.issubset(
            set(session.scalars(select(SchoolRecord.id)).all())
        )
        imported_account = session.get(UserAccount, account_id)
        assert imported_account is not None
        assert imported_account.staff_record_id == teacher_id
        assert imported_account.password_hash == 'test-hash'

    concurrent_ids = []
    for engine, suffix in ((first_engine, 'A'), (second_engine, 'B')):
        with Session(engine) as session:
            record = add_school_record(session, 'students', 'TEST-CONCURRENT-' + suffix)
            concurrent_ids.append((engine, record.id))
            session.commit()

    def upload_one(source_engine, record_id):
        with Session(source_engine) as session:
            entry = session.scalar(select(SyncOutboxModel).where(
                SyncOutboxModel.entity_id == record_id,
                SyncOutboxModel.status == 'PENDING',
            ))
            count = sync_school_outbox_entries(session, [entry], url)
            session.commit()
            return count

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert list(pool.map(lambda pair: upload_one(*pair), concurrent_ids)) == [1, 1]
    with psycopg.connect(url) as cloud:
        with cloud.cursor() as cursor:
            cursor.execute("SELECT count(*) FROM school_records WHERE record_key LIKE 'TEST-CONCURRENT-%'")
            assert cursor.fetchone()[0] == 2

    with Session(second_engine) as session:
        copied_teacher = session.get(SchoolRecord, teacher_id)
        copied_teacher.updated_at = '2026-12-19T00:00:00+00:00'
        same_content = SyncOutboxModel(
            id=str(uuid4()), company_id=1, branch_id='', entity_type='school_teachers',
            entity_id=teacher_id, operation='UPSERT',
            payload_json=json.dumps(school_record_payload(copied_teacher)),
            idempotency_key='integration-identical:' + str(uuid4()),
            status='PENDING', conflict_status='NONE', created_at=copied_teacher.updated_at,
        )
        session.add(same_content)
        session.commit()
        assert sync_school_outbox_entries(session, [same_content], url) == 1
        session.commit()
        assert same_content.conflict_status == 'NONE'

    conflict_entries = []
    for engine, value in ((first_engine, 'first device'), (second_engine, 'second device')):
        with Session(engine) as session:
            record = session.get(SchoolRecord, student_id)
            record.data_json = json.dumps({'testKey': value})
            record.updated_at = '2026-12-19T01:00:00+00:00'
            entry = SyncOutboxModel(
                id=str(uuid4()), company_id=1, branch_id='', entity_type='school_students',
                entity_id=student_id, operation='UPSERT',
                payload_json=json.dumps(school_record_payload(record)),
                idempotency_key='integration-conflict:' + str(uuid4()),
                status='PENDING', conflict_status='NONE', created_at=record.updated_at,
            )
            session.add(entry)
            conflict_entries.append((engine, entry.id))
            session.commit()
    for engine, entry_id in conflict_entries:
        with Session(engine) as session:
            entry = session.get(SyncOutboxModel, entry_id)
            result = sync_school_outbox_entries(session, [entry], url)
            session.commit()
            if engine is first_engine:
                assert result == 1
            else:
                assert result == 0 and entry.conflict_status == 'REMOTE_NEWER'

    with Session(first_engine) as session:
        retry = add_school_record(session, 'students', 'TEST-REPLAY-1')
        session.commit()
        entry = session.scalar(select(SyncOutboxModel).where(SyncOutboxModel.entity_id == retry.id))
        assert sync_school_outbox_entries(session, [entry], url) == 1
        # Simulate a committed cloud transaction followed by failed SQLite ack.
        session.rollback()
        with psycopg.connect(url) as cloud:
            with cloud.cursor() as cursor:
                cursor.execute('SELECT record_version FROM school_records WHERE id=%s', (retry.id,))
                before = cursor.fetchone()[0]
        entry = session.scalar(select(SyncOutboxModel).where(SyncOutboxModel.entity_id == retry.id))
        assert entry.status == 'PENDING'
        assert sync_school_outbox_entries(session, [entry], url) == 1
        session.commit()
        with psycopg.connect(url) as cloud:
            with cloud.cursor() as cursor:
                cursor.execute('SELECT record_version FROM school_records WHERE id=%s', (retry.id,))
                assert cursor.fetchone()[0] == before

    with Session(first_engine) as session:
        year_id, term_id, payment_id, allocation_id = (str(uuid4()) for _ in range(4))
        fee = add_school_record(session, 'fees', 'TEST-FEE-1')

        def financial_event(entity_type, entity_id, payload):
            item = SyncOutboxModel(
                id=str(uuid4()), company_id=1, branch_id='',
                entity_type=entity_type, entity_id=entity_id, operation='UPSERT',
                payload_json=json.dumps(payload), idempotency_key='integration-financial:' + str(uuid4()),
                status='PENDING', conflict_status='NONE', created_at='2026-12-18T00:00:00+00:00',
            )
            session.add(item)
            return item

        financial_event('academic_year', year_id, {
            'id': year_id, 'name': '2026', 'startDate': '2026-01-01',
            'endDate': '2026-12-31', 'periodType': 'TERMS', 'isActive': True,
        })
        financial_event('academic_term', term_id, {
            'id': term_id, 'academicYearId': year_id, 'name': 'Term 1',
            'startDate': '2026-01-01', 'endDate': '2026-04-01',
            'sortOrder': 1, 'active': True, 'isCurrent': True,
        })
        payment = financial_event('school_fee_payment', payment_id, {
            'payment': {
                'id': payment_id, 'studentId': student_id,
                'receiptNumber': 'TEST-RECEIPT-1', 'amountPesewas': 2500,
                'method': 'CASH', 'transactionReference': '', 'notes': '',
                'cashierId': 'test-cashier', 'cashierName': 'Test Cashier',
                'idempotencyKey': 'test-payment-1', 'payloadFingerprint': 'test-fingerprint-1',
                'status': 'COMPLETED', 'createdAt': '2026-12-18T00:00:00+00:00',
                'snapshot': {'academicYearId': year_id, 'termId': term_id,
                             'installationId': str(uuid4())},
            },
            'allocations': [{'id': allocation_id, 'feeRecordId': fee.id,
                             'amountPesewas': 2500}],
        })
        session.commit()
        financial_entries = session.scalars(select(SyncOutboxModel).where(
            SyncOutboxModel.status == 'PENDING',
            SyncOutboxModel.entity_type.in_(['academic_year', 'academic_term', 'school_fees', 'school_fee_payment']),
        )).all()
        assert sync_school_outbox_entries(session, financial_entries, url) == 4
        session.commit()
        payment.status = 'PENDING'
        session.commit()
        assert sync_school_outbox_entries(session, [payment], url) == 1
        session.commit()
        with psycopg.connect(url) as cloud:
            with cloud.cursor() as cursor:
                cursor.execute('SELECT count(*) FROM school_fee_payments WHERE id=%s', (payment_id,))
                assert cursor.fetchone()[0] == 1
                cursor.execute('SELECT count(*) FROM school_fee_payment_allocations WHERE payment_id=%s', (payment_id,))
                assert cursor.fetchone()[0] == 1

    with Session(first_engine) as session:
        for number in range(150):
            add_school_record(session, 'students', f'TEST-BATCH-{number:04d}')
        failure = SyncOutboxModel(
            id=str(uuid4()), company_id=1, branch_id='', entity_type='school_fee_payment',
            entity_id=str(uuid4()), operation='CREATE', payload_json='{}',
            idempotency_key='integration-failed-batch:' + str(uuid4()),
            status='PENDING', conflict_status='NONE', created_at='2026-12-18T00:00:00+00:00',
        )
        session.add(failure)
        session.commit()
        entries = session.scalars(select(SyncOutboxModel).where(SyncOutboxModel.status == 'PENDING')).all()
        batches = school_sync_batches(entries, 150)
        assert len(batches) == 2
        assert sync_school_outbox_entries(session, batches[0], url) == 150
        session.commit()
        with pytest.raises(KeyError):
            sync_school_outbox_entries(session, batches[1], url)
        session.rollback()
        assert session.scalar(select(SyncOutboxModel.status).where(SyncOutboxModel.id == failure.id)) == 'PENDING'
        with psycopg.connect(url) as cloud:
            with cloud.cursor() as cursor:
                cursor.execute("SELECT count(*) FROM school_records WHERE record_key LIKE 'TEST-BATCH-%'")
                assert cursor.fetchone()[0] == 150

    with Session(first_engine) as session:
        more = [add_school_record(session, 'students', f'TEST-LARGE-{number:04d}')
                for number in range(3001)]
        session.commit()
        entries = session.scalars(select(SyncOutboxModel).where(SyncOutboxModel.status == 'PENDING',
            SyncOutboxModel.entity_type == 'school_students')).all()
        started = time.perf_counter()
        committed = 0
        for batch in school_sync_batches(entries, 150):
            committed += sync_school_outbox_entries(session, batch, url)
            session.commit()
        duration = time.perf_counter() - started
        assert committed == 3001
        with psycopg.connect(url) as cloud:
            with cloud.cursor() as cursor:
                cursor.execute("SELECT count(*) FROM school_records WHERE record_key LIKE 'TEST-LARGE-%'")
                assert cursor.fetchone()[0] == 3001
        print(f'POSTGRES_SYNC_3001_DURATION_SECONDS={duration:.3f}')

    with Session(first_engine) as session:
        academic = [add_school_record(session, resource, 'TEST-ACADEMIC-' + resource)
                    for resource in ('assessment-structures', 'assessment-scores', 'assessment-submissions')]
        session.commit()
        academic_ids = {row.id for row in academic}
        events = session.scalars(select(SyncOutboxModel).where(
            SyncOutboxModel.entity_id.in_(academic_ids), SyncOutboxModel.status == 'PENDING')).all()
        assert sync_school_outbox_entries(session, events, url) == 3
        session.commit()
    with psycopg.connect(url) as cloud:
        with cloud.cursor() as cursor:
            cursor.execute('SELECT id FROM school_records WHERE id = ANY(%s)', (list(academic_ids),))
            assert {row[0] for row in cursor.fetchall()} == academic_ids
    with Session(second_engine) as session:
        pull_school_cloud_changes(session, 1, url)
        assert academic_ids.issubset(set(session.scalars(select(SchoolRecord.id)).all()))

    competing = []
    for engine, suffix in ((first_engine, 'A'), (second_engine, 'B')):
        with Session(engine) as session:
            row = add_school_record(session, 'assessment-structures', 'TEST-POLICY-' + suffix)
            row.data_json = json.dumps({'status': 'ACTIVE', 'yearId': 'test-year',
                                        'termId': 'test-term', 'classId': 'test-class'})
            event = session.scalar(select(SyncOutboxModel).where(SyncOutboxModel.entity_id == row.id))
            event.payload_json = json.dumps(school_record_payload(row))
            competing.append((engine, row.id))
            session.commit()
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(lambda pair: upload_one(*pair), competing)) == [0, 1]
    with psycopg.connect(url) as cloud:
        with cloud.cursor() as cursor:
            cursor.execute("""SELECT count(*) FROM school_records WHERE resource='assessment-structures'
                AND data_json::jsonb->>'classId'='test-class'""")
            assert cursor.fetchone()[0] == 1

    mismatched = local_profile(tmp_path / 'foreign-workspace.db', str(uuid4()))
    with Session(mismatched) as session:
        add_school_record(session, 'students', 'FOREIGN-STUDENT')
        session.commit()
        entry = session.scalar(select(SyncOutboxModel))
        with pytest.raises(RuntimeError, match='identity does not match'):
            sync_school_outbox_entries(session, [entry], url)

    first_engine.dispose()
    second_engine.dispose()
    mismatched.dispose()
