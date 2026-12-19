import type { AssessmentContext, AssessmentStructure } from '../../renderer/api';

export type TeacherAssessmentChoice = {
  key: string;
  yearId: string;
  termId: string;
  classId: string;
  subjectId: string;
  structureId: string;
  label: string;
  current: boolean;
};

// Build choices from exact assigned pairs and applied structures. Never pair
// arbitrary classes and subjects or offer a register for an unapplied period.
export function teacherAssessmentChoices(context?: AssessmentContext): TeacherAssessmentChoice[] {
  if (!context) return [];
  const choices = new Map<string, TeacherAssessmentChoice>();
  const classes = new Map(context.classes.map(row => [row.id, row]));
  const subjects = new Map(context.subjects.map(row => [row.id, row]));
  for (const row of context.structures) {
    const structure = row.data as AssessmentStructure;
    if (!row.active || structure.status !== 'ACTIVE') continue;
    const year = context.years.find(item => item.id === structure.yearId);
    const term = year?.periods.find(item => item.id === structure.termId);
    const classRow = classes.get(structure.classId);
    if (!year || !term || !classRow) continue;
    for (const pair of context.assignedPairs) {
      if (pair.classId !== structure.classId) continue;
      const subject = subjects.get(pair.subjectId);
      if (!subject) continue;
      const key = JSON.stringify([year.id, term.id, pair.classId, pair.subjectId]);
      if (choices.has(key)) continue;
      choices.set(key, {
        key, yearId: year.id, termId: term.id, classId: pair.classId,
        subjectId: pair.subjectId, structureId: row.id,
        label: [classRow.data.name || classRow.recordKey, subject.data.name || subject.recordKey, year.name, term.name].join(' · '),
        current: Boolean(year.isActive && term.isCurrent),
      });
    }
  }
  return [...choices.values()].sort((a, b) =>
    Number(b.current) - Number(a.current) || a.label.localeCompare(b.label));
}
