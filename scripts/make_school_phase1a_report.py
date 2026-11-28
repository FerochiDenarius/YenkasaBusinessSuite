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
OUTPUT = REPORT_DIR / 'School_Phase1A_Profile_Setup_Validation.pdf'
SCREENSHOTS = REPORT_DIR / 'screenshots'


def git_head() -> str:
    return subprocess.run(['git', 'rev-parse', '--short', 'HEAD'], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


def make_image(path: Path, max_width: float, max_height: float):
    image = Image(str(path))
    image._restrictSize(max_width, max_height)
    return image


def build_report() -> None:
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(name='YKTitle', parent=styles['Title'], alignment=TA_CENTER, fontSize=19, leading=23, textColor=colors.HexColor('#102951'), spaceAfter=7))
    styles.add(ParagraphStyle(name='YKHeading', parent=styles['Heading2'], fontSize=12, leading=15, textColor=colors.HexColor('#1260df'), spaceBefore=9, spaceAfter=5))
    styles.add(ParagraphStyle(name='YKBody', parent=styles['BodyText'], fontSize=8.5, leading=12, textColor=colors.HexColor('#30435e'), spaceAfter=4))
    styles.add(ParagraphStyle(name='YKSmall', parent=styles['BodyText'], fontSize=7, leading=9, textColor=colors.HexColor('#526783'), spaceAfter=4))
    styles.add(ParagraphStyle(name='YKCaption', parent=styles['BodyText'], alignment=TA_CENTER, fontSize=7.5, leading=10, textColor=colors.HexColor('#526783'), spaceBefore=3, spaceAfter=8))
    doc = SimpleDocTemplate(str(OUTPUT), pagesize=A4, rightMargin=15 * mm, leftMargin=15 * mm, topMargin=13 * mm, bottomMargin=13 * mm)
    story = [
        Paragraph('YenkasaBusinessSuite — School Management', styles['YKTitle']),
        Paragraph('Industry Architecture and School Profile · Phase 1A Validation', styles['Heading2']),
        Paragraph(f"Validation date: 28 November 2026 · Repository HEAD: {git_head()} · Checkpoint branch: checkpoint/school-management-restart-2026-11-28", styles['YKSmall']),
        Paragraph('Implementation summary', styles['YKHeading']),
        Paragraph('The application now opens with an industry chooser. School Management uses its own navy sidebar, school login wording and School Setup route. The launcher stores the selected industry locally and opens a database configuration stage after selection. In development, package resolution points to local source and makes no GitHub request. The first School Setup page captures the School Profile and records progress in SQLite.', styles['YKBody']),
        Paragraph('Audit and preservation', styles['YKHeading']),
        Paragraph('The prior School Profile form, logo IPC, SQLite school tables, validation rules, audit entry and sync outbox path were retained. The generic dashboard shell was removed from the School Management route. Existing company industry is immutable through the new launcher endpoint; an attempt to select another industry for a registered organization returns HTTP 409. No existing school or Block Factory records were deleted.', styles['YKBody']),
        Paragraph('Files created and changed', styles['YKHeading']),
        Paragraph('Created: <b>IndustryLauncherPage.tsx</b>, <b>IndustryDatabaseConfigurationPage.tsx</b>, <b>SchoolManagementApp.tsx</b>, <b>SchoolSetupPage.tsx</b> under <b>src/industries/school-management</b>, school source entry, package registry contract, resolver test, SQLite migration 0009, Supabase registry migration 0007, UI validation harness and screenshots. Changed: Dashboard routing, school login wording, local API industry selection and profile/company synchronization, desktop workspace lock metadata, architecture/database docs and this report generator.', styles['YKBody']),
        Paragraph('Database and backend evidence', styles['YKHeading']),
        Paragraph('SQLite migration 0009 adds <b>industry_selections</b>. Existing school migrations 0008 and cloud migration 0006 remain intact. Selecting School Management creates the local organization shell; saving Step 1 writes <b>school_profiles</b>, completes <b>SCHOOL_PROFILE</b> progress and queues the existing school profile outbox record. A temporary isolated SQLite database was used for the browser test; the saved profile was queried after restarting the local API.', styles['YKBody']),
        Paragraph('Executed validation', styles['YKHeading']),
    ]
    rows = [
        ['Check', 'Result', 'Evidence'],
        ['Desktop renderer production build', 'PASS', 'npm run build:desktop'],
        ['Frontend lint', 'PASS', 'npm run lint --workspace apps/desktop'],
        ['Frontend tests', 'PASS', '4 tests across 2 files'],
        ['Industry selection and lock', 'PASS', 'Fresh selection persisted; switching profile returned 409'],
        ['School Profile UI/API flow', 'PASS', 'Browser selected industry, opened DB stage, saved profile and reloaded SQLite record'],
        ['Navigation and setup steps', 'PASS', '13 school links; no branch/manufacturing labels; all 6 steps stay under School Setup'],
        ['SQLite service restart', 'PASS', 'Profile and progress returned after API restart'],
        ['Focused backend tests', 'PASS', '2 focused tests passed'],
        ['Full Python backend suite', '32 PASS / 1 FAIL', 'Unrelated device activation test fails in full order with missing response id; it passes when isolated'],
        ['Cloud sync / Supabase migration', 'NOT EXECUTED', 'No configured Supabase DATABASE_URL; migration was not applied'],
        ['Native logo chooser and Windows/macOS installer', 'NOT TESTED', 'Headless browser validation only; no platform package built in this phase'],
    ]
    table = Table(rows, colWidths=[47 * mm, 28 * mm, 101 * mm], repeatRows=1)
    table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#0c315f')),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
        ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
        ('FONTSIZE', (0, 0), (-1, -1), 7), ('LEADING', (0, 0), (-1, -1), 9),
        ('GRID', (0, 0), (-1, -1), .3, colors.HexColor('#d4deeb')),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#f5f8fd')]),
        ('TEXTCOLOR', (1, 1), (1, 7), colors.HexColor('#13844d')),
        ('LEFTPADDING', (0, 0), (-1, -1), 4), ('RIGHTPADDING', (0, 0), (-1, -1), 4),
        ('TOPPADDING', (0, 0), (-1, -1), 4), ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
    ]))
    story.extend([table, PageBreak(), Paragraph('Launcher and database configuration', styles['YKHeading'])])
    for path, caption in [
        (SCREENSHOTS / 'industry-launcher.png', 'Industry selection screen · local development packages show Available Locally.'),
        (SCREENSHOTS / 'database-configuration.png', 'Database stage after industry selection · SQLite is ready; cloud configuration is optional.'),
    ]:
        if path.exists():
            story.extend([make_image(path, 180 * mm, 104 * mm), Paragraph(caption, styles['YKCaption'])])
    story.extend([PageBreak(), Paragraph('School Profile implementation', styles['YKHeading'])])
    for path, caption in [
        (SCREENSHOTS / 'school-profile-empty.png', 'Dedicated School Management shell and Step 1 before data entry.'),
        (SCREENSHOTS / 'school-profile-saved.png', 'School Profile saved; progress panel reflects the completed first step.'),
    ]:
        if path.exists():
            story.extend([make_image(path, 180 * mm, 112 * mm), Paragraph(caption, styles['YKCaption'])])
    story.extend([
        Paragraph('Distribution and validation limits', styles['YKHeading']),
        Paragraph('The manifest and Supabase registry schema are scaffolding only. No GitHub release asset, package downloader, resume/install/rollback manager, trusted signing key, license activation endpoint or release publication workflow is available yet. Production resolution fails closed when download URL, SHA-256 and signature metadata are absent. This development build does not download packages and continues to load local source.', styles['YKBody']),
        Paragraph('Step 1 was validated in this Phase 1A report. Academic Year & Terms is tracked separately in the Phase 1B report. The remaining setup steps are still gated until their preceding configuration is saved and validated. Cloud synchronization, school-role enforcement after owner creation, native OS logo-picker behavior, and Windows/macOS packaging remain outstanding validation work.', styles['YKBody']),
    ])
    doc.build(story)
    print(OUTPUT)


if __name__ == '__main__':
    build_report()
