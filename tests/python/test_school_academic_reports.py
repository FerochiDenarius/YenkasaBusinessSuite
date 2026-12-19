import json
import os
import sys
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

os.environ['LOCAL_DATABASE_URL'] = 'sqlite://'
os.environ['APP_ENV'] = 'testing'
os.environ['DEVICE_ACTIVATION_REQUIRED'] = 'false'
sys.path.insert(0, str(Path(__file__).parents[2] / 'services' / 'local-api'))

from app.main import (AcademicTerm, AcademicYear, Base, Company, Owner, SchoolProfile,
                      SchoolRecord, SyncOutboxModel, UserAccount, app,
                      owner_sessions, school_user_sessions)


@pytest.fixture()
def school(monkeypatch):
    database = create_engine('sqlite://', connect_args={'check_same_thread': False}, poolclass=StaticPool)
    Base.metadata.create_all(database)
    monkeypatch.setattr('app.main.engine', database)
    ids = {key: str(uuid4()) for key in ('year', 'term', 'class', 'subject', 'student', 'teacher', 'exam', 'user')}
    def record(resource, key, data, row_id=None):
        return SchoolRecord(id=row_id or str(uuid4()), company_id=1, resource=resource,
                            record_key=key, data_json=json.dumps(data), active=True,
                            created_at='2026-12-18T00:00:00+00:00', updated_at='2026-12-18T00:00:00+00:00')
    with Session(database) as session:
        session.add(Company(id=1, workspace_id=str(uuid4()), registered_name='Test School',
                            trading_name='Test School', category='Education', email='test@example.invalid',
                            phone='', country='Ghana', address='', currency='GHS', timezone='Africa/Accra',
                            brand_color='#123B70', industry_profile='SCHOOL_MANAGEMENT'))
        session.add(SchoolProfile(id=str(uuid4()), company_id=1, school_name='Test School',
                                  school_type='BASIC_SCHOOL', school_levels_json='["PRIMARY"]',
                                  country='Ghana', region='Accra', address='Accra', setup_status='COMPLETED'))
        session.add(AcademicYear(id=ids['year'], company_id=1, name='2026', start_date='2026-01-01',
                                 end_date='2026-12-31', period_type='TERMS', active=True))
        session.add(AcademicTerm(id=ids['term'], company_id=1, academic_year_id=ids['year'],
                                 name='Term 1', start_date='2026-01-01', end_date='2026-04-01',
                                 sort_order=1, active=True, is_current=True))
        session.add_all([
            record('classes', 'Primary 1', {'name': 'Primary 1', 'educationalLevel': 'PRIMARY'}, ids['class']),
            record('subjects', 'MATH', {'name': 'Mathematics', 'code': 'MATH'}, ids['subject']),
            record('students', 'STU-1', {'studentNumber': 'STU-1', 'firstName': 'Ada', 'lastName': 'Test', 'className': 'Primary 1'}, ids['student']),
            record('teachers', 'STAFF-1', {'staffNumber': 'STAFF-1', 'fullName': 'Test Teacher', 'subject': 'Mathematics'}, ids['teacher']),
            record('timetable', 'timetable-1', {'teacher': 'Test Teacher', 'className': 'Primary 1', 'subject': 'Mathematics'}),
            record('grading', 'default', {'assessments': [{'name': 'Legacy', 'weight': 100}],
                'gradeBoundaries': [{'minimum': 0, 'maximum': 49.99, 'grade': 'F'},
                                    {'minimum': 50, 'maximum': 100, 'grade': 'A'}], 'passMark': 50}),
            record('examinations', 'Final Examination', {'title': 'Final Examination', 'className': 'Primary 1',
                'subject': 'Mathematics', 'academicYear': '2026', 'period': 'Term 1', 'date': '2026-03-01'}, ids['exam']),
        ])
        owner = Owner(company_id=1, full_name='Owner', role='School Owner', phone='',
                      email='owner@example.invalid', password_hash='test-hash')
        session.add(owner)
        session.add(UserAccount(id=ids['user'], company_id=1, branch_id='', username='teacher',
            email='teacher@example.invalid', full_name='Test Teacher', role='TEACHER',
            password_hash='test-hash', staff_record_id=ids['teacher'], staff_id='STAFF-1',
            permissions_json=json.dumps(['examinations_view','examinations_create','examinations_edit','school_assessment_entry']),
            active=True, created_at='2026-12-18T00:00:00+00:00'))
        session.commit()
        owner_id = owner.id
    owner_token, teacher_token = str(uuid4()), str(uuid4())
    owner_sessions[owner_token] = owner_id
    school_user_sessions[teacher_token] = ids['user']
    yield TestClient(app), database, ids, {'X-Owner-Session': owner_token}, {'X-School-User-Session': teacher_token}
    owner_sessions.pop(owner_token, None)
    school_user_sessions.pop(teacher_token, None)
    database.dispose()


@pytest.mark.parametrize('ca,exam,weighted', [(30,70,25.2),(40,60,33.6),(50,50,42)])
def test_academic_structure_scores_and_final_exam(school, ca, exam, weighted):
    client, database, ids, owner, teacher = school
    activities = [{'id': 'cw', 'name': 'Classwork', 'maxMarks': 40},
                  {'id': 'project', 'name': 'Project', 'maxMarks': 60}]
    base = {'name': 'Term Assessment', 'yearId': ids['year'], 'termId': ids['term'],
            'classIds': [ids['class']], 'caPercent': ca, 'examPercent': exam,
            'activities': activities}
    assert client.post('/api/school/assessments/structures', headers=teacher, json=base).status_code == 403
    assert client.post('/api/school/assessments/structures', headers=owner,
                       json={**base, 'examPercent': exam-1}).status_code == 422
    assert client.post('/api/school/assessments/structures', headers=owner,
                       json={**base, 'activities': activities[:1]}).status_code == 422
    applied = client.post('/api/school/assessments/structures', headers=owner, json=base)
    assert applied.status_code == 200, applied.text
    assert client.post('/api/school/assessments/structures', headers=owner, json=base).status_code == 409
    structure_id = applied.json()['structures'][0]['id']
    context = client.get('/api/school/assessments/context', headers=teacher)
    assert context.status_code == 200, context.text
    assert context.json()['assignedPairs'] == [{'classId': ids['class'], 'subjectId': ids['subject']}]
    query = {'year_id': ids['year'], 'term_id': ids['term'], 'class_id': ids['class'], 'subject_id': ids['subject']}
    register = client.get('/api/school/assessments/register', headers=teacher, params=query)
    assert register.status_code == 200 and register.json()['students'][0]['weightedAssessment'] is None
    score_base = {'yearId': ids['year'], 'termId': ids['term'], 'classId': ids['class'],
                  'subjectId': ids['subject'], 'structureId': structure_id}
    endpoint = f"/api/school/assessments/scores/{ids['student']}"
    assert client.put(endpoint, headers=teacher,
                      json={**score_base, 'activityId': 'cw', 'score': -1}).status_code == 422
    assert client.put(endpoint, headers=teacher,
                      json={**score_base, 'activityId': 'cw', 'score': 41}).status_code == 422
    assert client.put(endpoint, headers=teacher,
                      json={**score_base, 'activityId': 'cw', 'score': 34}).status_code == 200
    assert client.post('/api/school/assessments/submission', headers=teacher,
                       json={**score_base, 'action': 'SUBMITTED'}).status_code == 422
    assert client.put(endpoint, headers=teacher,
                      json={**score_base, 'activityId': 'project', 'score': 50}).status_code == 200
    register = client.get('/api/school/assessments/register', headers=teacher, params=query).json()
    assert register['students'][0]['rawTotal'] == 84
    assert register['students'][0]['weightedAssessment'] == weighted
    preview = client.get(f"/api/school/assessments/exam-preview/{ids['exam']}", headers=teacher).json()
    assert preview['students'][0]['weightedAssessment'] is None
    draft = client.post('/api/school/records/exam-results', headers=teacher, json={'recordKey': 'final-1', 'data': {
        'submissionType': 'EXAM_RESULTS_SUBMISSION', 'assessmentMode': 'ACADEMIC_REPORTS_V1',
        'examinationId': ids['exam'], 'status': 'DRAFT',
        'results': [{'studentNumber': 'STU-1', 'examScore': exam-8, 'assessmentScore': 99}]}})
    assert draft.status_code == 200, draft.text
    result = draft.json()['record']
    assert result['data']['results'][0]['assessmentScore'] is None
    assert client.put(f"/api/school/records/exam-results/{result['id']}", headers=teacher,
        json={'recordKey': result['recordKey'], 'data': {**result['data'], 'status': 'SUBMITTED'}}).status_code == 422
    submitted = client.post('/api/school/assessments/submission', headers=teacher,
                            json={**score_base, 'action': 'SUBMITTED'})
    assert submitted.status_code == 200, submitted.text
    submission_id = submitted.json()['record']['id']
    assert client.put(endpoint, headers=teacher,
                      json={**score_base, 'activityId': 'cw', 'score': 20}).status_code == 409
    approved = client.post(f'/api/school/assessments/submissions/{submission_id}/review',
                           headers=owner, json={'action': 'APPROVED'})
    assert approved.status_code == 200, approved.text
    preview = client.get(f"/api/school/assessments/exam-preview/{ids['exam']}", headers=teacher).json()
    assert preview['students'][0]['weightedAssessment'] == weighted
    final = client.put(f"/api/school/records/exam-results/{result['id']}", headers=teacher,
        json={'recordKey': result['recordKey'], 'data': {**result['data'], 'status': 'SUBMITTED',
            'results': [{'studentNumber': 'STU-1', 'examScore': exam-8, 'assessmentScore': 99}]}})
    assert final.status_code == 200, final.text
    row = final.json()['record']['data']['results'][0]
    assert row['assessmentScore'] == weighted
    assert row['examScore'] == exam-8
    assert row['score'] == weighted + exam-8
    assert row['grade'] == 'A'
    assert final.json()['record']['data']['assessmentStructureId'] == structure_id
    revised = client.post('/api/school/assessments/structures', headers=owner,
        json={**base, 'replaceGroupId': applied.json()['groupId'],
              'activities': [{'id': 'assignment', 'name': 'Assignment', 'maxMarks': 100}]})
    assert revised.status_code == 200 and revised.json()['version'] == 2
    with Session(database) as session:
        historical = session.get(SchoolRecord, result['id'])
        assert json.loads(historical.data_json)['assessmentStructureId'] == structure_id
        original = session.get(SchoolRecord, structure_id)
        assert json.loads(original.data_json)['status'] == 'SUPERSEDED'
        assert session.scalar(select(SyncOutboxModel).where(
            SyncOutboxModel.entity_type == 'school_assessment_scores')) is not None
        assert session.scalar(select(SyncOutboxModel).where(
            SyncOutboxModel.entity_type == 'school_assessment_submissions')) is not None


def test_headmaster_configures_teacher_register_and_controls_access(school, monkeypatch):
    client, database, ids, _owner, teacher = school
    headmaster_id = str(uuid4())
    headmaster_token = str(uuid4())
    headmaster = {'X-School-User-Session': headmaster_token}
    monkeypatch.setitem(school_user_sessions, headmaster_token, headmaster_id)
    with Session(database) as session:
        session.add(UserAccount(id=headmaster_id, company_id=1, branch_id='', username='headmaster',
            email='headmaster@example.invalid', full_name='Test Headmaster', role='HEADMASTER',
            password_hash='test-hash', permissions_json=json.dumps([
                'school_assessment_setup', 'school_assessment_review', 'school_assessment_entry']),
            active=True, created_at='2026-12-18T00:00:00+00:00'))
        account = session.get(UserAccount, ids['user'])
        account.staff_record_id = ''
        account.staff_id = ''  # No linked ID or legacy staff number in this explicit-assignment test.
        other_subject = str(uuid4())
        session.add(SchoolRecord(id=other_subject, company_id=1, resource='subjects',
                                 record_key='SCI', data_json=json.dumps({'name': 'Science'}), active=True))
        session.commit()
    base = '/api/school/assessments'
    assert client.get(base + '/context', headers=teacher).json()['assignedPairs'] == []
    assert client.get(base + '/teacher-assignments', headers=teacher).status_code == 403
    assert client.get(base + '/teacher-assignments', headers=headmaster).status_code == 200
    url = base + '/teacher-assignments/' + ids['user']
    pair = {'classId': ids['class'], 'subjectId': ids['subject']}
    assert client.put(url, headers=teacher, json={'pairs': [pair]}).status_code == 403
    assert client.put(url, headers=headmaster, json={'pairs': [{'classId': 'missing', 'subjectId': ids['subject']}]}).status_code == 422
    assert client.put(url, headers=headmaster, json={'pairs': [pair]}).status_code == 200
    context = client.get(base + '/context', headers=teacher).json()
    assert context['assignedPairs'] == [pair] and not context['structures']
    query = {'year_id': ids['year'], 'term_id': ids['term'], 'class_id': ids['class'], 'subject_id': ids['subject']}
    assert client.get(base + '/register', headers=teacher, params=query).status_code == 409
    structure_payload = {
        'name': 'Term assessment', 'yearId': ids['year'], 'termId': ids['term'],
        'classIds': [ids['class']], 'caPercent': 40, 'examPercent': 60,
        'activities': [{'id': 'cw', 'name': 'Classwork', 'maxMarks': 50},
                       {'id': 'test', 'name': 'Class test', 'maxMarks': 50}],
    }
    assert client.post(base + '/structures', headers=teacher, json=structure_payload).status_code == 403
    structure = client.post(base + '/structures', headers=headmaster, json=structure_payload)
    assert structure.status_code == 200, structure.text
    register = client.get(base + '/register', headers=teacher, params=query)
    assert register.status_code == 200, register.text
    assert register.json()['students'][0]['id'] == ids['student']
    assert client.get(base + '/register', headers=teacher, params={**query, 'subject_id': other_subject}).status_code == 403
    score = {'yearId': ids['year'], 'termId': ids['term'], **pair,
             'structureId': structure.json()['structures'][0]['id']}
    score_url = base + '/scores/' + ids['student']
    assert client.put(score_url, headers=teacher, json={**score, 'activityId': 'cw', 'score': 35}).status_code == 200
    assert client.post(base + '/submission', headers=teacher, json={**score, 'action': 'DRAFT'}).status_code == 200
    assert client.get(base + '/register', headers=teacher, params=query).json()['students'][0]['scores']['cw'] == 35
    assert client.post(base + '/submission', headers=teacher, json={**score, 'action': 'SUBMITTED'}).status_code == 422
    assert client.put(score_url, headers=teacher, json={**score, 'activityId': 'test', 'score': 45}).status_code == 200
    submitted = client.post(base + '/submission', headers=teacher, json={**score, 'action': 'SUBMITTED'})
    assert submitted.status_code == 200, submitted.text
    review_url = base + '/submissions/' + submitted.json()['record']['id'] + '/review'
    assert client.post(review_url, headers=teacher, json={'action': 'APPROVED'}).status_code == 403
    assert client.post(review_url, headers=headmaster, json={'action': 'APPROVED'}).status_code == 200
    # Revocation remains authoritative even after the account is linked to
    # its original teacher record and timetable entry.
    with Session(database) as session:
        account = session.get(UserAccount, ids['user'])
        timetable = session.scalar(select(SchoolRecord).where(SchoolRecord.resource == 'timetable'))
        staff = session.scalar(select(SchoolRecord).where(SchoolRecord.resource == 'teachers'))
        assert timetable is not None and staff is not None
        account.staff_record_id = staff.id
        session.commit()
    assert client.put(url, headers=headmaster, json={'pairs': []}).status_code == 200
    assert client.get(base + '/context', headers=teacher).json()['assignedPairs'] == []
    assert client.get(base + '/register', headers=teacher, params=query).status_code == 403
    with Session(database) as session:
        assert session.scalar(select(SyncOutboxModel).where(
            SyncOutboxModel.entity_type == 'school_assessment_assignments')) is not None


def test_addo2026_j1_math_legacy_class_key_and_staff_number(school):
    client, database, ids, owner, teacher = school
    with Session(database) as session:
        account = session.get(UserAccount, ids['user'])
        account.username = 'addo2026'
        account.staff_record_id = ''
        class_row = session.get(SchoolRecord, ids['class'])
        class_row.record_key = 'J1'
        class_row.data_json = json.dumps({'name': 'Junior High 1'})
        subject = session.get(SchoolRecord, ids['subject'])
        subject.record_key = 'MATHS'
        subject.data_json = json.dumps({'name': 'Mathematics', 'code': 'MATH'})
        timetable = session.scalar(select(SchoolRecord).where(SchoolRecord.resource == 'timetable'))
        timetable.data_json = json.dumps({'teacher': 'STAFF-1', 'className': ' J1 ', 'subject': 'Maths'})
        student = session.get(SchoolRecord, ids['student'])
        student.data_json = json.dumps({'firstName': 'Ada', 'lastName': 'Test', 'className': 'J1'})
        session.commit()

    base = '/api/school/assessments'
    pair = {'classId': ids['class'], 'subjectId': ids['subject']}
    assignments = client.get(base + '/teacher-assignments', headers=owner).json()['teachers']
    assert assignments[0]['username'] == 'addo2026'
    assert assignments[0]['pairs'] == [pair]
    assert client.get(base + '/context', headers=teacher).json()['assignedPairs'] == [pair]
    query = {'year_id': ids['year'], 'term_id': ids['term'], 'class_id': ids['class'],
             'subject_id': ids['subject']}
    assert client.get(base + '/register', headers=teacher, params=query).status_code == 409
    applied = client.post(base + '/structures', headers=owner, json={
        'name': 'J1 Term assessment', 'yearId': ids['year'], 'termId': ids['term'],
        'classIds': [ids['class']], 'caPercent': 40, 'examPercent': 60,
        'activities': [{'id': 'test', 'name': 'Class test', 'maxMarks': 100}],
    })
    assert applied.status_code == 200, applied.text
    register = client.get(base + '/register', headers=teacher, params=query)
    assert register.status_code == 200, register.text
    assert [row['id'] for row in register.json()['students']] == [ids['student']]
    # A class assignment is not a substitute for the explicit RBAC permission.
    with Session(database) as session:
        account = session.get(UserAccount, ids['user'])
        account.permissions_json = json.dumps(['examinations_view'])
        session.commit()
    assert client.get(base + '/register', headers=teacher, params=query).status_code == 403
    assert client.get(base + '/context', headers=teacher).status_code == 403


def test_academic_result_reports_are_limited_to_administrators(school):
    client, database, ids, owner, teacher = school
    tokens = {}
    own_id, other_id = str(uuid4()), str(uuid4())
    report_permissions = ['school_reports_view', 'examinations_view', 'attendance_view']
    with Session(database) as session:
        existing_teacher = session.get(UserAccount, ids['user'])
        existing_teacher.permissions_json = json.dumps(report_permissions + ['school_assessment_entry'])
        for role in ('HEADMASTER', 'SCHOOL_ADMINISTRATOR', 'ACCOUNTANT', 'CASHIER'):
            uid, token = str(uuid4()), str(uuid4())
            session.add(UserAccount(id=uid, company_id=1, branch_id='', username=role.lower(),
                email=f'{role.lower()}@example.invalid', full_name=role, role=role,
                password_hash='test-hash', active=True,
                permissions_json=json.dumps(report_permissions + ['examinations_review']),
                created_at='2026-12-18T00:00:00+00:00'))
            school_user_sessions[token] = uid
            tokens[role] = token
        for record_id, creator in ((own_id, ids['user']), (other_id, 'another-teacher')):
            session.add(SchoolRecord(id=record_id, company_id=1, resource='exam-results',
                record_key=record_id, data_json=json.dumps({'submissionType': 'EXAM_RESULTS_SUBMISSION',
                    'examinationId': ids['exam'], 'createdByUserId': creator, 'status': 'PUBLISHED'}),
                active=True, created_at='2026-12-18T00:00:00+00:00', updated_at='2026-12-18T00:00:00+00:00'))
        session.commit()
    try:
        for kind in ('exams', 'terminal'):
            report_context = f'/api/school/report-context?academic_report={kind}'
            report_results = f'/api/school/records/exam-results?academic_report={kind}'
            assert client.get(report_context).status_code == 401
            assert client.get(report_context, headers=teacher).status_code == 403
            assert client.get(report_results, headers=teacher).status_code == 403
            assert client.get(report_context, headers=owner).status_code == 200
            for role, token in tokens.items():
                headers = {'X-School-User-Session': token}
                expected = 200 if role in {'HEADMASTER', 'SCHOOL_ADMINISTRATOR'} else 403
                assert client.get(report_context, headers=headers).status_code == expected
                response = client.get(report_results, headers=headers)
                assert response.status_code == expected, response.text
                if expected == 200:
                    assert {record['id'] for record in response.json()['records']} == {own_id, other_id}
        # A teacher's score-entry workflow still returns the teacher's own
        # published submission, never another teacher's published submission.
        response = client.get('/api/school/records/exam-results', headers=teacher)
        assert response.status_code == 200, response.text
        assert {record['id'] for record in response.json()['records']} == {own_id}
    finally:
        for token in tokens.values():
            school_user_sessions.pop(token, None)
