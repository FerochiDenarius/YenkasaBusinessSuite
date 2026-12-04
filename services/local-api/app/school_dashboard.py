import json
from collections import Counter
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.main import (
    AcademicTerm,
    AcademicYear,
    AuditLog,
    Company,
    Owner,
    SchoolFeeLegacyBalance,
    SchoolFeePayment,
    SchoolFeePaymentAllocation,
    SchoolProfile,
    SchoolRecord,
    UserAccount,
    engine,
    owner_sessions,
    require_school_actor,
    school_user_has_permission,
)


ATTENDANCE_STATUSES = {'PRESENT', 'ABSENT', 'LATE', 'EXCUSED'}
INACTIVE_STUDENT_STATUSES = {'INACTIVE', 'WITHDRAWN', 'ARCHIVED', 'REJECTED', 'PENDING', 'DRAFT'}


def school_dashboard_router() -> APIRouter:
    router = APIRouter(prefix='/api/school')

    def authorize(request: Request) -> tuple[int, bool, UserAccount | None]:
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
                return owner.company_id, True, None

        actor = require_school_actor(request, permission='school_dashboard_view')
        return actor.company_id, False, actor

    def record_data(record: SchoolRecord) -> dict:
        try:
            value = json.loads(record.data_json or '{}')
        except json.JSONDecodeError:
            return {}
        return value if isinstance(value, dict) else {}

    def has_permission(is_owner: bool, actor: UserAccount | None, permission: str) -> bool:
        return is_owner or bool(actor and school_user_has_permission(actor, permission))

    def active_students(session: Session, company_id: int) -> list[tuple[SchoolRecord, dict]]:
        rows = session.scalars(select(SchoolRecord).where(
            SchoolRecord.company_id == company_id,
            SchoolRecord.resource == 'students',
            SchoolRecord.active.is_(True),
        )).all()
        admissions = session.scalars(select(SchoolRecord).where(
            SchoolRecord.company_id == company_id,
            SchoolRecord.resource == 'admissions',
            SchoolRecord.active.is_(True),
        )).all()
        excluded_ids: set[str] = set()
        excluded_numbers: set[str] = set()
        for admission in admissions:
            data = record_data(admission)
            if str(data.get('status') or '').strip().upper() not in INACTIVE_STUDENT_STATUSES:
                continue
            student_id = str(data.get('studentRecordId') or '').strip()
            student_number = str(data.get('studentNumber') or '').strip().casefold()
            if student_id:
                excluded_ids.add(student_id)
            if student_number:
                excluded_numbers.add(student_number)

        result = []
        for row in rows:
            data = record_data(row)
            status = str(data.get('status') or 'ACTIVE').strip().upper()
            if status in INACTIVE_STUDENT_STATUSES:
                continue
            if row.id in excluded_ids or row.record_key.casefold() in excluded_numbers:
                continue
            result.append((row, data))
        return result

    def active_period(session: Session, company_id: int) -> tuple[AcademicYear | None, AcademicTerm | None]:
        year = session.scalar(
            select(AcademicYear)
            .where(AcademicYear.company_id == company_id, AcademicYear.active.is_(True))
            .order_by(AcademicYear.start_date.desc(), AcademicYear.name.desc())
            .limit(1)
        )
        if year is None:
            return None, None
        term = session.scalar(
            select(AcademicTerm)
            .where(
                AcademicTerm.company_id == company_id,
                AcademicTerm.academic_year_id == year.id,
                AcademicTerm.active.is_(True),
                AcademicTerm.is_current.is_(True),
            )
            .order_by(AcademicTerm.sort_order, AcademicTerm.start_date)
            .limit(1)
        )
        return year, term

    def fee_matches_period(data: dict, year: AcademicYear, term: AcademicTerm) -> bool:
        year_id = str(data.get('academicYearId') or '')
        year_name = str(data.get('academicYear') or '')
        term_id = str(data.get('termId') or '')
        term_name = str(data.get('term') or data.get('period') or '')
        if year_id and year_id != year.id:
            return False
        if not year_id and year_name and year_name.casefold() != year.name.casefold():
            return False
        if term_id and term_id != term.id:
            return False
        if not term_id and term_name and term_name.casefold() != term.name.casefold():
            return False
        return True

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
            except (InvalidOperation, TypeError, ValueError):
                raise HTTPException(422, 'A fee assignment has an invalid billed amount') from None
        if result < 0:
            raise HTTPException(422, 'A fee assignment has an invalid billed amount')
        return result

    def financial_totals(
        session: Session,
        company_id: int,
        year: AcademicYear,
        term: AcademicTerm,
        students: list[tuple[SchoolRecord, dict]],
    ) -> dict:
        fee_rows = session.scalars(select(SchoolRecord).where(
            SchoolRecord.company_id == company_id,
            SchoolRecord.resource == 'fees',
            SchoolRecord.active.is_(True),
        )).all()
        fee_records = []
        for row in fee_rows:
            data = record_data(row)
            if fee_matches_period(data, year, term):
                fee_records.append((row, data))
        legacy_paid = {
            row.fee_record_id: row.amount_pesewas
            for row in session.scalars(select(SchoolFeeLegacyBalance).where(
                SchoolFeeLegacyBalance.company_id == company_id,
            ))
        }
        allocations = session.execute(
            select(
                SchoolFeePayment.student_id,
                SchoolFeePaymentAllocation.fee_record_id,
                func.sum(SchoolFeePaymentAllocation.amount_pesewas),
            )
            .join(
                SchoolFeePayment,
                SchoolFeePayment.id == SchoolFeePaymentAllocation.payment_id,
            )
            .where(
                SchoolFeePayment.company_id == company_id,
                SchoolFeePayment.academic_year_id == year.id,
                SchoolFeePayment.term_id == term.id,
                SchoolFeePayment.status == 'COMPLETED',
                SchoolFeePaymentAllocation.company_id == company_id,
            )
            .group_by(
                SchoolFeePayment.student_id,
                SchoolFeePaymentAllocation.fee_record_id,
            )
        ).all()
        allocated = {
            (row[0], row[1]): int(row[2] or 0)
            for row in allocations
        }

        total_billed = 0
        total_paid = 0
        for student, student_data in students:
            class_name = str(student_data.get('className') or '').casefold()
            for fee, data in fee_records:
                student_number = str(data.get('studentNumber') or '')
                student_record_id = str(data.get('studentRecordId') or '')
                if student_number or student_record_id:
                    belongs = (
                        student_record_id == student.id
                        or student_number.casefold() == student.record_key.casefold()
                    )
                else:
                    belongs = bool(class_name) and str(data.get('className') or '').casefold() == class_name
                if not belongs:
                    continue
                billed = fee_amount_pesewas(data)
                paid = min(
                    billed,
                    int(legacy_paid.get(fee.id, 0))
                    + allocated.get((student.id, fee.id), 0),
                )
                total_billed += billed
                total_paid += paid

        return {
            'assignedPesewas': total_billed,
            'collectedPesewas': total_paid,
            'outstandingPesewas': max(0, total_billed - total_paid),
        }

    def local_date(value: object) -> date | None:
        text = str(value or '').strip()
        if len(text) < 10:
            return None
        try:
            return date.fromisoformat(text[:10])
        except ValueError:
            return None

    def attendance_day(
        day: date,
        total_students: int,
        records: dict[str, str],
    ) -> dict:
        counts = Counter(records.values())
        recorded = sum(counts[status] for status in ATTENDANCE_STATUSES)
        return {
            'date': day.isoformat(),
            'present': counts['PRESENT'],
            'absent': counts['ABSENT'],
            'late': counts['LATE'],
            'excused': counts['EXCUSED'],
            'recorded': recorded,
            'unrecorded': max(0, total_students - recorded),
            'hasRecords': recorded > 0,
            'attendanceRatePercent': (
                round((counts['PRESENT'] + counts['LATE']) * 100 / recorded, 1)
                if recorded
                else None
            ),
        }

    def attendance_summary(
        session: Session,
        company_id: int,
        students: list[tuple[SchoolRecord, dict]],
        today: date,
    ) -> dict:
        total = len(students)
        week_start = today - timedelta(days=today.weekday())
        days = [week_start + timedelta(days=index) for index in range(7)]
        active_ids = {row.id for row, _ in students}
        student_ids_by_number = {
            row.record_key.strip().casefold(): row.id
            for row, _ in students
        }
        day_records: dict[date, dict[str, tuple[str, str, str]]] = {
            day: {} for day in days
        }
        attendance_rows = session.scalars(select(SchoolRecord).where(
            SchoolRecord.company_id == company_id,
            SchoolRecord.resource == 'attendance',
            SchoolRecord.active.is_(True),
        )).all()
        for row in attendance_rows:
            data = record_data(row)
            record_date = local_date(data.get('date'))
            if record_date not in day_records:
                continue
            student_id = str(data.get('studentRecordId') or '')
            if student_id not in active_ids:
                student_number = str(data.get('studentNumber') or '').strip().casefold()
                student_id = student_ids_by_number.get(student_number, '')
            if not student_id:
                continue
            status = str(data.get('status') or '').strip().upper()
            if status not in ATTENDANCE_STATUSES:
                continue
            updated = row.updated_at or row.created_at or ''
            previous = day_records[record_date].get(student_id)
            candidate = (updated, row.id, status)
            if previous is None or candidate[:2] >= previous[:2]:
                day_records[record_date][student_id] = candidate

        summaries = []
        for day in days:
            statuses = {
                student_id: value[2]
                for student_id, value in day_records[day].items()
            }
            summaries.append(attendance_day(day, total, statuses))
        today_summary = next(summary for summary in summaries if summary['date'] == today.isoformat())
        today_summary['totalStudents'] = total
        return {'today': today_summary, 'weekly': summaries}

    def allowed_activity(action: str, permissions: dict[str, bool]) -> bool:
        rules = (
            ('school_fee_', 'financials'),
            ('school_admission_', 'admissions'),
            ('school_students_', 'students'),
            ('school_teachers_', 'staff'),
            ('school_classes_', 'classes'),
            ('school_subjects_', 'subjects'),
            ('school_grading_', 'subjects'),
            ('school_attendance_', 'attendance'),
            ('school_examinations_', 'examinations'),
            ('school_exam_results_', 'examinations'),
            ('school_timetable_', 'timetable'),
            ('school_profile_', 'setup'),
            ('academic_year_', 'setup'),
            ('academic_term_', 'setup'),
            ('school_setup_', 'setup'),
        )
        return any(action.startswith(prefix) and permissions.get(key, False) for prefix, key in rules)

    def activity_title(action: str) -> str:
        exact = {
            'school_admission_completed': 'Admission completed',
            'school_fee_payment_created': 'Fee payment recorded',
            'school_fee_payment_reversed': 'Fee payment reversed',
            'school_fee_assignment_created': 'Fee assignment created',
            'school_fee_assignment_updated': 'Fee assignment updated',
            'school_profile_saved': 'School profile updated',
            'academic_year_saved': 'Academic year updated',
            'academic_term_saved': 'Academic term updated',
        }
        if action in exact:
            return exact[action]
        parts = action.removeprefix('school_').rsplit('_', 1)
        resource = parts[0].replace('_', ' ').capitalize()
        operation = parts[1].replace('_', ' ').rstrip('d') if len(parts) == 2 else 'updated'
        if operation == 'create':
            operation = 'created'
        elif operation == 'update':
            operation = 'updated'
        elif operation == 'deactivate':
            operation = 'archived'
        return f'{resource} {operation}'

    def dashboard_events(
        session: Session,
        company_id: int,
        today: date,
    ) -> list[dict]:
        records = session.scalars(select(SchoolRecord).where(
            SchoolRecord.company_id == company_id,
            SchoolRecord.resource == 'examinations',
            SchoolRecord.active.is_(True),
        )).all()
        events = []
        for row in records:
            data = record_data(row)
            event_date = local_date(data.get('date'))
            if event_date is None or event_date < today:
                continue
            events.append({
                'id': row.id,
                'title': str(data.get('title') or row.record_key),
                'date': event_date.isoformat(),
                'className': str(data.get('className') or ''),
                'subject': str(data.get('subject') or ''),
            })
        return sorted(events, key=lambda event: (event['date'], event['title'].casefold()))[:5]

    @router.get('/dashboard')
    def school_dashboard(request: Request) -> dict:
        company_id, is_owner, actor = authorize(request)
        permissions = {
            'students': has_permission(is_owner, actor, 'students_view'),
            'staff': has_permission(is_owner, actor, 'teachers_view'),
            'classes': (
                has_permission(is_owner, actor, 'classes_view')
                or has_permission(is_owner, actor, 'school_setup_view')
            ),
            'subjects': (
                has_permission(is_owner, actor, 'subjects_view')
                or has_permission(is_owner, actor, 'school_setup_view')
            ),
            'attendance': has_permission(is_owner, actor, 'attendance_view'),
            'financials': (
                has_permission(is_owner, actor, 'school_financial_reports')
                or (
                    has_permission(is_owner, actor, 'school_payments_view')
                    and has_permission(is_owner, actor, 'school_fees_view')
                )
            ),
            'admissions': has_permission(is_owner, actor, 'admissions_view'),
            'examinations': has_permission(is_owner, actor, 'examinations_view'),
            'timetable': has_permission(is_owner, actor, 'timetable_view'),
            'setup': has_permission(is_owner, actor, 'school_setup_view'),
        }
        can_show_attendance = permissions['attendance'] and permissions['students']
        with Session(engine) as session:
            company = session.get(Company, company_id)
            if company is None or company.industry_profile != 'SCHOOL_MANAGEMENT':
                raise HTTPException(403, 'This account is not authorized for School Management')
            profile = session.scalar(select(SchoolProfile).where(
                SchoolProfile.company_id == company_id,
            ))
            try:
                school_timezone = ZoneInfo((company.timezone or '').strip() or 'UTC')
            except ZoneInfoNotFoundError:
                raise HTTPException(422, 'Configure a valid school timezone before using the dashboard') from None
            now = datetime.now(school_timezone)
            today = now.date()
            year, term = active_period(session, company_id)
            payload = {
                'school': {
                    'name': (
                        profile.school_name
                        if profile and profile.school_name
                        else company.trading_name
                    ),
                    'logoRef': (
                        profile.logo_ref
                        if profile and profile.logo_ref
                        else company.logo_ref
                    ),
                },
                'academicPeriod': (
                    {
                        'academicYear': year.name,
                        'term': term.name if term else '',
                    }
                    if year
                    else None
                ),
                'generatedAt': now.isoformat(timespec='seconds'),
            }

            need_students = (
                permissions['students']
                or can_show_attendance
                or (permissions['financials'] and year is not None and term is not None)
            )
            students = active_students(session, company_id) if need_students else []
            if permissions['students']:
                payload['studentCount'] = len(students)
                configured_levels = []
                if profile:
                    try:
                        configured_levels = json.loads(profile.school_levels_json or '[]')
                    except json.JSONDecodeError:
                        configured_levels = []
                configured_levels = [
                    str(level).strip()
                    for level in configured_levels
                    if isinstance(level, str) and level.strip()
                ] if isinstance(configured_levels, list) else []
                class_rows = session.scalars(select(SchoolRecord).where(
                    SchoolRecord.company_id == company_id,
                    SchoolRecord.resource == 'classes',
                    SchoolRecord.active.is_(True),
                )).all()
                levels_by_class = {
                    str(data.get('name') or row.record_key).casefold(): str(data.get('educationalLevel') or '').strip()
                    for row in class_rows
                    for data in [record_data(row)]
                }
                level_counts = Counter()
                for student, data in students:
                    class_name = str(data.get('className') or '')
                    level = str(
                        data.get('educationalLevel')
                        or data.get('level')
                        or levels_by_class.get(class_name.casefold())
                        or ''
                    ).strip()
                    configured = next(
                        (candidate for candidate in configured_levels if candidate.casefold() == level.casefold()),
                        '',
                    )
                    level_counts[configured or 'UNSPECIFIED'] += 1
                payload['enrolmentByLevel'] = [
                    {'level': level, 'count': level_counts.pop(level, 0)}
                    for level in configured_levels
                ]
                if level_counts.get('UNSPECIFIED'):
                    payload['enrolmentByLevel'].append({
                        'level': 'UNSPECIFIED',
                        'count': level_counts['UNSPECIFIED'],
                    })

            if permissions['staff']:
                staff_rows = session.scalars(select(SchoolRecord).where(
                    SchoolRecord.company_id == company_id,
                    SchoolRecord.resource == 'teachers',
                    SchoolRecord.active.is_(True),
                )).all()
                payload['staffCount'] = sum(
                    1 for row in staff_rows
                    if str(record_data(row).get('status') or 'ACTIVE').strip().upper()
                    not in INACTIVE_STUDENT_STATUSES
                )
            if permissions['classes']:
                payload['classCount'] = int(session.scalar(select(func.count(SchoolRecord.id)).where(
                    SchoolRecord.company_id == company_id,
                    SchoolRecord.resource == 'classes',
                    SchoolRecord.active.is_(True),
                )) or 0)
            if permissions['subjects']:
                payload['subjectCount'] = int(session.scalar(select(func.count(SchoolRecord.id)).where(
                    SchoolRecord.company_id == company_id,
                    SchoolRecord.resource == 'subjects',
                    SchoolRecord.active.is_(True),
                )) or 0)
            if can_show_attendance:
                payload['attendance'] = attendance_summary(
                    session, company_id, students, today,
                )
            if permissions['financials']:
                if year and term:
                    payload['financial'] = {
                        'available': True,
                        'academicYear': year.name,
                        'term': term.name,
                        **financial_totals(session, company_id, year, term, students),
                    }
                else:
                    payload['financial'] = {
                        'available': False,
                        'academicYear': year.name if year else '',
                        'term': '',
                    }

            activity_permissions = {
                **permissions,
                'attendance': can_show_attendance,
            }
            audit_rows = session.scalars(select(AuditLog).where(
                AuditLog.company_id == company_id,
            ).order_by(AuditLog.created_at.desc()).limit(100)).all()
            payload['recentActivities'] = [
                {
                    'id': row.id,
                    'title': activity_title(row.action),
                    'createdAt': row.created_at,
                }
                for row in audit_rows
                if row.action.startswith('school_') or row.action.startswith('academic_')
                if allowed_activity(row.action, activity_permissions)
            ][:6]
            payload['upcomingEvents'] = (
                dashboard_events(session, company_id, today)
                if permissions['examinations']
                else []
            )
            return payload

    return router


router = school_dashboard_router()
