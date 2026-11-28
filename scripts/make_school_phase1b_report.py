from pathlib import Path
import subprocess

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Image, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


ROOT = Path(__file__).resolve().parents[1]
REPORT_DIR = ROOT / 'Validation Reports' / 'School Management' / 'Phase 1'
OUTPUT = REPORT_DIR / 'School_Phase1B_Academic_Year_Terms_Validation.pdf'
SCREENSHOTS = REPORT_DIR / 'screenshots'


def command(*args: str) -> str:
    return subprocess.run(args, cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


def make_image(path: Path, max_width: float, max_height: float):
    image = Image(str(path))
    image._restrictSize(max_width, max_height)
    return image


def build_report() -> None:
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(name='YKTitle', parent=styles['Title'], alignment=TA_CENTER, fontSize=18, leading=22, textColor=colors.HexColor('#102951'), spaceAfter=7))
    styles.add(ParagraphStyle(name='YKHeading', parent=styles['Heading2'], fontSize=11, leading=14, textColor=colors.HexColor('#1260df'), spaceBefore=8, spaceAfter=4))
    styles.add(ParagraphStyle(name='YKBody', parent=styles['BodyText'], fontSize=8, leading=11, textColor=colors.HexColor('#30435e'), spaceAfter=4))
    styles.add(ParagraphStyle(name='YKSmall', parent=styles['BodyText'], fontSize=6.8, leading=8.5, textColor=colors.HexColor('#526783'), spaceAfter=3))
    styles.add(ParagraphStyle(name='YKCaption', parent=styles['BodyText'], alignment=TA_CENTER, fontSize=7, leading=9, textColor=colors.HexColor('#526783'), spaceBefore=3, spaceAfter=7))
    doc = SimpleDocTemplate(str(OUTPUT), pagesize=A4, rightMargin=14 * mm, leftMargin=14 * mm, topMargin=12 * mm, bottomMargin=12 * mm)
    head = command('git', 'rev-parse', '--short', 'HEAD')
    branch = command('git', 'branch', '--show-current')
    story = [
        Paragraph('YenkasaBusinessSuite — School Management', styles['YKTitle']),
        Paragraph('Academic Year &amp; Terms · Phase 1B Validation', styles['Heading2']),
        Paragraph(f'Validation date: 28 November 2026 · Branch: {branch} · HEAD: {head} (phase changes are currently uncommitted) · Checkpoint: checkpoint/school-management-restart-2026-11-28', styles['YKSmall']),
        Paragraph('Implementation summary', styles['YKHeading']),
        Paragraph('Implemented the second School Setup step within the dedicated School Management application. The page follows the supplied navy and blue design with academic year records on the left and editable, configurable periods on the right. Schools can create and edit years, choose Terms or Semesters, add as many as twelve periods, set one active year and one current period, and retain older years. The page stays within the six-step School Setup navigation.', styles['YKBody']),
        Paragraph('Backend and database changes', styles['YKHeading']),
        Paragraph('SQLite migration <b>0010_academic_year_terms</b> creates local <b>academic_years</b> and <b>academic_terms</b>. Cloud migration <b>0008_academic_year_terms</b> defines corresponding central PostgreSQL tables and indexes. The local API exposes list, create and update routes, scopes records by the selected School Management organization, checks setup access, validates calendar dates, rejects year and period overlap, ensures periods fit inside the year, and requires exactly one current period when a year is active. Omitted periods are deactivated, preserving their rows. Saving updates audit history, setup progress and durable SQLite sync outbox entries.', styles['YKBody']),
        Paragraph('Changed files', styles['YKHeading']),
        Paragraph('<b>Frontend:</b> <b>apps/desktop/src/industries/school-management/SchoolSetupPage.tsx</b>, <b>apps/desktop/src/renderer/api.ts</b>, <b>apps/desktop/src/renderer/styles.css</b>, <b>packages/contracts/src/index.ts</b>. <b>Backend:</b> <b>services/local-api/app/main.py</b>, <b>services/local-api/alembic/versions/0010_academic_year_terms.py</b>, <b>services/cloud-api/alembic/versions/0008_academic_year_terms.py</b>. <b>Validation:</b> <b>tests/python/test_local_api.py</b>, <b>scripts/validate_school_phase1b_ui.mjs</b>, and this PDF generator.', styles['YKBody']),
        Paragraph('Validation results', styles['YKHeading']),
    ]
    rows = [
        ['Test case', 'Expected', 'Actual'],
        ['Academic year create/edit', 'Year and periods saved/retrieved', 'PASS · browser UI and local API'],
        ['Flexible period structure', 'Terms or semesters; no fixed three-term rule', 'PASS · saved two semesters'],
        ['Active year/current period', 'One active year and one current period', 'PASS · exact count persisted'],
        ['Overlapping academic periods', 'Reject invalid overlap', 'PASS · HTTP 422'],
        ['Overlapping academic years', 'Reject conflicting date ranges', 'PASS · HTTP 409'],
        ['Unauthorized staff request', 'Reject unknown user', 'PASS · HTTP 403'],
        ['SQLite persistence after service restart', 'Saved year/periods survive restart', 'PASS · same temporary SQLite file queried after restart'],
        ['Sync queue', 'Year, period and progress changes queued', 'PASS · outbox records asserted in backend test'],
        ['Cloud PostgreSQL delivery', 'Records arrive centrally', 'NOT EXECUTED · no configured cloud database endpoint/credentials in this validation environment'],
        ['Fresh SQLite migration', 'Migration chain reaches head', 'PASS · local migration 0010 applied to isolated temporary DB'],
        ['Cloud PostgreSQL migration apply', 'Central schema applies cleanly', 'NOT EXECUTED · no Supabase/PostgreSQL connection available'],
        ['Frontend lint/build/tests', 'No lint/build/test errors', 'PASS · lint; production build; 4 frontend tests'],
        ['Python backend suite', 'All tests pass', '33 PASS / 1 pre-existing device-activation test failure in full-suite order; that test passes in isolation'],
        ['Windows/macOS installers', 'Both platform packages build', 'NOT EXECUTED · no platform installer validation in this step'],
    ]
    table = Table(rows, colWidths=[48 * mm, 50 * mm, 76 * mm], repeatRows=1)
    table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#0c315f')), ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
        ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'), ('FONTSIZE', (0, 0), (-1, -1), 6.7), ('LEADING', (0, 0), (-1, -1), 8),
        ('GRID', (0, 0), (-1, -1), .3, colors.HexColor('#d4deeb')), ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#f5f8fd')]),
        ('LEFTPADDING', (0, 0), (-1, -1), 4), ('RIGHTPADDING', (0, 0), (-1, -1), 4),
        ('TOPPADDING', (0, 0), (-1, -1), 3), ('BOTTOMPADDING', (0, 0), (-1, -1), 3),
    ]))
    story.extend([table, Spacer(1, 4 * mm), Paragraph('Offline operation and synchronization', styles['YKHeading']),
        Paragraph('The browser created and edited records while using the local API backed by a temporary SQLite database. Data remained available after page reload and after restarting the API process with that same database file. This validates local offline storage semantics for the setup data. Saving creates durable pending outbox records. Successful delivery to Supabase/PostgreSQL was not tested because no central database endpoint was configured; no cloud success is claimed.', styles['YKBody']),
        Paragraph('Permissions and remaining limits', styles['YKHeading']),
        Paragraph('The API test rejects an unknown staff identity with HTTP 403. Initial setup remains available through the existing first-run owner setup pathway; owner-session enforcement after credential setup is inherited from shared auth and was not separately exercised here. Cloud retry/recovery, central row-level isolation, real offline network interruption, Windows/macOS builds, and package sync remain open validation items. Subjects UI was inspected and recorded for its later setup step; no Subjects implementation was started.', styles['YKBody']),
        PageBreak(), Paragraph('Academic Year &amp; Terms — implementation screenshot', styles['YKHeading'])])
    screenshot = SCREENSHOTS / 'academic-year-terms-saved.png'
    if screenshot.exists():
        story.extend([make_image(screenshot, 183 * mm, 143 * mm), Paragraph('Locally captured Academic Year & Terms screen after saving and editing an active academic year with two semesters. The page displays the active year, periods, current period, persisted year list, and successful local save status.', styles['YKCaption'])])
    story.extend([Paragraph('Outstanding blockers', styles['YKHeading']),
        Paragraph('Configure Supabase/PostgreSQL credentials and run a real cloud synchronization plus failure/retry test before claiming cloud sync completion. Resolve or document the existing full-suite device activation ordering failure. Continue to Classes & Streams only after the next page has its own implementation and validation report. The newly supplied Subjects reference is queued for its designated step.', styles['YKBody'])])
    doc.build(story)
    print(OUTPUT)


if __name__ == '__main__':
    build_report()
