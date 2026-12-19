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

describe('Terminal Reports navigation', () => {
  it('moves Terminal Reports to Academic Reports for an authorized headmaster', () => {
    const identity = staff('HEADMASTER', [...reportPermissions, 'school_assessment_setup', 'school_assessment_entry', 'school_assessment_review']);
    expect(academicReportTabs(identity).map(tab => tab.label)).toContain('Terminal Reports');
    expect(academicReportTabs(identity).map(tab => tab.label)).toContain('Assessment Setup');
  });
  it('removes Terminal Reports from the general Reports categories and selector', () => {
    const html = renderToStaticMarkup(createElement(SchoolReportsPage, {
      resources: ['students', 'attendance', 'examinations', 'exam-results', 'teachers'],
    }));
    expect(html).not.toContain('Terminal Reports');
    expect(html).toContain('Financial Reports');
    expect(html).toContain('Examination Results Reports');
  });
  it('keeps teachers limited to their class assessment tab', () => {
    const identity = staff('TEACHER', [...reportPermissions, 'school_assessment_entry', 'school_assessment_setup', 'school_assessment_review']);
    expect(academicReportTabs(identity)).toEqual([{ id: 'class', label: 'Class Assessment' }]);
    expect(hasSchoolPermission(identity, 'school_terminal_reports_access')).toBe(false);
  });
  it('preserves terminal-only authorized accounts without granting assessment access', () => {
    const identity = staff('SCHOOL_ADMINISTRATOR', reportPermissions);
    expect(hasSchoolPermission(identity, 'school_academic_reports_access')).toBe(true);
    expect(academicReportTabs(identity)).toEqual([{ id: 'terminal', label: 'Terminal Reports' }]);
    expect(hasSchoolPermission(identity, 'school_assessment_setup')).toBe(false);
  });
  it('requires the original report, examination and attendance permissions', () => {
    const identity = staff('SCHOOL_ADMINISTRATOR', ['school_reports_view', 'examinations_view']);
    expect(hasSchoolPermission(identity, 'school_terminal_reports_access')).toBe(false);
    expect(hasSchoolPermission(identity, 'school_academic_reports_access')).toBe(false);
    expect(academicReportTabs(identity)).toEqual([]);
  });
});
