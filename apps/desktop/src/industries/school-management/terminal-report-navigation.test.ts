import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SchoolIdentity } from './school-auth';

let academicReportTabs: typeof import('./SchoolAcademicReports').academicReportTabs;
let hasSchoolPermission: typeof import('./school-auth').hasSchoolPermission;
let SchoolReportsPage: typeof import('./SchoolReportsPage').SchoolReportsPage;

const reportPermissions = ['school_reports_view', 'examinations_view', 'attendance_view'];
const staff = (role: string, permissions: string[]): SchoolIdentity => ({
  kind: 'staff',
  session: { token: 'session', userId: 'user', companyId: 1, branchId: '', username: 'staff',
    fullName: 'Test Staff', role, permissions, installationId: 'device', deviceActivationRequired: false },
});

beforeAll(async () => {
  vi.stubGlobal('window', { desktopBridge: { apiBaseUrl: 'http://127.0.0.1:8765' } });
  ({ academicReportTabs } = await import('./SchoolAcademicReports'));
  ({ hasSchoolPermission } = await import('./school-auth'));
  ({ SchoolReportsPage } = await import('./SchoolReportsPage'));
});
afterAll(() => vi.unstubAllGlobals());

describe('Academic result report navigation', () => {
  it('moves examination and terminal reports to Academic Reports for an authorized headmaster', () => {
    const identity = staff('HEADMASTER', [...reportPermissions, 'school_assessment_setup', 'school_assessment_entry', 'school_assessment_review']);
    expect(academicReportTabs(identity).map(tab => tab.label)).toContain('Terminal Reports');
    expect(academicReportTabs(identity).map(tab => tab.label)).toContain('Examination Results Reports');
    expect(academicReportTabs(identity).map(tab => tab.label)).toContain('Assessment Setup');
  });
  it('removes both academic reports from the general Reports categories and selector', () => {
    const html = renderToStaticMarkup(createElement(SchoolReportsPage, {
      resources: ['students', 'attendance', 'examinations', 'exam-results', 'teachers'],
    }));
    expect(html).not.toContain('Terminal Reports');
    expect(html).toContain('Financial Reports');
    expect(html).not.toContain('Examination Results Reports');
  });
  it('keeps teachers limited to their class assessment tab', () => {
    const identity = staff('TEACHER', [...reportPermissions, 'school_assessment_entry', 'school_assessment_setup', 'school_assessment_review']);
    expect(academicReportTabs(identity)).toEqual([{ id: 'class', label: 'Class Assessment' }]);
    expect(hasSchoolPermission(identity, 'school_terminal_reports_access')).toBe(false);
    expect(hasSchoolPermission(identity, 'school_exam_reports_access')).toBe(false);
  });
  it('preserves report-only administrator accounts without granting assessment access', () => {
    const identity = staff('SCHOOL_ADMINISTRATOR', reportPermissions);
    expect(hasSchoolPermission(identity, 'school_academic_reports_access')).toBe(true);
    expect(academicReportTabs(identity)).toEqual([{ id: 'exams', label: 'Examination Results Reports' }, { id: 'terminal', label: 'Terminal Reports' }]);
    expect(hasSchoolPermission(identity, 'school_assessment_setup')).toBe(false);
  });
  it('requires the original report, examination and attendance permissions', () => {
    const identity = staff('SCHOOL_ADMINISTRATOR', ['school_reports_view', 'examinations_view']);
    expect(hasSchoolPermission(identity, 'school_terminal_reports_access')).toBe(false);
    expect(hasSchoolPermission(identity, 'school_academic_reports_access')).toBe(true);
    expect(academicReportTabs(identity)).toEqual([{ id: 'exams', label: 'Examination Results Reports' }]);
  });
  it.each(['CASHIER', 'ACCOUNTANT', 'ADMISSIONS_OFFICER', 'EXAMINATION_OFFICER', 'SCHOOL_OWNER'])('does not grant %s staff access even if report permissions are assigned', (role) => {
    const identity = staff(role, reportPermissions);
    expect(hasSchoolPermission(identity, 'school_exam_reports_access')).toBe(false);
    expect(hasSchoolPermission(identity, 'school_terminal_reports_access')).toBe(false);
    expect(academicReportTabs(identity)).toEqual([]);
  });
  it('keeps examination review and publication reserved to the headmaster', () => {
    const identity = staff('SCHOOL_ADMINISTRATOR', [...reportPermissions, 'examinations_review', 'examinations_approve', 'examinations_publish']);
    expect(hasSchoolPermission(identity, 'school_exam_reports_access')).toBe(true);
    expect(hasSchoolPermission(identity, 'examinations_review')).toBe(false);
    expect(hasSchoolPermission(identity, 'examinations_approve')).toBe(false);
    expect(hasSchoolPermission(identity, 'examinations_publish')).toBe(false);
  });
});
