import hashlib
import json
import os
from datetime import date, datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, StrictInt
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.main import (
    AcademicTerm,
    AcademicYear,
    AuditLog,
    Company,
    Owner,
    SchoolFeeAssignmentKey,
    SchoolFeeCollectionAuthority,
    SchoolFeeLegacyBalance,
    SchoolFeePayment,
    SchoolFeePaymentAllocation,
    SchoolFeePaymentReversal,
    SchoolFeeReceiptSequence,
    SchoolProfile,
    SchoolRecord,
    derive_school_abbreviation,
    enqueue_outbox,
    fee_template_matches_student,
    engine,
    get_installation_id,
    now_iso,
    owner_sessions,
    require_hq,
    require_school_actor,
    school_record_payload,
    secure_cloud_postgres_url,
)


class SchoolFeePaymentPayload(BaseModel):
    student_id: str = Field(min_length=1, max_length=36)
    academic_year_id: str = Field(min_length=1, max_length=36)
    term_id: str = Field(min_length=1, max_length=36)
    fee_ids: list[str] = Field(min_length=1, max_length=100)
    amount_pesewas: StrictInt = Field(gt=0)
    method: str = Field(pattern='^(cash|mobile_money|bank_transfer)$')
    transaction_reference: str | None = Field(default=None, max_length=200)
    notes: str | None = Field(default=None, max_length=1000)
    idempotency_key: str = Field(min_length=16, max_length=100)


class SchoolFeeAssignmentPayload(BaseModel):
    student_id: str = ''
    class_name: str = ''
    academic_year_id: str = Field(min_length=1, max_length=36)
    term_id: str = Field(min_length=1, max_length=36)
    description: str = Field(min_length=1, max_length=160)
    amount_pesewas: StrictInt = Field(gt=0)
    due_date: str = ''
    confirm_class_assignment: bool = False


class SchoolFeePaymentReversalPayload(BaseModel):
    reason: str = Field(min_length=1, max_length=1000)


def school_fees_router():
    router = APIRouter(prefix='/api/school/fees')

    def authorize(request: Request, permission: str) -> tuple[int, str, str, bool]:
        owner_token = request.headers.get('x-owner-session', '').strip()
        if owner_token:
            owner_id = owner_sessions.get(owner_token)
            if owner_id is None:
                raise HTTPException(401, 'Authenticated school owner is required')
            with Session(engine) as session:
                owner = session.get(Owner, owner_id)
                company = session.get(Company, owner.company_id) if owner else None
                if owner is None or company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
                    raise HTTPException(403, 'This owner account is not authorized for School Management')
                return owner.company_id, f'OWNER:{owner.id}', owner.full_name, True
        actor = require_school_actor(request, permission=permission)
        return actor.company_id, actor.id, actor.full_name, False

    def installation_id() -> str:
        with Session(engine) as session:
            return get_installation_id(session)

    def record_data(record: SchoolRecord) -> dict:
        try:
            result = json.loads(record.data_json or '{}')
        except json.JSONDecodeError:
            result = {}
        return result if isinstance(result, dict) else {}

    def fee_amount_pesewas(data: dict) -> int:
        amount = data.get('amountPesewas')
        if isinstance(amount, int) and not isinstance(amount, bool):
            result = amount
        else:
            try:
                result = int(
                    (Decimal(str(data.get('amount', 0))) * 100).quantize(
                        Decimal('1'), rounding=ROUND_HALF_UP,
                    )
                )
            except Exception:
                raise HTTPException(422, 'A fee assignment has an invalid billed amount') from None
        if result < 0:
            raise HTTPException(422, 'A fee assignment has an invalid billed amount')
        return result

    def fee_matches_period(data: dict, year: AcademicYear, term: AcademicTerm, *, dated: bool) -> bool:
        year_id = str(data.get('academicYearId') or '')
        year_name = str(data.get('academicYear') or '')
        term_id = str(data.get('termId') or '')
        term_name = str(data.get('term') or data.get('period') or '')
        if dated and (not (year_id or year_name) or not (term_id or term_name)):
            return False
        year_matches = year_id == year.id if year_id else not year_name or year_name.casefold() == year.name.casefold()
        term_matches = term_id == term.id if term_id else not term_name or term_name.casefold() == term.name.casefold()
        return year_matches and term_matches

    def legacy_paid_pesewas(
        session: Session,
        company_id: int,
        record: SchoolRecord,
        data: dict,
        *,
        persist: bool,
    ) -> int:
        balance = session.scalar(select(SchoolFeeLegacyBalance).where(
            SchoolFeeLegacyBalance.company_id == company_id,
            SchoolFeeLegacyBalance.fee_record_id == record.id,
        ))
        if balance is None:
            try:
                amount = int(
                    (Decimal(str(data.get('paidAmount', 0))) * 100).quantize(
                        Decimal('1'), rounding=ROUND_HALF_UP,
                    )
                )
            except Exception:
                amount = 0
            if not persist:
                return max(0, amount)
            if amount <= 0:
                # Zero is the absence of a historical balance, not a
                # financial record to replicate across devices.
                return 0
            balance = SchoolFeeLegacyBalance(
                id=str(uuid4()),
                company_id=company_id,
                fee_record_id=record.id,
                amount_pesewas=max(0, amount),
                created_at=now_iso(),
            )
            session.add(balance)
            session.flush()
        return balance.amount_pesewas

    def statement(
        session: Session,
        company_id: int,
        student: SchoolRecord,
        academic_year_id: str,
        term_id: str,
        *,
        include_arrears: bool = True,
        require_dated_fee: bool = False,
        fee_records: list[SchoolRecord] | None = None,
        persist_legacy_balances: bool = False,
    ) -> dict:
        year = session.scalar(select(AcademicYear).where(
            AcademicYear.id == academic_year_id,
            AcademicYear.company_id == company_id,
        ))
        term = session.scalar(select(AcademicTerm).where(
            AcademicTerm.id == term_id,
            AcademicTerm.company_id == company_id,
            AcademicTerm.academic_year_id == academic_year_id,
        ))
        if year is None or term is None:
            raise HTTPException(404, 'Academic year or term was not found for this school')
        student_data = record_data(student)
        allocated_rows = session.execute(
            select(
                SchoolFeePaymentAllocation.fee_record_id,
                func.sum(SchoolFeePaymentAllocation.amount_pesewas),
            )
            .join(SchoolFeePayment, SchoolFeePayment.id == SchoolFeePaymentAllocation.payment_id)
            .where(
                SchoolFeePayment.company_id == company_id,
                SchoolFeePayment.student_id == student.id,
                SchoolFeePayment.academic_year_id == academic_year_id,
                SchoolFeePayment.term_id == term_id,
                SchoolFeePayment.status == 'COMPLETED',
            )
            .group_by(SchoolFeePaymentAllocation.fee_record_id)
        ).all()
        allocated = {row[0]: int(row[1] or 0) for row in allocated_rows}
        fees = []
        if fee_records is None:
            fee_records = list(session.scalars(select(SchoolRecord).where(
                SchoolRecord.company_id == company_id,
                SchoolRecord.resource == 'fees',
                SchoolRecord.active.is_(True),
            )))
        for record in fee_records:
            data = record_data(record)
            if not fee_matches_period(data, year, term, dated=require_dated_fee):
                continue
            student_number = str(data.get('studentNumber') or '')
            student_record_id = str(data.get('studentRecordId') or '')
            if student_number or student_record_id:
                belongs = student_record_id == student.id or student_number == student.record_key
            else:
                student_class = str(student_data.get('className') or '')
                belongs = bool(student_class) and str(data.get('className') or '').casefold() == student_class.casefold()
            if not belongs:
                continue
            billed = fee_amount_pesewas(data)
            legacy = legacy_paid_pesewas(session, company_id, record, data, persist=persist_legacy_balances)
            paid = min(billed, legacy + allocated.get(record.id, 0))
            fees.append({
                'id': record.id,
                'description': str(data.get('feeName') or data.get('description') or record.record_key),
                'billedPesewas': billed,
                'paidPesewas': paid,
                'balancePesewas': max(0, billed - paid),
                'dueDate': str(data.get('dueDate') or ''),
            })
        fees.sort(key=lambda fee: (fee['dueDate'] or '9999-12-31', fee['id']))
        billed_total = sum(fee['billedPesewas'] for fee in fees)
        paid_total = sum(fee['paidPesewas'] for fee in fees)
        arrears = []
        if include_arrears:
            earlier_terms = session.execute(
                select(AcademicTerm, AcademicYear)
                .join(AcademicYear, AcademicYear.id == AcademicTerm.academic_year_id)
                .where(AcademicTerm.company_id == company_id, AcademicYear.company_id == company_id,
                       AcademicTerm.end_date < term.start_date)
                .order_by(AcademicTerm.start_date.desc())
            )
            for earlier_term, earlier_year in earlier_terms:
                previous = statement(session, company_id, student, earlier_year.id, earlier_term.id,
                                     include_arrears=False, require_dated_fee=True, fee_records=fee_records)
                if previous['outstandingPesewas']:
                    arrears.append({
                        'academicYearId': earlier_year.id, 'academicYear': earlier_year.name,
                        'termId': earlier_term.id, 'term': earlier_term.name,
                        'outstandingPesewas': previous['outstandingPesewas'],
                    })
        return {
            'studentId': student.id,
            'academicYearId': year.id,
            'termId': term.id,
            'totalBilledPesewas': billed_total,
            'totalPaidPesewas': paid_total,
            'outstandingPesewas': max(0, billed_total - paid_total),
            'fees': fees,
            'arrears': arrears,
        }

    def allocate(amount_pesewas: int, balances: list[tuple[str, int]]) -> list[tuple[str, int]]:
        if amount_pesewas <= 0 or not balances:
            raise ValueError('Payment must be positive and at least one fee must be selected')
        fee_ids = [fee_id for fee_id, _ in balances]
        if len(set(fee_ids)) != len(fee_ids) or any(balance <= 0 for _, balance in balances):
            raise ValueError('Selected fees must have unique identifiers and positive balances')
        if amount_pesewas > sum(balance for _, balance in balances):
            raise ValueError('Payment exceeds outstanding fees')
        remaining = amount_pesewas
        result = []
        for fee_id, balance in balances:
            if remaining == 0:
                break
            current = min(balance, remaining)
            result.append((fee_id, current))
            remaining -= current
        if remaining:
            raise ValueError('Payment allocation failed')
        return result

    def receipt_reference(number: str) -> str:
        """Encode the full installation UUID without losing its uniqueness."""
        try:
            prefix, remainder = number.split('-RCP-', 1)
            year, installation_and_sequence = remainder.split('-', 1)
            installation, sequence = installation_and_sequence.rsplit('-', 1)
            value = UUID(installation).int
            alphabet = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
            encoded = ''
            while value:
                value, digit = divmod(value, len(alphabet))
                encoded = alphabet[digit] + encoded
            return f'{prefix}-R{int(year) % 100:02d}-{encoded or "0"}-{sequence}'
        except (ValueError, AttributeError):
            return number

    def payment_payload(payment: SchoolFeePayment) -> dict:
        try:
            snapshot_data = json.loads(payment.snapshot_json or '{}')
        except json.JSONDecodeError:
            snapshot_data = {}
        return {
            'id': payment.id,
            'studentId': payment.student_id,
            'studentName': str(snapshot_data.get('studentName') or ''),
            'studentNumber': str(snapshot_data.get('studentNumber') or ''),
            'receiptNumber': payment.receipt_number,
            'receiptReference': receipt_reference(payment.receipt_number),
            'amountPesewas': payment.amount_pesewas,
            'academicYearId': payment.academic_year_id,
            'termId': payment.term_id,
            'method': payment.method,
            'transactionReference': payment.transaction_reference or '',
            'notes': payment.notes or '',
            'cashierId': payment.cashier_id,
            'cashierName': payment.cashier_name,
            'installationId': payment.installation_id,
            'idempotencyKey': payment.idempotency_key,
            'payloadFingerprint': payment.payload_fingerprint,
            'status': payment.status.lower(),
            'createdAt': payment.created_at,
            'snapshot': snapshot_data,
        }

    def assert_collection_authority(
        session: Session,
        company_id: int,
        fee_record_id: str,
        installation: str,
    ) -> None:
        cached = session.get(SchoolFeeCollectionAuthority, (company_id, fee_record_id))
        if cached is not None and cached.installation_id != installation:
            raise HTTPException(409, 'This fee is assigned for payment collection to another installation.')
        cloud_url = (
            os.getenv('SYNC_BACKEND_URL', '').strip()
            or os.getenv('DATABASE_URL', '').strip()
            or os.getenv('CLOUD_DATABASE_URL', '').strip()
        )
        if not cloud_url:
            if cached is not None:
                return
            raise HTTPException(
                503,
                'This fee has no verified collection authority on this installation. Connect to the school cloud before collecting it.',
            )
        try:
            import psycopg
            with psycopg.connect(secure_cloud_postgres_url(cloud_url), connect_timeout=5) as connection:
                with connection.cursor() as cursor:
                    cursor.execute(
                        """INSERT INTO school_fee_collection_authorities
                           (company_id, fee_record_id, installation_id, claimed_at)
                           VALUES (%s, %s, %s, CURRENT_TIMESTAMP)
                           ON CONFLICT (company_id, fee_record_id) DO NOTHING""",
                        (str(company_id), fee_record_id, installation),
                    )
                    cursor.execute(
                        """SELECT installation_id FROM school_fee_collection_authorities
                           WHERE company_id=%s AND fee_record_id=%s""",
                        (str(company_id), fee_record_id),
                    )
                    row = cursor.fetchone()
                    if row is None or row[0] != installation:
                        raise HTTPException(
                            409,
                            'Another installation holds the collection authority for this fee. No payment was recorded.',
                        )
        except HTTPException:
            raise
        except Exception as exc:
            if cached is None:
                raise HTTPException(
                    503,
                    'Cloud collection authority could not be verified. Connect to the school cloud before collecting this fee.',
                ) from exc
        if cached is None:
            session.add(SchoolFeeCollectionAuthority(
                company_id=company_id,
                fee_record_id=fee_record_id,
                installation_id=installation,
                claimed_at=now_iso(),
            ))
            session.flush()

    def receipt_number(
        session: Session,
        company_id: int,
        abbreviation: str,
        installation: str,
        year: int,
    ) -> str:
        sequence = session.get(SchoolFeeReceiptSequence, (company_id, year, installation))
        if sequence is None:
            session.add(SchoolFeeReceiptSequence(
                company_id=company_id,
                registration_year=year,
                installation_id=installation,
                next_number=2,
            ))
            number = 1
        else:
            number = sequence.next_number
            sequence.next_number += 1
        return f'{abbreviation}-RCP-{year}-{installation}-{number:06d}'

    @router.get('/periods')
    def school_fee_periods(request: Request):
        company_id, _, _, _ = authorize(request, 'school_fees_view')
        with Session(engine) as session:
            years = session.scalars(select(AcademicYear).where(
                AcademicYear.company_id == company_id,
            ).order_by(AcademicYear.start_date.desc())).all()
            return {
                'academicYears': [
                    {
                        'id': year.id,
                        'name': year.name,
                        'isActive': year.active,
                        'periods': [
                            {
                                'id': term.id,
                                'name': term.name,
                                'active': term.active,
                                'isCurrent': term.is_current,
                                'startDate': term.start_date,
                                'endDate': term.end_date,
                            }
                            for term in session.scalars(select(AcademicTerm).where(
                                AcademicTerm.company_id == company_id,
                                AcademicTerm.academic_year_id == year.id,
                            ).order_by(AcademicTerm.sort_order, AcademicTerm.start_date))
                        ],
                    }
                    for year in years
                ],
                'activeAcademicYearId': next(
                    (year.id for year in years if year.active), '',
                ),
                'activeTermId': next(
                    (
                        term.id
                        for year in years if year.active
                        for term in session.scalars(select(AcademicTerm).where(
                            AcademicTerm.company_id == company_id,
                            AcademicTerm.academic_year_id == year.id,
                            AcademicTerm.active.is_(True),
                            AcademicTerm.is_current.is_(True),
                        ))
                    ),
                    '',
                ),
            }

    @router.get('/assignment-targets')
    def assignment_targets(request: Request):
        company_id, _, _, _ = authorize(request, 'school_fee_assignments_manage')
        with Session(engine) as session:
            students = session.scalars(select(SchoolRecord).where(
                SchoolRecord.company_id == company_id,
                SchoolRecord.resource == 'students',
                SchoolRecord.active.is_(True),
            ).order_by(SchoolRecord.created_at.desc())).all()
            classes = session.scalars(select(SchoolRecord).where(
                SchoolRecord.company_id == company_id,
                SchoolRecord.resource == 'classes',
                SchoolRecord.active.is_(True),
            ).order_by(SchoolRecord.record_key)).all()
            return {
                'students': [
                    {
                        'id': student.id,
                        'studentNumber': student.record_key,
                        'fullName': str(record_data(student).get('fullName') or student.record_key),
                        'className': str(record_data(student).get('className') or ''),
                        'stream': str(record_data(student).get('stream') or ''),
                    }
                    for student in students
                ],
                'classes': [
                    {
                        'name': str(record_data(item).get('name') or item.record_key),
                        'studentCount': sum(
                            1 for student in students
                            if str(record_data(student).get('className') or '').casefold()
                            == str(record_data(item).get('name') or item.record_key).casefold()
                        ),
                    }
                    for item in classes
                ],
            }

    @router.get('/student-classes')
    def student_classes(request: Request):
        company_id, _, _, _ = authorize(request, 'school_fees_view')
        with Session(engine) as session:
            rows = session.scalars(select(SchoolRecord).where(
                SchoolRecord.company_id == company_id,
                SchoolRecord.resource.in_(['classes', 'students']),
                SchoolRecord.active.is_(True),
            )).all()
            names = set()
            for row in rows:
                data = record_data(row)
                if str(data.get('status') or 'ACTIVE').upper() in {'INACTIVE', 'WITHDRAWN', 'ARCHIVED'}:
                    continue
                name = str((data.get('name') or row.record_key) if row.resource == 'classes' else (data.get('className') or '')).strip()
                if name:
                    names.add(name)
            return {'classes': sorted(names, key=str.casefold)}

    @router.get('/students')
    def search_students(request: Request, q: str = '', class_name: str = ''):
        company_id, _, _, _ = authorize(request, 'school_fees_view')
        query = q.strip().casefold()
        students = []
        with Session(engine) as session:
            records = session.scalars(select(SchoolRecord).where(
                SchoolRecord.company_id == company_id,
                SchoolRecord.resource == 'students',
                SchoolRecord.active.is_(True),
            ).order_by(SchoolRecord.created_at.desc())).yield_per(100)
            for record in records:
                data = record_data(record)
                name = str(data.get('fullName') or ' '.join(
                    str(data.get(key) or '') for key in ('firstName', 'middleName', 'lastName')
                ).strip())
                if class_name.strip() and str(data.get('className') or '').strip().casefold() != class_name.strip().casefold():
                    continue
                if query and query not in f'{name} {record.record_key}'.casefold():
                    continue
                status = str(data.get('status') or 'ACTIVE')
                if status.upper() in {'INACTIVE', 'WITHDRAWN', 'ARCHIVED'}:
                    continue
                photo = data.get('photo') if isinstance(data.get('photo'), dict) else {}
                students.append({
                    'id': record.id,
                    'studentNumber': record.record_key,
                    'fullName': name or record.record_key,
                    'className': str(data.get('className') or ''),
                    'stream': str(data.get('stream') or ''),
                    'status': status,
                    'photoRef': str(data.get('photoRef') or ''),
                    'photoDataUrl': str(photo.get('dataUrl') or ''),
                })
                if not class_name.strip() and len(students) >= 30:
                    break
        students.sort(key=lambda student: student['fullName'].casefold())
        return {'students': students}

    @router.get('/students/{student_id}/statement')
    def get_statement(
        student_id: str,
        request: Request,
        academic_year_id: str,
        term_id: str,
    ):
        company_id, _, _, _ = authorize(request, 'school_fees_view')
        with Session(engine) as session:
            student = session.scalar(select(SchoolRecord).where(
                SchoolRecord.id == student_id,
                SchoolRecord.company_id == company_id,
                SchoolRecord.resource == 'students',
                SchoolRecord.active.is_(True),
            ))
            if student is None:
                raise HTTPException(404, 'Student was not found or is inactive')
            return statement(session, company_id, student, academic_year_id, term_id)

    @router.get('/assignments')
    def list_assignments(
        request: Request,
        academic_year_id: str = '',
        term_id: str = '',
    ):
        company_id, _, _, _ = authorize(request, 'school_fee_assignments_manage')
        with Session(engine) as session:
            query = select(SchoolRecord).where(
                SchoolRecord.company_id == company_id,
                SchoolRecord.resource == 'fees',
            ).order_by(SchoolRecord.created_at.desc())
            rows = session.scalars(query if academic_year_id and term_id else query.limit(1000))
            allocations = select(
                SchoolFeePaymentAllocation.fee_record_id,
                func.sum(SchoolFeePaymentAllocation.amount_pesewas),
            ).join(SchoolFeePayment, SchoolFeePayment.id == SchoolFeePaymentAllocation.payment_id).where(
                SchoolFeePayment.company_id == company_id, SchoolFeePayment.status == 'COMPLETED',
            )
            if academic_year_id:
                allocations = allocations.where(SchoolFeePayment.academic_year_id == academic_year_id)
            if term_id:
                allocations = allocations.where(SchoolFeePayment.term_id == term_id)
            paid_by_fee = dict(session.execute(
                allocations.group_by(SchoolFeePaymentAllocation.fee_record_id)
            ).all())
            results = []
            for row in rows:
                data = record_data(row)
                if academic_year_id and str(data.get('academicYearId') or '') != academic_year_id:
                    continue
                if term_id and str(data.get('termId') or '') != term_id:
                    continue
                result = school_record_payload(row)
                if data.get('studentRecordId') or data.get('studentNumber'):
                    billed = fee_amount_pesewas(data)
                    paid = min(billed, legacy_paid_pesewas(session, company_id, row, data, persist=False)
                               + paid_by_fee.get(row.id, 0))
                    result['data'] = {**data, 'billedPesewas': billed, 'ledgerPaidPesewas': paid,
                                      'ledgerOutstandingPesewas': billed - paid}
                results.append(result)
            return {'assignments': results}

    @router.post('/templates/{template_id}/apply')
    def apply_template(
        template_id: str,
        request: Request,
        update_existing_unpaid: bool = False,
    ):
        company_id, actor_id, _, _ = authorize(request, 'school_fee_assignments_manage')
        now = now_iso()
        created = 0
        skipped = 0
        updated = 0
        protected = 0
        with Session(engine) as session:
            if session.get_bind().dialect.name == 'sqlite':
                session.connection().exec_driver_sql('BEGIN IMMEDIATE')
            template = session.scalar(select(SchoolRecord).where(SchoolRecord.id == template_id, SchoolRecord.company_id == company_id, SchoolRecord.resource == 'school-settings', SchoolRecord.active.is_(True)))
            if template is None:
                raise HTTPException(404, 'Fee template not found')
            config = record_data(template)
            if config.get('settingsType') != 'FEE_STRUCTURE':
                raise HTTPException(422, 'Not a fee structure')
            from app.main import validate_school_record
            validate_school_record('school-settings', config)
            year = session.scalar(select(AcademicYear).where(AcademicYear.id == config['academicYearId'], AcademicYear.company_id == company_id))
            term = session.scalar(select(AcademicTerm).where(AcademicTerm.id == config['termId'], AcademicTerm.company_id == company_id, AcademicTerm.academic_year_id == config['academicYearId']))
            if year is None or term is None:
                raise HTTPException(422, 'Invalid academic period')
            billed_records = {}
            paid_fee_ids = set()
            if update_existing_unpaid:
                paid_fee_ids.update(session.scalars(
                    select(SchoolFeePaymentAllocation.fee_record_id).where(
                        SchoolFeePaymentAllocation.company_id == company_id
                    )
                ).all())
                paid_fee_ids.update(session.scalars(
                    select(SchoolFeeLegacyBalance.fee_record_id).where(
                        SchoolFeeLegacyBalance.company_id == company_id,
                        SchoolFeeLegacyBalance.amount_pesewas > 0,
                    )
                ).all())

            billed_targets = set()
            historical_targets = set()
            for fee in session.scalars(select(SchoolRecord).where(
                SchoolRecord.company_id == company_id, SchoolRecord.resource == 'fees',
                SchoolRecord.active.is_(True),
            )):
                data = record_data(fee)
                label = str(data.get('feeName') or data.get('description') or fee.record_key).strip().casefold()
                for field in ('studentRecordId', 'studentNumber'):
                    if data.get(field):
                        target = (str(data[field]), label)
                        historical_targets.add(target)
                        if fee_matches_period(data, year, term, dated=True):
                            billed_targets.add(target)
                            billed_records.setdefault(target, {})[fee.id] = fee
            students = session.scalars(select(SchoolRecord).where(SchoolRecord.company_id == company_id, SchoolRecord.resource == 'students', SchoolRecord.active.is_(True))).all()
            for student in students:
                data = record_data(student)
                if not fee_template_matches_student(config, student.id, data) or str(data.get('status', 'ACTIVE')).upper() in {'INACTIVE', 'WITHDRAWN', 'ARCHIVED'}:
                    continue
                for item in config['items']:
                    frequency = item['frequency']
                    description = item['description'].strip()
                    targets = historical_targets if frequency == 'ADMISSION_ONCE' else billed_targets
                    key = '|'.join((year.id, term.id, student.id, description.casefold()))
                    if ((student.id, description.casefold()) in targets
                            or (student.record_key, description.casefold()) in targets
                            or session.scalar(select(SchoolFeeAssignmentKey.id).where(
                                SchoolFeeAssignmentKey.company_id == company_id,
                                SchoolFeeAssignmentKey.assignment_key == key,
                            ))):
                        if not update_existing_unpaid:
                            skipped += 1
                            continue

                        matches = {}
                        for identity in (student.id, student.record_key):
                            matches.update(billed_records.get(
                                (identity, description.casefold()), {}
                            ))

                        if not matches:
                            # Historical admission fees remain unchanged.
                            skipped += 1
                            continue

                        if len(matches) != 1:
                            protected += 1
                            continue

                        existing = next(iter(matches.values()))
                        existing_data = record_data(existing)
                        new_amount = item['amountPesewas']

                        if fee_amount_pesewas(existing_data) == new_amount:
                            skipped += 1
                            continue

                        # Only revise obligations from this exact template
                        # and academic period.
                        if (
                            existing_data.get('feeTemplateId') != template.id
                            or existing_data.get('academicYearId') != year.id
                            or existing_data.get('termId') != term.id
                        ):
                            protected += 1
                            continue

                        try:
                            legacy_paid = Decimal(str(
                                existing_data.get('paidAmount') or 0
                            )) != 0
                        except Exception:
                            legacy_paid = True

                        if existing.id in paid_fee_ids or legacy_paid:
                            protected += 1
                            continue

                        existing_data['amountPesewas'] = new_amount
                        existing_data['amount'] = new_amount / 100
                        existing.data_json = json.dumps(
                            existing_data, ensure_ascii=False
                        )
                        existing.updated_at = now

                        enqueue_outbox(
                            session,
                            company_id=company_id,
                            branch_id='',
                            entity_type='school_fees',
                            entity_id=existing.id,
                            operation='UPSERT',
                            payload=school_record_payload(existing),
                            idempotency_key=(
                                f'school-fee-revision:{existing.id}:{uuid4()}'
                            ),
                        )

                        session.add(AuditLog(
                            id=str(uuid4()),
                            company_id=company_id,
                            branch_id='',
                            actor_user_id=actor_id,
                            action='school_fee_assignment_updated',
                            target_user_id=existing.id,
                            created_at=now,
                        ))

                        updated += 1
                        continue

                    record_id = str(uuid4())
                    amount = item['amountPesewas']
                    fee_data = {'studentNumber': student.record_key, 'studentRecordId': student.id, 'className': data.get('className', ''), 'feeName': description, 'amount': amount / 100, 'amountPesewas': amount, 'paidAmount': 0, 'dueDate': '', 'academicYearId': year.id, 'academicYear': year.name, 'termId': term.id, 'term': term.name, 'feeTemplateId': template.id, 'billingFrequency': frequency}
                    record = SchoolRecord(id=record_id, company_id=company_id, resource='fees', record_key=f'FEE-{record_id}', data_json=json.dumps(fee_data, ensure_ascii=False), active=True, created_at=now, updated_at=now)
                    assignment = SchoolFeeAssignmentKey(id=str(uuid4()), company_id=company_id, fee_record_id=record_id, assignment_key=key)
                    session.add(record)
                    session.add(assignment)
                    session.flush()
                    enqueue_outbox(session, company_id=company_id, branch_id='', entity_type='school_fees', entity_id=record_id, operation='UPSERT', payload=school_record_payload(record), idempotency_key=f'school-fee-assignment:{record_id}')
                    enqueue_outbox(session, company_id=company_id, branch_id='', entity_type='school_fee_assignment_key', entity_id=assignment.id, operation='UPSERT', payload={'id': assignment.id, 'feeRecordId': record_id, 'assignmentKey': key}, idempotency_key=f'school-fee-assignment-key:{assignment.id}')
                    billed_targets.update((identity, description.casefold()) for identity in (student.id, student.record_key))
                    historical_targets.update((identity, description.casefold()) for identity in (student.id, student.record_key))
                    created += 1
            session.add(AuditLog(id=str(uuid4()), company_id=company_id, branch_id='', actor_user_id=actor_id, action='school_fee_template_applied', target_user_id=template.id, created_at=now))
            session.commit()
        result = {'created': created, 'skipped': skipped}
        if update_existing_unpaid:
            result.update({
                'updated': updated,
                'protected': protected,
            })
        return result

    @router.post('/assignments')
    def create_assignment(payload: SchoolFeeAssignmentPayload, request: Request):
        company_id, actor_id, _, _ = authorize(request, 'school_fee_assignments_manage')
        if bool(payload.student_id) == bool(payload.class_name.strip()):
            raise HTTPException(422, 'Choose one student or one class for this fee assignment')
        if payload.class_name.strip() and not payload.confirm_class_assignment:
            raise HTTPException(422, 'Confirm the number of student fee assignments before assigning a class fee')
        if payload.due_date:
            try:
                date.fromisoformat(payload.due_date)
            except ValueError:
                raise HTTPException(422, 'Enter a valid fee due date') from None
        created_at = now_iso()
        created = []
        with Session(engine) as session:
            if session.get_bind().dialect.name == 'sqlite':
                session.connection().exec_driver_sql('BEGIN IMMEDIATE')
            year = session.scalar(select(AcademicYear).where(
                AcademicYear.id == payload.academic_year_id,
                AcademicYear.company_id == company_id,
            ))
            term = session.scalar(select(AcademicTerm).where(
                AcademicTerm.id == payload.term_id,
                AcademicTerm.company_id == company_id,
                AcademicTerm.academic_year_id == payload.academic_year_id,
            ))
            if year is None or term is None:
                raise HTTPException(422, 'Choose an academic year and term belonging to this school')
            if payload.student_id:
                students = [session.scalar(select(SchoolRecord).where(
                    SchoolRecord.id == payload.student_id,
                    SchoolRecord.company_id == company_id,
                    SchoolRecord.resource == 'students',
                    SchoolRecord.active.is_(True),
                ))]
            else:
                students = session.scalars(select(SchoolRecord).where(
                    SchoolRecord.company_id == company_id,
                    SchoolRecord.resource == 'students',
                    SchoolRecord.active.is_(True),
                )).all()
                students = [
                    student for student in students
                    if str(record_data(student).get('className') or '').casefold()
                    == payload.class_name.strip().casefold()
                ]
            if not students or any(student is None for student in students):
                raise HTTPException(404, 'No active students match this fee assignment')
            if len(students) > 1 and not payload.confirm_class_assignment:
                raise HTTPException(422, 'Confirm class assignment before creating individual student fee records')
            assignment_keys = []
            for student in students:
                key = '|'.join((
                    year.id, term.id, student.id, payload.description.strip().casefold(),
                ))
                if session.scalar(select(SchoolFeeAssignmentKey.id).where(
                    SchoolFeeAssignmentKey.company_id == company_id,
                    SchoolFeeAssignmentKey.assignment_key == key,
                )):
                    raise HTTPException(409, f'{payload.description.strip()} is already assigned to {student.record_key}')
                assignment_keys.append(key)
            for student, key in zip(students, assignment_keys):
                student_data = record_data(student)
                record_id = str(uuid4())
                data = {
                    'studentNumber': student.record_key,
                    'studentRecordId': student.id,
                    'className': str(student_data.get('className') or ''),
                    'feeName': payload.description.strip(),
                    'amount': payload.amount_pesewas / 100,
                    'amountPesewas': payload.amount_pesewas,
                    'paidAmount': 0,
                    'dueDate': payload.due_date,
                    'academicYearId': year.id,
                    'academicYear': year.name,
                    'termId': term.id,
                    'term': term.name,
                }
                record = SchoolRecord(
                    id=record_id,
                    company_id=company_id,
                    resource='fees',
                    record_key=f'FEE-{record_id}',
                    data_json=json.dumps(data, ensure_ascii=False),
                    active=True,
                    created_at=created_at,
                    updated_at=created_at,
                )
                session.add(record)
                assignment_key = SchoolFeeAssignmentKey(
                    id=str(uuid4()),
                    company_id=company_id,
                    fee_record_id=record_id,
                    assignment_key=key,
                )
                session.add(assignment_key)
                session.flush()
                saved = school_record_payload(record)
                enqueue_outbox(
                    session,
                    company_id=company_id,
                    branch_id='',
                    entity_type='school_fees',
                    entity_id=record.id,
                    operation='UPSERT',
                    payload=saved,
                    idempotency_key=f'school-fee-assignment:{record.id}',
                )
                enqueue_outbox(
                    session,
                    company_id=company_id,
                    branch_id='',
                    entity_type='school_fee_assignment_key',
                    entity_id=assignment_key.id,
                    operation='UPSERT',
                    payload={
                        'id': assignment_key.id,
                        'feeRecordId': record_id,
                        'assignmentKey': assignment_key.assignment_key,
                    },
                    idempotency_key=f'school-fee-assignment-key:{assignment_key.id}',
                )
                created.append(saved)
            session.add(AuditLog(
                id=str(uuid4()), company_id=company_id, branch_id='',
                actor_user_id=actor_id, action='school_fee_assignment_created',
                target_user_id=created[0]['id'], created_at=created_at,
            ))
            session.commit()
        return {'assignments': created}

    @router.put('/assignments/{fee_id}')
    def update_assignment(
        fee_id: str,
        payload: SchoolFeeAssignmentPayload,
        request: Request,
    ):
        company_id, actor_id, _, _ = authorize(request, 'school_fee_assignments_manage')
        if payload.student_id or payload.class_name.strip():
            raise HTTPException(422, 'Fee assignment targets cannot be changed after assignment')
        now = now_iso()
        with Session(engine) as session:
            if session.get_bind().dialect.name == 'sqlite':
                session.connection().exec_driver_sql('BEGIN IMMEDIATE')
            record = session.scalar(select(SchoolRecord).where(
                SchoolRecord.id == fee_id,
                SchoolRecord.company_id == company_id,
                SchoolRecord.resource == 'fees',
                SchoolRecord.active.is_(True),
            ))
            if record is None:
                raise HTTPException(404, 'Fee assignment was not found')
            has_payment = session.scalar(select(SchoolFeePaymentAllocation.id).where(
                SchoolFeePaymentAllocation.company_id == company_id,
                SchoolFeePaymentAllocation.fee_record_id == fee_id,
            ).limit(1))
            legacy = session.scalar(select(SchoolFeeLegacyBalance).where(
                SchoolFeeLegacyBalance.company_id == company_id,
                SchoolFeeLegacyBalance.fee_record_id == fee_id,
                SchoolFeeLegacyBalance.amount_pesewas > 0,
            ))
            if has_payment or legacy:
                raise HTTPException(409, 'A fee with recorded payments cannot be edited; use the authorized financial correction workflow.')
            year = session.scalar(select(AcademicYear).where(
                AcademicYear.company_id == company_id,
                AcademicYear.id == payload.academic_year_id,
            ))
            term = session.scalar(select(AcademicTerm).where(
                AcademicTerm.company_id == company_id,
                AcademicTerm.academic_year_id == payload.academic_year_id,
                AcademicTerm.id == payload.term_id,
            ))
            if year is None or term is None:
                raise HTTPException(422, 'Choose an academic year and term belonging to this school')
            data = record_data(record)
            data.update({
                'feeName': payload.description.strip(),
                'amount': payload.amount_pesewas / 100,
                'amountPesewas': payload.amount_pesewas,
                'dueDate': payload.due_date,
                'academicYearId': year.id,
                'academicYear': year.name,
                'termId': term.id,
                'term': term.name,
            })
            assignment_key = session.scalar(select(SchoolFeeAssignmentKey).where(
                SchoolFeeAssignmentKey.company_id == company_id,
                SchoolFeeAssignmentKey.fee_record_id == fee_id,
            ))
            if assignment_key:
                new_key = '|'.join((
                    year.id,
                    term.id,
                    str(data.get('studentRecordId') or ''),
                    payload.description.strip().casefold(),
                ))
                duplicate = session.scalar(select(SchoolFeeAssignmentKey.id).where(
                    SchoolFeeAssignmentKey.company_id == company_id,
                    SchoolFeeAssignmentKey.assignment_key == new_key,
                    SchoolFeeAssignmentKey.fee_record_id != fee_id,
                ))
                if duplicate:
                    raise HTTPException(409, 'This fee description is already assigned to this student and term')
                assignment_key.assignment_key = new_key
                enqueue_outbox(
                    session,
                    company_id=company_id,
                    branch_id='',
                    entity_type='school_fee_assignment_key',
                    entity_id=assignment_key.id,
                    operation='UPSERT',
                    payload={
                        'id': assignment_key.id,
                        'feeRecordId': fee_id,
                        'assignmentKey': new_key,
                    },
                    idempotency_key=f'school-fee-assignment-key:{assignment_key.id}:{now}',
                )
            record.data_json = json.dumps(data, ensure_ascii=False)
            record.updated_at = now
            saved = school_record_payload(record)
            enqueue_outbox(
                session,
                company_id=company_id,
                branch_id='',
                entity_type='school_fees',
                entity_id=record.id,
                operation='UPSERT',
                payload=saved,
                idempotency_key=f'school-fee-assignment:{record.id}:{now}',
            )
            session.add(AuditLog(
                id=str(uuid4()), company_id=company_id, branch_id='',
                actor_user_id=actor_id, action='school_fee_assignment_updated',
                target_user_id=fee_id, created_at=now,
            ))
            session.commit()
        return {'assignment': saved}

    @router.post('/payments')
    def create_payment(payload: SchoolFeePaymentPayload, request: Request):
        company_id, cashier_id, cashier_name, _ = authorize(request, 'school_payments_create')
        install_id = installation_id()
        if len(set(payload.fee_ids)) != len(payload.fee_ids):
            raise HTTPException(422, 'A fee was selected more than once')
        if payload.method != 'cash' and not (payload.transaction_reference or '').strip():
            raise HTTPException(422, 'Transaction reference is required for non-cash payments')
        normalized = {
            'student_id': payload.student_id,
            'academic_year_id': payload.academic_year_id,
            'term_id': payload.term_id,
            'fee_ids': sorted(payload.fee_ids),
            'amount_pesewas': payload.amount_pesewas,
            'method': payload.method,
            'transaction_reference': (payload.transaction_reference or '').strip(),
            'notes': (payload.notes or '').strip(),
        }
        fingerprint = hashlib.sha256(
            json.dumps(normalized, sort_keys=True, separators=(',', ':')).encode('utf-8')
        ).hexdigest()
        now = now_iso()
        with Session(engine) as session:
            if session.get_bind().dialect.name == 'sqlite':
                session.connection().exec_driver_sql('BEGIN IMMEDIATE')
            existing = session.scalar(select(SchoolFeePayment).where(
                SchoolFeePayment.company_id == company_id,
                SchoolFeePayment.idempotency_key == payload.idempotency_key,
            ))
            if existing is not None:
                if existing.payload_fingerprint != fingerprint:
                    raise HTTPException(409, 'This idempotency key was already used with different payment details')
                student = session.get(SchoolRecord, existing.student_id)
                if student is None:
                    raise HTTPException(409, 'The saved payment student record is unavailable')
                return {
                    'payment': payment_payload(existing),
                    'statement': statement(
                        session, company_id, student,
                        existing.academic_year_id, existing.term_id,
                    ),
                }
            student = session.scalar(select(SchoolRecord).where(
                SchoolRecord.id == payload.student_id,
                SchoolRecord.company_id == company_id,
                SchoolRecord.resource == 'students',
                SchoolRecord.active.is_(True),
            ))
            if student is None:
                raise HTTPException(404, 'Student was not found or is inactive')
            before = statement(
                session, company_id, student,
                payload.academic_year_id, payload.term_id,
                include_arrears=False, persist_legacy_balances=True,
            )
            fee_map = {fee['id']: fee for fee in before['fees']}
            if any(fee_id not in fee_map for fee_id in payload.fee_ids):
                raise HTTPException(422, 'One or more selected fees do not belong to this student, year, or term')
            ordered_ids = sorted(
                payload.fee_ids,
                key=lambda fee_id: (fee_map[fee_id]['dueDate'] or '9999-12-31', fee_id),
            )
            try:
                allocations = allocate(
                    payload.amount_pesewas,
                    [(fee_id, fee_map[fee_id]['balancePesewas']) for fee_id in ordered_ids],
                )
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from exc
            for fee_id, _ in allocations:
                fee = session.scalar(select(SchoolRecord).where(
                    SchoolRecord.id == fee_id,
                    SchoolRecord.company_id == company_id,
                    SchoolRecord.resource == 'fees',
                    SchoolRecord.active.is_(True),
                ))
                if fee is None:
                    raise HTTPException(409, 'A selected fee is no longer active')
                assert_collection_authority(session, company_id, fee_id, install_id)
            profile = session.scalar(select(SchoolProfile).where(SchoolProfile.company_id == company_id))
            abbreviation = (
                profile.school_abbreviation if profile and profile.school_abbreviation
                else derive_school_abbreviation(profile.school_name if profile else '')
            )
            current_year = datetime.now(timezone.utc).year
            receipt = receipt_number(session, company_id, abbreviation, install_id, current_year)
            payment = SchoolFeePayment(
                id=str(uuid4()),
                company_id=company_id,
                student_id=student.id,
                academic_year_id=payload.academic_year_id,
                term_id=payload.term_id,
                receipt_number=receipt,
                amount_pesewas=payload.amount_pesewas,
                method=payload.method,
                transaction_reference=(payload.transaction_reference or '').strip(),
                notes=(payload.notes or '').strip(),
                cashier_id=cashier_id,
                cashier_name=cashier_name,
                installation_id=install_id,
                idempotency_key=payload.idempotency_key,
                payload_fingerprint=fingerprint,
                status='COMPLETED',
                snapshot_json='{}',
                created_at=now,
            )
            session.add(payment)
            session.flush()
            allocation_events = []
            for fee_id, amount in allocations:
                allocation_id = str(uuid4())
                session.add(SchoolFeePaymentAllocation(
                    id=allocation_id,
                    company_id=company_id,
                    payment_id=payment.id,
                    fee_record_id=fee_id,
                    amount_pesewas=amount,
                    created_at=now,
                ))
                allocation_events.append({
                    'id': allocation_id,
                    'feeRecordId': fee_id,
                    'amountPesewas': amount,
                })
            session.flush()
            updated = statement(
                session, company_id, student,
                payload.academic_year_id, payload.term_id,
            )
            student_data = record_data(student)
            fee_lines = []
            for fee_id, amount in allocations:
                fee = fee_map[fee_id]
                remaining = next(item['balancePesewas'] for item in updated['fees'] if item['id'] == fee_id)
                fee_lines.append({
                    **fee,
                    'allocatedPesewas': amount,
                    'remainingPesewas': remaining,
                })
            year = session.get(AcademicYear, payload.academic_year_id)
            term = session.get(AcademicTerm, payload.term_id)
            snapshot = {
                'studentName': str(student_data.get('fullName') or ' '.join(
                    str(student_data.get(key) or '') for key in ('firstName', 'middleName', 'lastName')
                ).strip() or student.record_key),
                'studentNumber': student.record_key,
                'className': str(student_data.get('className') or ''),
                'stream': str(student_data.get('stream') or ''),
                'academicYear': year.name if year else '',
                'term': term.name if term else '',
                'schoolName': profile.school_name if profile else '',
                'schoolAddress': profile.address if profile else '',
                'schoolTelephone': profile.telephone if profile else '',
                'schoolEmail': profile.email if profile else '',
                'schoolLogoRef': profile.logo_ref if profile else '',
                'academicYearId': payload.academic_year_id,
                'termId': payload.term_id,
                'installationId': install_id,
                'fees': fee_lines,
                'remainingBalancePesewas': updated['outstandingPesewas'],
            }
            payment.snapshot_json = json.dumps(snapshot, ensure_ascii=False)
            enqueue_outbox(
                session,
                company_id=company_id,
                branch_id='',
                entity_type='school_fee_payment',
                entity_id=payment.id,
                operation='CREATE',
                payload={
                    'payment': payment_payload(payment),
                    'allocations': allocation_events,
                },
                idempotency_key=f'school-fee-payment:{payment.id}',
            )
            session.add(AuditLog(
                id=str(uuid4()), company_id=company_id, branch_id='',
                actor_user_id=cashier_id, action='school_fee_payment_created',
                target_user_id=payment.id, created_at=now,
            ))
            session.commit()
            return {'payment': payment_payload(payment), 'statement': updated}

    @router.get('/payments')
    def payment_history(
        request: Request,
        student_id: str = '',
        search: str = '',
        academic_year_id: str = '',
        term_id: str = '',
        date_from: str = '',
        date_to: str = '',
    ):
        company_id, _, _, _ = authorize(request, 'school_payments_view')
        with Session(engine) as session:
            query = select(SchoolFeePayment).where(SchoolFeePayment.company_id == company_id)
            if student_id:
                query = query.where(SchoolFeePayment.student_id == student_id)
            if academic_year_id:
                query = query.where(SchoolFeePayment.academic_year_id == academic_year_id)
            if term_id:
                query = query.where(SchoolFeePayment.term_id == term_id)
            if date_from:
                query = query.where(SchoolFeePayment.created_at >= date_from)
            if date_to:
                query = query.where(SchoolFeePayment.created_at <= f'{date_to}T23:59:59')
            items = [
                payment_payload(payment)
                for payment in session.scalars(query.order_by(SchoolFeePayment.created_at.desc()).limit(1000))
            ]
            needle = search.strip().casefold()
            if needle:
                items = [
                    item for item in items
                    if needle in item['receiptNumber'].casefold()
                    or needle in item['receiptReference'].casefold()
                    or needle in item['studentNumber'].casefold()
                    or needle in item['studentName'].casefold()
                ]
            return {'payments': items}

    @router.get('/report')
    def financial_report(
        request: Request,
        academic_year_id: str,
        term_id: str,
        class_name: str = '',
        stream: str = '',
        student_id: str = '',
        date_from: str = '',
        date_to: str = '',
        method: str = '',
        status: str = '',
    ):
        company_id, _, _, _ = authorize(request, 'school_financial_reports')
        if date_from and date_to and date_from > date_to:
            raise HTTPException(422, 'The end date must be on or after the start date')
        if method and method not in {'cash', 'mobile_money', 'bank_transfer'}:
            raise HTTPException(422, 'Choose a valid payment method')
        if status and status not in {'completed', 'reversed'}:
            raise HTTPException(422, 'Choose a valid payment status')
        with Session(engine) as session:
            year = session.scalar(select(AcademicYear).where(AcademicYear.id == academic_year_id, AcademicYear.company_id == company_id))
            term = session.scalar(select(AcademicTerm).where(AcademicTerm.id == term_id, AcademicTerm.company_id == company_id, AcademicTerm.academic_year_id == academic_year_id))
            if year is None or term is None:
                raise HTTPException(404, 'Choose a valid school academic year and term')
            fee_records = list(session.scalars(select(SchoolRecord).where(
                SchoolRecord.company_id == company_id, SchoolRecord.resource == 'fees', SchoolRecord.active.is_(True),
            )))
            student_rows = []
            fee_rows = []
            for student in session.scalars(select(SchoolRecord).where(
                SchoolRecord.company_id == company_id, SchoolRecord.resource == 'students', SchoolRecord.active.is_(True),
            )):
                data = record_data(student)
                if str(data.get('status', 'ACTIVE')).upper() in {'INACTIVE', 'WITHDRAWN', 'ARCHIVED'}:
                    continue
                if class_name and str(data.get('className') or '').casefold() != class_name.casefold():
                    continue
                if stream and str(data.get('stream') or '').casefold() != stream.casefold():
                    continue
                if student_id and student.id != student_id:
                    continue
                ledger = statement(session, company_id, student, academic_year_id, term_id,
                    fee_records=fee_records)
                name = str(data.get('fullName') or ' '.join(str(data.get(key) or '') for key in ('firstName', 'middleName', 'lastName')).strip() or student.record_key)
                student_rows.append({
                    'id': student.id, 'studentNumber': student.record_key, 'studentName': name,
                    'className': str(data.get('className') or ''), 'stream': str(data.get('stream') or ''),
                    'assignedPesewas': ledger['totalBilledPesewas'], 'collectedPesewas': ledger['totalPaidPesewas'],
                    'outstandingPesewas': ledger['outstandingPesewas'],
                    'previousArrearsPesewas': sum(item['outstandingPesewas'] for item in ledger['arrears']),
                })
                for fee in ledger['fees']:
                    fee_rows.append({**fee, 'studentId': student.id, 'studentNumber': student.record_key,
                        'studentName': name, 'className': str(data.get('className') or ''),
                        'stream': str(data.get('stream') or '')})
            student_ids = {item['id'] for item in student_rows}
            query = select(SchoolFeePayment).where(
                SchoolFeePayment.company_id == company_id,
                SchoolFeePayment.academic_year_id == academic_year_id,
                SchoolFeePayment.term_id == term_id,
            )
            if date_from: query = query.where(SchoolFeePayment.created_at >= date_from)
            if date_to: query = query.where(SchoolFeePayment.created_at <= f'{date_to}T23:59:59')
            if method: query = query.where(SchoolFeePayment.method == method)
            if status: query = query.where(SchoolFeePayment.status == status.upper())
            payments = [payment_payload(row) for row in session.scalars(query.order_by(SchoolFeePayment.created_at))
                        if row.student_id in student_ids]
            payment_ids = {item['id'] for item in payments}
            reversals = [{
                'paymentId': reversal.payment_id, 'reason': reversal.reason,
                'reversedByName': reversal.reversed_by_name, 'createdAt': reversal.created_at,
            } for reversal in session.scalars(select(SchoolFeePaymentReversal).where(
                SchoolFeePaymentReversal.company_id == company_id,
            )) if reversal.payment_id in payment_ids]
            return {
                'academicYear': year.name, 'term': term.name,
                'students': student_rows, 'fees': fee_rows,
                'payments': payments, 'reversals': reversals,
                'assignedPesewas': sum(item['assignedPesewas'] for item in student_rows),
                'collectedPesewas': sum(item['collectedPesewas'] for item in student_rows),
                'outstandingPesewas': sum(item['outstandingPesewas'] for item in student_rows),
                'previousArrearsPesewas': sum(item['previousArrearsPesewas'] for item in student_rows),
            }

    @router.get('/payments/idempotency/{key}')
    def payment_idempotency_status(key: str, request: Request):
        company_id, _, _, _ = authorize(request, 'school_payments_create')
        with Session(engine) as session:
            payment = session.scalar(select(SchoolFeePayment).where(
                SchoolFeePayment.company_id == company_id,
                SchoolFeePayment.idempotency_key == key,
            ))
            if payment is None:
                return {'found': False}
            student = session.get(SchoolRecord, payment.student_id)
            if student is None:
                raise HTTPException(409, 'The saved payment student record is unavailable')
            return {
                'found': True,
                'payment': payment_payload(payment),
                'statement': statement(
                    session, company_id, student,
                    payment.academic_year_id, payment.term_id,
                ),
            }

    @router.get('/payments/{payment_id}')
    def payment_detail(payment_id: str, request: Request):
        company_id, _, _, _ = authorize(request, 'school_payments_view')
        with Session(engine) as session:
            payment = session.scalar(select(SchoolFeePayment).where(
                SchoolFeePayment.id == payment_id,
                SchoolFeePayment.company_id == company_id,
            ))
            if payment is None:
                raise HTTPException(404, 'Payment was not found')
            return {'payment': payment_payload(payment)}

    @router.get('/payments/{payment_id}/receipt')
    def payment_receipt(payment_id: str, request: Request):
        company_id, _, _, _ = authorize(request, 'school_receipts_print')
        with Session(engine) as session:
            payment = session.scalar(select(SchoolFeePayment).where(
                SchoolFeePayment.id == payment_id,
                SchoolFeePayment.company_id == company_id,
            ))
            if payment is None:
                raise HTTPException(404, 'Payment receipt was not found')
            return {'payment': payment_payload(payment)}

    @router.post('/payments/{payment_id}/reverse')
    def reverse_payment(
        payment_id: str,
        payload: SchoolFeePaymentReversalPayload,
        request: Request,
    ):
        company_id, actor_id, actor_name, _ = authorize(request, 'school_payments_reverse')
        now = now_iso()
        with Session(engine) as session:
            if session.get_bind().dialect.name == 'sqlite':
                session.connection().exec_driver_sql('BEGIN IMMEDIATE')
            payment = session.scalar(select(SchoolFeePayment).where(
                SchoolFeePayment.id == payment_id,
                SchoolFeePayment.company_id == company_id,
            ))
            if payment is None:
                raise HTTPException(404, 'Payment was not found')
            if payment.status != 'COMPLETED':
                raise HTTPException(409, 'Only a completed payment can be reversed')
            reversal = SchoolFeePaymentReversal(
                id=str(uuid4()),
                company_id=company_id,
                payment_id=payment.id,
                reason=payload.reason.strip(),
                reversed_by=actor_id,
                reversed_by_name=actor_name,
                created_at=now,
            )
            session.add(reversal)
            payment.status = 'REVERSED'
            student = session.get(SchoolRecord, payment.student_id)
            if student is None:
                raise HTTPException(409, 'Payment student record is unavailable')
            updated = statement(
                session,
                company_id,
                student,
                payment.academic_year_id,
                payment.term_id,
            )
            enqueue_outbox(
                session,
                company_id=company_id,
                branch_id='',
                entity_type='school_fee_payment_reversal',
                entity_id=reversal.id,
                operation='CREATE',
                payload={
                    'id': reversal.id,
                    'paymentId': payment.id,
                    'reason': reversal.reason,
                    'reversedBy': reversal.reversed_by,
                    'reversedByName': reversal.reversed_by_name,
                    'createdAt': reversal.created_at,
                },
                idempotency_key=f'school-fee-payment-reversal:{payment.id}',
            )
            session.add(AuditLog(
                id=str(uuid4()), company_id=company_id, branch_id='',
                actor_user_id=actor_id, action='school_fee_payment_reversed',
                target_user_id=payment.id, created_at=now,
            ))
            session.commit()
            return {'payment': payment_payload(payment), 'statement': updated}

    return router


router = school_fees_router()
