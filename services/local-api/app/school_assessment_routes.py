"""Academic Reports assessment records on the existing school record and outbox store."""

import hashlib
import json
from decimal import Decimal
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from .school_assessments import assessment_totals, decimal_mark, rounded_mark, validate_structure

router = APIRouter(prefix='/api/school/assessments')
STRUCTURES = 'assessment-structures'
SCORES = 'assessment-scores'
SUBMISSIONS = 'assessment-submissions'
ASSIGNMENTS = 'assessment-assignments'


def _main():
    from . import main
    return main


def _data(record) -> dict:
    try:
        value = json.loads(record.data_json or '{}')
        return value if isinstance(value, dict) else {}
    except (ValueError, TypeError):
        return {}


def _key(*parts: str) -> str:
    return hashlib.sha256(json.dumps(parts, separators=(',', ':')).encode()).hexdigest()


def _records(session, company_id: int, resource: str):
    m = _main()
    return session.scalars(select(m.SchoolRecord).where(
        m.SchoolRecord.company_id == company_id,
        m.SchoolRecord.resource == resource,
        m.SchoolRecord.active == True,
    )).all()


def _save(session, company_id: int, resource: str, key: str, data: dict, existing=None):
    m = _main()
    now = m.now_iso()
    if existing is None:
        existing = m.SchoolRecord(
            id=str(uuid4()), company_id=company_id, resource=resource,
            record_key=key, data_json='{}', active=True,
            created_at=now, updated_at=now,
        )
        session.add(existing)
    existing.data_json = json.dumps(data, ensure_ascii=False)
    existing.updated_at = now
    session.flush()
    m.enqueue_outbox(
        session, company_id=company_id, branch_id='',
        entity_type='school_' + resource.replace('-', '_'),
        entity_id=existing.id, operation='UPSERT',
        payload=m.school_record_payload(existing),
        idempotency_key=f'academic-assessment:{existing.id}:{uuid4()}',
    )
    return existing


def _actor(request: Request, permission: str, *, manager=False):
    m = _main()
    if request.headers.get('x-school-user-session'):
        user = m.require_school_actor(request, permission=permission)
        if manager and user.role not in {'HEADMASTER', 'SCHOOL_ADMINISTRATOR'}:
            raise HTTPException(403, 'Only a Headmaster or authorized administrator can manage assessments')
        return user.company_id, user
    if request.headers.get('x-user-id'):
        raise HTTPException(403, 'Use an authenticated school session')
    m.require_hq(request)
    return 1, None


def _teacher_pairs(session, company_id: int, user, classes, subjects) -> set[tuple[str, str]]:
    if user is None or user.role != 'TEACHER':
        return {(class_row.id, subject_row.id) for class_row in classes for subject_row in subjects}
    # Explicit assignments are authorized by a manager and are authoritative,
    # including an empty list (revocation). Preserve legacy timetable access
    # for teachers whose assignments have not yet been explicitly configured.
    explicit = [row for row in _records(session, company_id, ASSIGNMENTS)
                if row.record_key == _key(user.id)]
    if explicit:
        data = _data(explicit[0])
        if len(explicit) != 1 or data.get('userId') != user.id or not isinstance(data.get('pairs'), list):
            return set()
        valid_classes = {row.id for row in classes}
        valid_subjects = {row.id for row in subjects}
        return {(item['classId'], item['subjectId'])
                for item in data['pairs']
                if isinstance(item, dict)
                and isinstance(item.get('classId'), str)
                and isinstance(item.get('subjectId'), str)
                and item['classId'] in valid_classes
                and item['subjectId'] in valid_subjects}
    def normalized(value):
        return str(value or '').strip().casefold()

    staff_rows = _records(session, company_id, 'teachers')
    if user.staff_record_id:
        staff = next((row for row in staff_rows if row.id == user.staff_record_id), None)
    else:
        # Older accounts may have a staff number but no linked record ID.
        # Only use a unique exact staff number; never guess by display name.
        staff_number = normalized(user.staff_id)
        matching = [row for row in staff_rows if staff_number and staff_number in {
            normalized(row.record_key), normalized(_data(row).get('staffNumber')),
        }]
        staff = matching[0] if len(matching) == 1 else None
        if staff is not None:
            m = _main()
            other_teachers = session.scalars(select(m.UserAccount).where(
                m.UserAccount.company_id == company_id,
                m.UserAccount.branch_id == '',
                m.UserAccount.role == 'TEACHER',
                m.UserAccount.active == True,
                m.UserAccount.id != user.id,
            )).all()
            if any(other.staff_record_id == staff.id or normalized(other.staff_id) == staff_number
                   for other in other_teachers):
                staff = None
    if staff is None:
        return set()

    def staff_aliases(row):
        data = _data(row)
        return {normalized(value) for value in (
            row.id, row.record_key, data.get('fullName'), data.get('staffNumber'),
        ) if normalized(value)}

    identities = staff_aliases(staff) | {normalized(value) for value in (user.full_name, user.staff_id) if normalized(value)}
    # Names and identifiers must resolve unambiguously within the school.
    identities -= set().union(*(staff_aliases(row) for row in staff_rows if row.id != staff.id))
    pairs = set()
    for row in _records(session, company_id, 'timetable'):
        item = _data(row)
        if normalized(item.get('teacher')) not in identities:
            continue
        matching_classes = [class_row for class_row in classes if normalized(item.get('className')) in {
            normalized(class_row.record_key), normalized(_data(class_row).get('name')),
            normalized(class_row.id),
        } - {''}]
        matching_subjects = [subject_row for subject_row in subjects if normalized(item.get('subject')) in {
            normalized(subject_row.record_key), normalized(_data(subject_row).get('name')),
            normalized(_data(subject_row).get('code')), normalized(subject_row.id),
        } - {''}]
        if len(matching_classes) == 1 and len(matching_subjects) == 1:
            pairs.add((matching_classes[0].id, matching_subjects[0].id))
    return pairs


def _scope(session, company_id: int, year_id: str, term_id: str,
           class_id: str, subject_id: str, user=None):
    m = _main()
    year = session.get(m.AcademicYear, year_id)
    term = session.get(m.AcademicTerm, term_id)
    classes = _records(session, company_id, 'classes')
    subjects = _records(session, company_id, 'subjects')
    class_row = next((row for row in classes if row.id == class_id), None)
    subject_row = next((row for row in subjects if row.id == subject_id), None)
    if not year or year.company_id != company_id or not term or term.company_id != company_id or term.academic_year_id != year_id:
        raise HTTPException(422, 'Choose an academic year and term from this school')
    if class_row is None or subject_row is None:
        raise HTTPException(422, 'Choose an active class and subject from this school')
    if (class_id, subject_id) not in _teacher_pairs(session, company_id, user, classes, subjects):
        raise HTTPException(403, 'This class and subject are not assigned to this teacher')
    return year, term, class_row, subject_row


def _active_structure(session, company_id, year_id, term_id, class_id):
    matches = [row for row in _records(session, company_id, STRUCTURES)
               if (lambda data: data.get('yearId') == year_id and data.get('termId') == term_id
                   and data.get('classId') == class_id and data.get('status') == 'ACTIVE')(_data(row))]
    if len(matches) > 1:
        raise HTTPException(409, 'Conflicting active assessment structures require administrator review')
    return matches[0] if matches else None


def _student_rows(session, company_id, class_row):
    def aliases(row):
        return {str(value).strip().casefold() for value in (
            row.id, row.record_key, _data(row).get('name'),
        ) if str(value or '').strip()}

    class_names = aliases(class_row)
    # Admission and student forms store the class record key, which can differ
    # from its display name (e.g. J1 vs Junior High 1).
    class_names -= set().union(*(aliases(row) for row in _records(session, company_id, 'classes')
                                  if row.id != class_row.id))
    return sorted((row for row in _records(session, company_id, 'students')
                   if str(_data(row).get('className') or '').strip().casefold() in class_names),
                  key=lambda row: (str(_data(row).get('lastName') or '').casefold(), row.id))


def _submission(session, company_id, year_id, term_id, class_id, subject_id, structure_id):
    key = _key(year_id, term_id, class_id, subject_id, structure_id)
    row = next((row for row in _records(session, company_id, SUBMISSIONS) if row.record_key == key), None)
    return key, row


def _score(session, company_id, year_id, term_id, class_id, subject_id, structure_id, student_id):
    key = _key(year_id, term_id, class_id, subject_id, structure_id, student_id)
    row = next((row for row in _records(session, company_id, SCORES) if row.record_key == key), None)
    return key, row


def _register(session, company_id, user, year_id, term_id, class_id, subject_id, structure_id=''):
    m = _main()
    year, term, class_row, subject_row = _scope(
        session, company_id, year_id, term_id, class_id, subject_id, user)
    structure = session.get(m.SchoolRecord, structure_id) if structure_id else _active_structure(
        session, company_id, year_id, term_id, class_id)
    if structure is not None and (structure.company_id != company_id or structure.resource != STRUCTURES
                                  or any(_data(structure).get(field) != value for field, value in (
                                      ('yearId', year_id), ('termId', term_id), ('classId', class_id)))):
        raise HTTPException(403, 'Assessment structure does not belong to this class and period')
    if structure is None:
        raise HTTPException(409, 'Assessment Pending: no structure is applied to this class and term')
    definition = _data(structure)
    _, submission = _submission(session, company_id, year_id, term_id, class_id, subject_id, structure.id)
    status = _data(submission).get('status', 'DRAFT') if submission else 'DRAFT'
    students = []
    for student in _student_rows(session, company_id, class_row):
        _, score_row = _score(session, company_id, year_id, term_id, class_id, subject_id,
                              structure.id, student.id)
        student_data = _data(student)
        scores = _data(score_row).get('scores', {}) if score_row else {}
        totals = assessment_totals(definition, scores)
        students.append({
            'id': student.id, 'studentNumber': student_data.get('studentNumber') or student.record_key,
            'studentName': (' '.join(filter(None, [student_data.get('firstName'), student_data.get('lastName')])))
                            or student_data.get('fullName') or student.record_key,
            'scores': scores, 'scoreRecordId': score_row.id if score_row else None, **totals,
        })
    return {'year': {'id': year.id, 'name': year.name},
            'term': {'id': term.id, 'name': term.name},
            'class': m.school_record_payload(class_row),
            'subject': m.school_record_payload(subject_row),
            'structure': m.school_record_payload(structure),
            'submission': m.school_record_payload(submission) if submission else None,
            'status': status, 'students': students}


@router.get('/context')
def assessment_context(request: Request) -> dict:
    company_id, user = _actor(request, 'school_assessment_entry' if request.headers.get('x-school-user-session')
                              and _main().require_school_actor(request).role == 'TEACHER'
                              else 'school_assessment_setup')
    m = _main()
    with Session(m.engine) as session:
        years = session.scalars(select(m.AcademicYear).where(m.AcademicYear.company_id == company_id)).all()
        classes = _records(session, company_id, 'classes')
        subjects = _records(session, company_id, 'subjects')
        pairs = _teacher_pairs(session, company_id, user, classes, subjects)
        if user is not None and user.role == 'TEACHER':
            classes = [row for row in classes if any(pair[0] == row.id for pair in pairs)]
            subjects = [row for row in subjects if any(pair[1] == row.id for pair in pairs)]
        structures = _records(session, company_id, STRUCTURES)
        if user is not None and user.role == 'TEACHER':
            structures = [row for row in structures if _data(row).get('status') == 'ACTIVE'
                          and any(pair[0] == _data(row).get('classId') for pair in pairs)]
        return {
            'years': [m.academic_year_payload(session, year) for year in years],
            'classes': [m.school_record_payload(row) for row in classes],
            'subjects': [m.school_record_payload(row) for row in subjects],
            'assignedPairs': [{'classId': class_id, 'subjectId': subject_id}
                              for class_id, subject_id in sorted(pairs)],
            'structures': [m.school_record_payload(row) for row in structures],
            'submissions': [] if user is not None and user.role == 'TEACHER' else
                [m.school_record_payload(row) for row in _records(session, company_id, SUBMISSIONS)],
        }


@router.get('/teacher-assignments')
def list_teacher_assignments(request: Request) -> dict:
    company_id, _ = _actor(request, 'school_assessment_setup', manager=True)
    m = _main()
    with Session(m.engine) as session:
        classes = _records(session, company_id, 'classes')
        subjects = _records(session, company_id, 'subjects')
        records = _records(session, company_id, ASSIGNMENTS)
        teachers = session.scalars(select(m.UserAccount).where(
            m.UserAccount.company_id == company_id,
            m.UserAccount.branch_id == '',
            m.UserAccount.role == 'TEACHER',
            m.UserAccount.active == True,
        ).order_by(m.UserAccount.full_name)).all()
        return {'teachers': [{
            'id': teacher.id, 'fullName': teacher.full_name, 'username': teacher.username,
            'staffId': teacher.staff_id or '',
            'hasEntryPermission': m.school_user_has_permission(teacher, 'school_assessment_entry'),
            'configured': any(row.record_key == _key(teacher.id) for row in records),
            'pairs': [{'classId': c, 'subjectId': s}
                      for c, s in sorted(_teacher_pairs(session, company_id, teacher, classes, subjects))],
        } for teacher in teachers]}


@router.put('/teacher-assignments/{user_id}')
def set_teacher_assignments(user_id: str, payload: dict, request: Request) -> dict:
    company_id, actor = _actor(request, 'school_assessment_setup', manager=True)
    m = _main()
    pairs = payload.get('pairs')
    if not isinstance(pairs, list) or len(pairs) > 500:
        raise HTTPException(422, 'Choose up to 500 class and subject assignments')
    with Session(m.engine) as session:
        if session.get_bind().dialect.name == 'sqlite':
            session.connection().exec_driver_sql('BEGIN IMMEDIATE')
        teacher = session.get(m.UserAccount, user_id)
        if not teacher or teacher.company_id != company_id or teacher.role != 'TEACHER' or not teacher.active or teacher.branch_id != '':
            raise HTTPException(404, 'Active teacher account not found in this school')
        classes = {row.id for row in _records(session, company_id, 'classes')}
        subjects = {row.id for row in _records(session, company_id, 'subjects')}
        selected = set()
        for item in pairs:
            if not isinstance(item, dict) or not isinstance(item.get('classId'), str) or not isinstance(item.get('subjectId'), str):
                raise HTTPException(422, 'Invalid class and subject assignment')
            pair = (item['classId'], item['subjectId'])
            if pair[0] not in classes or pair[1] not in subjects:
                raise HTTPException(422, 'Choose active classes and subjects from this school')
            selected.add(pair)
        key = _key(user_id)
        existing = [row for row in _records(session, company_id, ASSIGNMENTS) if row.record_key == key]
        if len(existing) > 1:
            raise HTTPException(409, 'Conflicting teacher assignments require administrator review')
        data = {'userId': user_id, 'pairs': [{'classId': c, 'subjectId': s} for c, s in sorted(selected)],
                'updatedByUserId': actor.id if actor else 'HQ_OWNER'}
        record = _save(session, company_id, ASSIGNMENTS, key, data, existing[0] if existing else None)
        session.commit()
        return {'record': m.school_record_payload(record)}


@router.post('/structures')
def apply_assessment_structure(payload: dict, request: Request) -> dict:
    company_id, _ = _actor(request, 'school_assessment_setup', manager=True)
    m = _main()
    definition = validate_structure(payload)
    year_id, term_id = str(payload.get('yearId') or ''), str(payload.get('termId') or '')
    class_ids = payload.get('classIds')
    if not isinstance(class_ids, list) or not class_ids or len(class_ids) > 500 or len(set(class_ids)) != len(class_ids):
        raise HTTPException(422, 'Choose one or more unique classes')
    replace_group = str(payload.get('replaceGroupId') or '')
    with Session(m.engine) as session:
        if session.get_bind().dialect.name == 'sqlite':
            session.connection().exec_driver_sql('BEGIN IMMEDIATE')
        year = session.get(m.AcademicYear, year_id)
        term = session.get(m.AcademicTerm, term_id)
        if not year or year.company_id != company_id or not term or term.company_id != company_id or term.academic_year_id != year_id:
            raise HTTPException(422, 'Choose a valid academic year and term')
        classes = {row.id: row for row in _records(session, company_id, 'classes')}
        if any(class_id not in classes for class_id in class_ids):
            raise HTTPException(422, 'Choose active classes from this school')
        old = [row for row in _records(session, company_id, STRUCTURES)
               if _data(row).get('groupId') == replace_group and _data(row).get('status') == 'ACTIVE'] if replace_group else []
        if replace_group and (not old or any(_data(row).get('yearId') != year_id or _data(row).get('termId') != term_id for row in old)):
            raise HTTPException(409, 'The structure version to edit is no longer active in this period')
        for class_id in class_ids:
            active = _active_structure(session, company_id, year_id, term_id, class_id)
            if active and active not in old:
                raise HTTPException(409, 'A different active structure already applies to a selected class')
        group_id = replace_group or str(uuid4())
        version = max([int(_data(row).get('version', 0)) for row in old], default=0) + 1
        now = m.now_iso()
        for row in old:
            prior = _data(row)
            prior.update({'status': 'SUPERSEDED', 'supersededAt': now})
            _save(session, company_id, STRUCTURES, row.record_key, prior, row)
        created = []
        for class_id in class_ids:
            data = {**definition, 'groupId': group_id, 'version': version,
                    'yearId': year_id, 'termId': term_id, 'classId': class_id,
                    'className': _data(classes[class_id]).get('name') or classes[class_id].record_key,
                    'status': 'ACTIVE', 'appliedAt': now}
            row = _save(session, company_id, STRUCTURES,
                        _key(group_id, year_id, term_id, class_id, str(version)), data)
            created.append(m.school_record_payload(row))
        session.commit()
        return {'groupId': group_id, 'version': version, 'structures': created}


@router.get('/register')
def assessment_register(request: Request, year_id: str, term_id: str,
                        class_id: str, subject_id: str, structure_id: str = '') -> dict:
    company_id, user = _actor(request, 'school_assessment_entry')
    m = _main()
    with Session(m.engine) as session:
        return _register(session, company_id, user, year_id, term_id, class_id, subject_id, structure_id)


@router.put('/scores/{student_id}')
def save_assessment_score(student_id: str, payload: dict, request: Request) -> dict:
    company_id, user = _actor(request, 'school_assessment_entry')
    m = _main()
    year_id, term_id = str(payload.get('yearId') or ''), str(payload.get('termId') or '')
    class_id, subject_id = str(payload.get('classId') or ''), str(payload.get('subjectId') or '')
    with Session(m.engine) as session:
        if session.get_bind().dialect.name == 'sqlite':
            session.connection().exec_driver_sql('BEGIN IMMEDIATE')
        _, _, class_row, _ = _scope(session, company_id, year_id, term_id, class_id, subject_id, user)
        student = next((row for row in _student_rows(session, company_id, class_row) if row.id == student_id), None)
        if student is None:
            raise HTTPException(403, 'Student is not enrolled in the assigned class')
        structure = _active_structure(session, company_id, year_id, term_id, class_id)
        if structure is None or structure.id != payload.get('structureId'):
            candidate = session.get(m.SchoolRecord, str(payload.get('structureId') or ''))
            _, correction = _submission(session, company_id, year_id, term_id, class_id, subject_id,
                                        candidate.id) if candidate else ('', None)
            if (candidate is None or candidate.company_id != company_id or candidate.resource != STRUCTURES
                    or _data(candidate).get('yearId') != year_id or _data(candidate).get('termId') != term_id
                    or _data(candidate).get('classId') != class_id or correction is None
                    or _data(correction).get('status') != 'RETURNED'):
                raise HTTPException(409, 'Assessment structure has changed; refresh the register')
            structure = candidate
        definition = _data(structure)
        activity = next((item for item in definition['activities'] if item['id'] == payload.get('activityId')), None)
        if activity is None:
            raise HTTPException(422, 'Choose an activity in the applied structure')
        _, submission = _submission(session, company_id, year_id, term_id, class_id, subject_id, structure.id)
        if submission and _data(submission).get('status') not in {'DRAFT', 'RETURNED'}:
            raise HTTPException(409, 'Submitted assessment is locked until reopened for correction')
        value = payload.get('score')
        if value is not None and value != '':
            mark = decimal_mark(value, activity['name'])
            if mark < 0 or mark > Decimal(str(activity['maxMarks'])):
                raise HTTPException(422, 'Score is outside the activity maximum')
            value = rounded_mark(mark)
        else:
            value = None
        key, row = _score(session, company_id, year_id, term_id, class_id, subject_id,
                          structure.id, student_id)
        data = _data(row) if row else {
            'studentId': student_id, 'studentNumber': _data(student).get('studentNumber') or student.record_key,
            'yearId': year_id, 'termId': term_id, 'classId': class_id,
            'subjectId': subject_id, 'structureId': structure.id,
            'structureVersion': definition['version'], 'scores': {},
        }
        data['scores'][activity['id']] = value
        data.update(assessment_totals(definition, data['scores']))
        data['updatedByUserId'] = user.id if user else 'HQ_OWNER'
        saved = _save(session, company_id, SCORES, key, data, row)
        session.commit()
        return {'record': m.school_record_payload(saved), 'totals': assessment_totals(definition, data['scores'])}


@router.post('/submission')
def submit_assessment(payload: dict, request: Request) -> dict:
    company_id, user = _actor(request, 'school_assessment_entry')
    m = _main()
    year_id, term_id = str(payload.get('yearId') or ''), str(payload.get('termId') or '')
    class_id, subject_id = str(payload.get('classId') or ''), str(payload.get('subjectId') or '')
    action = str(payload.get('action') or 'DRAFT')
    if action not in {'DRAFT', 'SUBMITTED'}:
        raise HTTPException(422, 'Choose Save Draft or Submit Assessment')
    with Session(m.engine) as session:
        if session.get_bind().dialect.name == 'sqlite':
            session.connection().exec_driver_sql('BEGIN IMMEDIATE')
        register = _register(session, company_id, user, year_id, term_id, class_id, subject_id,
                             str(payload.get('structureId') or ''))
        if register['structure']['data'].get('status') != 'ACTIVE' and register['status'] != 'RETURNED':
            raise HTTPException(409, 'Only a reopened historical assessment may be corrected')
        if action == 'SUBMITTED' and (not register['students'] or any(not row['complete'] for row in register['students'])):
            raise HTTPException(422, 'Complete every assessment activity for each enrolled student before submission')
        structure = register['structure']
        key, row = _submission(session, company_id, year_id, term_id, class_id, subject_id, structure['id'])
        prior = _data(row) if row else {}
        if prior.get('status') not in {None, 'DRAFT', 'RETURNED'}:
            raise HTTPException(409, 'Assessment is already submitted or approved')
        now = m.now_iso()
        data = {**prior, 'yearId': year_id, 'termId': term_id, 'classId': class_id,
                'subjectId': subject_id, 'structureId': structure['id'],
                'structureVersion': structure['data']['version'], 'status': action,
                'submittedByUserId': user.id if user else 'HQ_OWNER',
                'submittedAt': now if action == 'SUBMITTED' else prior.get('submittedAt'),
                'reviewHistory': [*prior.get('reviewHistory', []),
                                  {'status': action, 'at': now, 'actorUserId': user.id if user else 'HQ_OWNER'}]}
        saved = _save(session, company_id, SUBMISSIONS, key, data, row)
        session.commit()
        return {'record': m.school_record_payload(saved)}


@router.post('/submissions/{submission_id}/review')
def review_assessment(submission_id: str, payload: dict, request: Request) -> dict:
    company_id, user = _actor(request, 'school_assessment_review', manager=True)
    m = _main()
    action = str(payload.get('action') or '')
    if action not in {'APPROVED', 'RETURNED'}:
        raise HTTPException(422, 'Choose Approve or Reopen for correction')
    with Session(m.engine) as session:
        if session.get_bind().dialect.name == 'sqlite':
            session.connection().exec_driver_sql('BEGIN IMMEDIATE')
        row = session.get(m.SchoolRecord, submission_id)
        if not row or row.company_id != company_id or row.resource != SUBMISSIONS:
            raise HTTPException(404, 'Assessment submission not found')
        data = _data(row)
        if (data.get('status'), action) not in {('SUBMITTED', 'APPROVED'), ('SUBMITTED', 'RETURNED'), ('APPROVED', 'RETURNED')}:
            raise HTTPException(409, 'Assessment review transition is not permitted')
        if action == 'APPROVED':
            register = _register(session, company_id, None, data['yearId'], data['termId'],
                                 data['classId'], data['subjectId'], data['structureId'])
            if register['structure']['id'] != data['structureId'] or any(not item['complete'] for item in register['students']):
                raise HTTPException(409, 'Assessment scores or structure changed after submission')
        now = m.now_iso()
        data['status'] = action
        data['reviewedByUserId'] = user.id if user else 'HQ_OWNER'
        data['reviewedAt'] = now
        data['reviewComment'] = str(payload.get('comment') or '').strip()[:1000]
        data['reviewHistory'] = [*data.get('reviewHistory', []),
                                 {'status': action, 'at': now, 'actorUserId': data['reviewedByUserId'],
                                  'comment': data['reviewComment']}]
        _save(session, company_id, SUBMISSIONS, row.record_key, data, row)
        session.commit()
        return {'record': m.school_record_payload(row)}


def _exam_scope(session, company_id, examination, user):
    m = _main()
    exam = _data(examination)
    year = session.scalar(select(m.AcademicYear).where(
        m.AcademicYear.company_id == company_id, m.AcademicYear.name == str(exam.get('academicYear') or '')))
    if year is None:
        raise HTTPException(409, 'Examination academic year does not match school setup')
    term = session.scalar(select(m.AcademicTerm).where(
        m.AcademicTerm.company_id == company_id, m.AcademicTerm.academic_year_id == year.id,
        m.AcademicTerm.name == str(exam.get('period') or '')))
    if term is None:
        raise HTTPException(409, 'Examination term does not match school setup')
    class_row = next((row for row in _records(session, company_id, 'classes')
                      if str(_data(row).get('name') or row.record_key).casefold() == str(exam.get('className') or '').casefold()), None)
    subject_row = next((row for row in _records(session, company_id, 'subjects')
                        if str(_data(row).get('name') or row.record_key).casefold() == str(exam.get('subject') or '').casefold()
                        or str(_data(row).get('code') or '').casefold() == str(exam.get('subject') or '').casefold()), None)
    if class_row is None or subject_row is None:
        raise HTTPException(409, 'Examination class or subject is not configured')
    _scope(session, company_id, year.id, term.id, class_row.id, subject_row.id, user)
    return year, term, class_row, subject_row


def exam_preview(session, company_id, examination, user=None):
    year, term, class_row, subject_row = _exam_scope(session, company_id, examination, user)
    register = _register(session, company_id, user, year.id, term.id, class_row.id, subject_row.id)
    approved = register['status'] == 'APPROVED'
    return {'structure': register['structure'], 'status': register['status'],
            'students': [{**item, 'weightedAssessment': item['weightedAssessment'] if approved else None,
                          'assessmentStatus': 'FINALIZED' if approved and item['complete'] else
                          'NOT_SUBMITTED' if register['status'] in {'DRAFT', 'RETURNED'} else 'ASSESSMENT_PENDING'}
                         for item in register['students']]}


@router.get('/exam-preview/{exam_id}')
def examination_assessment_preview(exam_id: str, request: Request) -> dict:
    company_id, user = _actor(request, 'examinations_view')
    m = _main()
    with Session(m.engine) as session:
        exam = session.get(m.SchoolRecord, exam_id)
        if not exam or exam.company_id != company_id or exam.resource != 'examinations' or not exam.active:
            raise HTTPException(404, 'Examination not found')
        return exam_preview(session, company_id, exam, user)


def calculate_final_submission(session, company_id: int, result: dict, examination, require_complete: bool) -> dict:
    """Derive CA and final grades from approved records; ignore client CA values."""
    m = _main()
    exam = _data(examination)
    if 'test' in str(exam.get('title') or exam.get('examType') or '').casefold():
        raise HTTPException(422, 'Class tests belong in Academic Reports')
    actor_id = str(result.get('createdByUserId') or '')
    actor = session.get(m.UserAccount, actor_id) if actor_id and actor_id != 'HQ_OWNER' else None
    preview = exam_preview(session, company_id, examination, actor)
    structure = preview['structure']
    policy = structure['data']
    by_number = {str(item['studentNumber']).casefold(): item for item in preview['students']}
    rows = result.get('results')
    if not isinstance(rows, list) or not rows or len(rows) > 5000:
        raise HTTPException(422, 'Add at least one student result')
    seen, normalized = set(), []
    grading_row = next(iter(_records(session, company_id, 'grading')), None)
    grading = _data(grading_row) if grading_row else {}
    for row in rows:
        if not isinstance(row, dict):
            raise HTTPException(422, 'Student result is invalid')
        number = str(row.get('studentNumber') or '').casefold()
        student = by_number.get(number)
        if student is None or number in seen:
            raise HTTPException(422, 'Student is not in this examination class or appears twice')
        seen.add(number)
        absent = bool(row.get('absent', False))
        exam_value = row.get('examScore')
        if exam_value is None or exam_value == '':
            exam_score = 0.0 if absent else None
        else:
            mark = decimal_mark(exam_value, 'Examination score')
            if mark < 0 or mark > Decimal(str(policy['examPercent'])):
                raise HTTPException(422, 'Examination score is outside the configured maximum')
            exam_score = rounded_mark(mark)
        ca = student['weightedAssessment']
        if require_complete and ca is None:
            raise HTTPException(422, 'Assessment Pending: approve the class assessment before final submission')
        if require_complete and exam_score is None:
            raise HTTPException(422, 'Enter each final examination score before submission')
        item = {'studentNumber': student['studentNumber'], 'studentName': student['studentName'],
                'studentId': student['id'], 'assessmentScore': ca,
                'assessmentStatus': student['assessmentStatus'], 'assessmentScoreRecordId': student['scoreRecordId'],
                'examScore': exam_score, 'absent': absent,
                'structureId': structure['id'], 'structureVersion': policy['version']}
        if ca is not None and exam_score is not None:
            item.update(m.apply_school_grade(session, company_id, {
                'score': rounded_mark(Decimal(str(ca)) + Decimal(str(exam_score)))}, grading=grading))
            if absent:
                item['remark'] = 'Absent from final examination'
                item['passed'] = False
        else:
            item.update({'score': None, 'grade': '', 'remark': '', 'passed': False})
        normalized.append(item)
    if require_complete and set(by_number) != seen:
        raise HTTPException(422, 'Add a final examination result for every student in the class')
    result.update({
        'assessmentMode': 'ACADEMIC_REPORTS_V1', 'scoreCalculation': 'APPROVED_CA_PLUS_EXAM_V1',
        'assessmentStructureId': structure['id'], 'assessmentStructureVersion': policy['version'],
        'assessmentSnapshot': {'activities': policy['activities'], 'caPercent': policy['caPercent'],
                               'examPercent': policy['examPercent'],
                               'totalRawMarks': policy.get('totalRawMarks', 100)},
        'gradeBoundariesSnapshot': grading.get('gradeBoundaries', []),
        'passMarkSnapshot': grading.get('passMark'), 'results': normalized,
    })
    return result
