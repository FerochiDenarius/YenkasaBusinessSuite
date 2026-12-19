import { describe, expect, it } from 'vitest';
import type { AssessmentContext, SchoolRecord } from '../../renderer/api';
import { teacherAssessmentChoices, assignmentPairsForSave } from './teacher-assessment-choices';

const record = (id: string, data: Record<string, unknown>): SchoolRecord =>
  ({ id, resource: '', recordKey: id, data, active: true, createdAt: '', updatedAt: '' });

const context: AssessmentContext = {
  years: [{
    id: 'year', name: '2026', isActive: true,
    periods: [
      { id: 'term1', name: 'Term 1', isCurrent: true },
      { id: 'term2', name: 'Term 2', isCurrent: false },
    ],
  }] as AssessmentContext['years'],
  classes: [record('j1', { name: 'J1' }), record('j2', { name: 'J2' })],
  subjects: [record('maths', { name: 'Mathematics' }), record('science', { name: 'Science' })],
  assignedPairs: [{ classId: 'j1', subjectId: 'maths' }, { classId: 'j2', subjectId: 'science' }],
  structures: [record('j1-t2', { classId: 'j1', yearId: 'year', termId: 'term2', status: 'ACTIVE' })],
  submissions: [],
};

describe('teacher assessment registers', () => {
  it('finds J1 Mathematics even when the current term has no applied structure', () => {
    expect(teacherAssessmentChoices(context)).toEqual([expect.objectContaining({
      classId: 'j1', subjectId: 'maths', termId: 'term2', structureId: 'j1-t2',
      label: 'J1 · Mathematics · 2026 · Term 2',
    })]);
  });
  it('prefers current configured assessments without losing other configured periods', () => {
    const choices = teacherAssessmentChoices({
      ...context, structures: [...context.structures,
        record('j1-t1', { classId: 'j1', yearId: 'year', termId: 'term1', status: 'ACTIVE' })],
    });
    expect(choices.map(choice => choice.termId)).toEqual(['term1', 'term2']);
  });
  it('never offers a register for an unassigned subject, unapplied or superseded structure', () => {
    expect(teacherAssessmentChoices({ ...context, assignedPairs: [] })).toEqual([]);
    expect(teacherAssessmentChoices({ ...context, structures: [] })).toEqual([]);
    expect(teacherAssessmentChoices({ ...context, structures: [
      record('old', { classId: 'j1', yearId: 'year', termId: 'term1', status: 'SUPERSEDED' }),
    ] })).toEqual([]);
    expect(teacherAssessmentChoices(context).some(choice => choice.subjectId === 'science')).toBe(false);
  });
});

describe('saving teacher assignments', () => {
  it('saves the selected J1 Mathematics pair without needing a separate Add click', () => {
    const pair = { classId: 'j1', subjectId: 'maths' };
    expect(assignmentPairsForSave([], 'j1', 'maths')).toEqual([pair]);
    expect(assignmentPairsForSave([pair], 'j1', 'maths')).toEqual([pair]);
  });
  it('rejects partial selection and allows explicit revocation with an empty form', () => {
    expect(() => assignmentPairsForSave([], 'j1', '')).toThrow('Choose both');
    expect(assignmentPairsForSave([], '', '')).toEqual([]);
  });
});
