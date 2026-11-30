from pathlib import Path
import os
import subprocess

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    Image, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle,
)


ROOT = Path(__file__).resolve().parents[3]
OUT_DIR = ROOT / 'Validation Reports' / 'School Management' / 'Phase 1'
EVIDENCE = OUT_DIR / 'real-electron-evidence'
OUTPUT = OUT_DIR / 'School_Setup_UI_Cloud_Sync_Validation.pdf'
COMMIT = os.environ.get(
    'YENKASA_VALIDATION_COMMIT',
    subprocess.check_output(['git', 'rev-parse', '--short', 'HEAD'], cwd=ROOT, text=True).strip(),
)
PAGE = landscape(A4)

styles = getSampleStyleSheet()
styles.add(ParagraphStyle(
    name='CoverTitle', parent=styles['Title'], fontName='Helvetica-Bold',
    fontSize=24, leading=29, textColor=colors.HexColor('#0b2550'), alignment=TA_CENTER,
))
styles.add(ParagraphStyle(
    name='Section', parent=styles['Heading2'], fontSize=15, leading=19,
    textColor=colors.HexColor('#155ac7'), spaceBefore=6, spaceAfter=8,
))
styles.add(ParagraphStyle(
    name='BodySmall', parent=styles['BodyText'], fontSize=8.5, leading=12,
))
styles.add(ParagraphStyle(
    name='TableSmall', parent=styles['BodyText'], fontSize=7.5, leading=10,
))


def para(value, style='BodySmall'):
    return Paragraph(value, styles[style])


def screenshot(name, caption):
    path = EVIDENCE / name
    if not path.exists():
        return [para(f'<b>Evidence image missing:</b> {name}'), Spacer(1, 4)]
    image = Image(str(path))
    image._restrictSize(PAGE[0] - 42 * mm, PAGE[1] - 78 * mm)
    return [image, Spacer(1, 4), para(caption, 'TableSmall')]


doc = SimpleDocTemplate(
    str(OUTPUT), pagesize=PAGE, rightMargin=18 * mm, leftMargin=18 * mm,
    topMargin=14 * mm, bottomMargin=14 * mm, title='School Setup UI and Cloud Sync Validation',
    author='YenkasaBusinessSuite validation',
)
story = [
    Spacer(1, 15 * mm),
    para('School Management Setup and Cloud Sync', 'CoverTitle'),
    para('Actual Electron Validation · Interim Report', 'Heading2'),
    Spacer(1, 7 * mm),
    para('<b>Run date:</b> 30 November 2026<br/><b>Source commit:</b> 6563850<br/>'
         '<b>Application:</b> YenkasaBusinessSuite Electron development build, macOS<br/>'
         '<b>Window:</b> 1230 × 747 CSS pixels (Retina capture at 2×)<br/>'
         '<b>Local data:</b> Isolated temporary SQLite database; validation-only records', 'BodyText'),
    Spacer(1, 8 * mm),
    para('<b>Readiness:</b> Local School Management setup and the recorded local workflows were '
         'validated through the actual Electron renderer. Cloud integration is not yet validated '
         'against the dedicated <i>yk_school_management</i> project because its connection has not '
         'been configured. No validation-only records were sent to any cloud database.', 'BodyText'),
    PageBreak(),
    para('Validation summary', 'Section'),
]

rows = [
    ['Page / workflow', 'Status', 'Observed result / evidence'],
    ['Welcome and industry choice', 'PASS · local dev', 'Real Electron welcome showed both installed source packages as local; the dev path continues without downloading. Production release download is BLOCKED by unpublished signed package assets/manifest.'],
    ['Database configuration', 'PASS · local SQLite', 'Local database initialization and transition to the school shell observed. Cloud test is NOT TESTED against yk_school_management.'],
    ['School Profile', 'PASS · local', 'Required-field validation, profile save/update and saved values after restart. Logo picker/replacement persistence was NOT TESTED in this run.'],
    ['Academic Year & Terms', 'PASS · local', 'Required-field validation, year/period create and update, active period and Next navigation. Horizontal range slider moved the period row; no document-level horizontal overflow at tested size.'],
    ['Classes & Streams', 'PASS · local', 'Create and list with selected level, capacity and streams; record saved in SQLite.'],
    ['Subjects', 'PASS · local', 'Create/update and list with code, levels and class assignments.'],
    ['Grading & Assessments', 'PASS · local', 'Invalid 90% total rejected; valid 100% configuration saved and setup advanced.'],
    ['Finish', 'PASS · local', 'Review/Edit navigation and setup completion; completed setup redirected to School Dashboard.'],
    ['Dashboard, Students, Admissions, Fees, Attendance', 'PASS · local', 'Actual Electron forms submitted; API returned success and records appeared in the local UI/database.'],
    ['Examinations and Results', 'PASS · local', 'Exam saved; score above 100 rejected; valid score saved with calculated grade and remark.'],
    ['Teachers, Timetable, Reports', 'PASS · local', 'Validation-only teacher and timetable records saved; dashboard metrics and report row reflected local records.'],
    ['User Management', 'FAIL · incomplete', 'School-specific User Management remains unimplemented; not represented as passed.'],
    ['Cloud sync / RLS / offline reconnection', 'BLOCKED · not run', 'No verified connection to yk_school_management. The 39 local validation outbox rows remain pending and were deliberately not synchronized.'],
    ['Windows installer', 'NOT TESTED', 'No Windows host available in this run.'],
    ['macOS DMG installation', 'NOT TESTED', 'The actual development Electron app was tested; a production DMG clean-install flow was not tested.'],
]
table = Table([[para(str(cell), 'TableSmall') for cell in row] for row in rows],
              colWidths=[46 * mm, 34 * mm, 178 * mm], repeatRows=1)
table.setStyle(TableStyle([
    ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#eaf1fb')),
    ('TEXTCOLOR', (0, 0), (-1, 0), colors.HexColor('#112a55')),
    ('GRID', (0, 0), (-1, -1), 0.35, colors.HexColor('#d6e0ee')),
    ('VALIGN', (0, 0), (-1, -1), 'TOP'),
    ('LEFTPADDING', (0, 0), (-1, -1), 5), ('RIGHTPADDING', (0, 0), (-1, -1), 5),
    ('TOPPADDING', (0, 0), (-1, -1), 5), ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
]))
story += [table, PageBreak(), para('UI refinement and actual screen evidence', 'Section')]
story += screenshot('02-academic-year-screen.png',
                    'Actual Electron screenshot after refinement. Academic year and periods remain in two panels at the tested 1230 × 747 CSS-pixel window. Both dense rows expose horizontal range controls; document width remains within the viewport.')
story += [PageBreak(), para('School Profile and setup progress', 'Section')]
story += screenshot('01-school-profile-after-refinement.png',
                    'Actual Electron School Profile page. The displayed school and records are synthetic validation data. Vertical scrolling is available for the full form and bottom actions.')
story += [PageBreak(), para('Classes, subjects and grading screens', 'Section')]
for file, caption in [
    ('03-classes-streams-screen.png', 'Classes & Streams screen in the actual Electron shell.'),
    ('04-subjects-screen.png', 'Subjects screen in the actual Electron shell.'),
    ('05-grading-assessments-before.png', 'Grading & Assessments screen in the actual Electron shell.'),
]:
    story += screenshot(file, caption)
    story.append(Spacer(1, 4))
story += [PageBreak(), para('Completion, dashboard and results', 'Section')]
for file, caption in [
    ('06-finish-review-before.png', 'Finish review with Edit navigation and completion action.'),
    ('07-school-dashboard-after-setup.png', 'School Dashboard after setup completion.'),
    ('10-examination-result-generated.png', 'Examination result saved in the local application; the synthetic score was graded by the backend.'),
]:
    story += screenshot(file, caption)
    story.append(Spacer(1, 4))
story += [PageBreak(), para('Database, synchronization and security evidence', 'Section')]
story += [
    para('<b>SQLite evidence:</b> Direct inspection of the isolated local SQLite file found 1 school profile, '
         '1 academic year, 1 academic period, 6 setup-progress rows and 1 row each for classes, subjects, '
         'grading, students, admissions, fees, attendance, examinations, exam results, teachers and timetable. '
         'The outbox contains 39 pending school validation operations. The app restart retained the local records.', 'BodyText'),
    Spacer(1, 4),
    para('<b>API evidence:</b> Actual Electron interactions produced successful local API responses for the tested '
         'create/update operations; validation failures returned HTTP 422 for invalid assessment weights and '
         'out-of-range result scores. API reads after restart returned the saved school data. The app logs are '
         'available in the running local validation session; no secrets are included here.', 'BodyText'),
    Spacer(1, 4),
    para('<b>Cloud schema changes prepared:</b> a new Alembic migration adds company-scoped RLS policies for '
         'School Management tables; cloud project identification is environment-derived; the cloud setup screen '
         'now requires a matching Supabase project URL/reference, publishable key and PostgreSQL connection. '
         'The publishable key and database password are encrypted through Electron safeStorage. These migrations '
         'have NOT been applied to Supabase and the key/connection checks have NOT been run.', 'BodyText'),
    Spacer(1, 4),
    para('<b>Sync limitation:</b> this validation did not run the sync action. The local outbox code currently '
         'pushes local records to PostgreSQL; cloud-to-local pull/conflict behavior is not demonstrated. '
         'Cloud persistence, offline reconnection, duplicate recovery and conflict handling remain NOT TESTED.', 'BodyText'),
    Spacer(1, 4),
    para('<b>Secret hygiene:</b> an uncommitted cloud requirements file had been replaced with connection '
         'values. It was restored to the committed dependency list before staging; it was not included in the '
         'commit. Rotate the affected database password and API key before using those values again.', 'BodyText'),
    Spacer(1, 4),
    para('<b>Code checks:</b> TypeScript check PASS; ESLint PASS; desktop tests PASS (5/5); local API tests PASS '
         '(34/34); Electron production bundle build PASS; Python AST parsing PASS. A first sandboxed desktop-test '
         'attempt failed because local loopback binding was denied; the same test suite passed after an approved '
         'network-enabled rerun.', 'BodyText'),
    Spacer(1, 6),
    para('Outstanding requirements', 'Section'),
    para('1. Configure the new project locally: `services/cloud-api/.env` with backend-only `DATABASE_URL`, '
         '`SUPABASE_URL`, `SUPABASE_PROJECT_REF`, and `SUPABASE_PUBLISHABLE_KEY`; then configure the same project '
         'in the desktop Cloud Database settings so the local sync service targets it.<br/>'
         '2. Apply the complete schema to the new project and validate the migration and RLS policies.<br/>'
         '3. Implement and execute cloud-to-local sync, conflict and failed-request recovery tests before marking '
         'sync readiness complete.<br/>'
         '4. Publish signed industry assets/manifest before production package download testing; production download '
         'and installation are not working yet.<br/>'
         '5. Validate the actual DMG on macOS and EXE on Windows.', 'BodyText'),
]


def footer(canvas, document):
    canvas.saveState()
    canvas.setStrokeColor(colors.HexColor('#d9e3ef'))
    canvas.line(18 * mm, 10 * mm, PAGE[0] - 18 * mm, 10 * mm)
    canvas.setFont('Helvetica', 7)
    canvas.setFillColor(colors.HexColor('#687b95'))
    canvas.drawString(18 * mm, 6 * mm, f'YenkasaBusinessSuite · commit {COMMIT} · evidence from actual Electron')
    canvas.drawRightString(PAGE[0] - 18 * mm, 6 * mm, f'Page {document.page}')
    canvas.restoreState()


doc.build(story, onFirstPage=footer, onLaterPages=footer)
print(OUTPUT)
