from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Image, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'Validation Reports' / 'School Management' / 'Phase 1' / 'School_Phase1A_Profile_Setup_Validation.pdf'
REFERENCE = ROOT / 'SchoolManagementSystem' / 'UIpages' / 'Yenkasa School Setup Dashboard.png'


def build_report() -> None:
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(name='YKTitle', parent=styles['Title'], alignment=TA_CENTER, fontSize=20, leading=24, textColor=colors.HexColor('#102951'), spaceAfter=8))
    styles.add(ParagraphStyle(name='YKHeading', parent=styles['Heading2'], fontSize=13, leading=16, textColor=colors.HexColor('#1260df'), spaceBefore=12, spaceAfter=6))
    styles.add(ParagraphStyle(name='YKBody', parent=styles['BodyText'], fontSize=9, leading=13, textColor=colors.HexColor('#30435e'), spaceAfter=5))
    styles.add(ParagraphStyle(name='YKSmall', parent=styles['BodyText'], fontSize=7.5, leading=10, textColor=colors.HexColor('#526783')))

    doc = SimpleDocTemplate(str(OUTPUT), pagesize=A4, rightMargin=16 * mm, leftMargin=16 * mm, topMargin=14 * mm, bottomMargin=14 * mm)
    story = [
        Paragraph('YenkasaBusinessSuite — School Management', styles['YKTitle']),
        Paragraph('Phase 1A: School Profile Setup Validation', styles['Heading2']),
        Paragraph('Validation date: 28 November 2026 · Repository HEAD: 83916cd · Working tree: uncommitted School Management implementation', styles['YKSmall']),
        Spacer(1, 6 * mm),
        Paragraph('Implementation summary', styles['YKHeading']),
        Paragraph('School Management is now registered as an available industry profile inside the existing suite. Step 1 is implemented as a persistent School Profile setup screen with multi-level selection, dependent country/region/district fields, validated contact fields, native logo selection and actual setup progress backed by SQLite.', styles['YKBody']),
        Paragraph('The implementation reuses the existing company, branch, owner/session, role, audit and outbox boundaries. It does not introduce student, guardian, fee, attendance or examination records in this phase.', styles['YKBody']),
        Paragraph('Files created or changed', styles['YKHeading']),
        Paragraph('Created: <b>SchoolSetupPage.tsx</b>, <b>schoolLocations.ts</b>, local migration <b>0008_school_management_setup.py</b>, cloud migration <b>0006_school_management_setup.py</b>, and the School Profile backend test. Changed: contracts, industry selection, Dashboard routing/navigation, staff role permissions, native Electron preload/main bridge, local API, documentation and requirements.', styles['YKBody']),
        Paragraph('Database and synchronization boundary', styles['YKHeading']),
        Paragraph('SQLite tables: <b>school_profiles</b> and <b>school_setup_progress</b>. The profile save emits two durable local outbox records: <b>school_profile</b> and <b>school_setup_progress</b>. The cloud migration creates matching PostgreSQL tables and the local sync runner contains an explicit School Management upsert path. Student and financial records are not sent to Developer Console telemetry.', styles['YKBody']),
        Paragraph('Executed validation', styles['YKHeading']),
    ]
    rows = [
        ['Area', 'Result', 'Evidence'],
        ['Desktop production build', 'PASS', 'npm run build:desktop'],
        ['Desktop lint', 'PASS', 'npm run lint'],
        ['Renderer tests', 'PASS', '1 test passed'],
        ['Python syntax', 'PASS', 'ast.parse of local API'],
        ['School Profile API persistence', 'PASS', 'Dedicated pytest: profile reload, progress and outbox assertions'],
        ['Full Python backend suite', '31 PASS / 1 FAIL', 'One pre-existing order-dependent device activation test fails in the full suite but passes in isolation; no School Profile test failure'],
        ['Cloud database delivery', 'NOT EXECUTED', 'No configured PostgreSQL/Supabase connection was available in this workspace'],
        ['Native OS logo dialog', 'NOT EXECUTED', 'Electron build contains the IPC bridge; interactive OS dialog was not opened in this headless validation pass'],
    ]
    table = Table(rows, colWidths=[43 * mm, 27 * mm, 108 * mm], repeatRows=1)
    table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#2168e9')),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
        ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
        ('FONTSIZE', (0, 0), (-1, -1), 7.5),
        ('LEADING', (0, 0), (-1, -1), 10),
        ('GRID', (0, 0), (-1, -1), .35, colors.HexColor('#d5dfed')),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#f5f8fd')]),
        ('TEXTCOLOR', (1, 1), (1, -1), colors.HexColor('#13844d')),
        ('LEFTPADDING', (0, 0), (-1, -1), 5), ('RIGHTPADDING', (0, 0), (-1, -1), 5),
        ('TOPPADDING', (0, 0), (-1, -1), 5), ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
    ]))
    story.extend([table, Spacer(1, 6 * mm), Paragraph('Reference UI', styles['YKHeading']), Paragraph('The supplied School Setup reference was used for the visual hierarchy, six-step progress pattern, profile card, logo panel and action placement.', styles['YKBody'])])
    if REFERENCE.exists():
        image = Image(str(REFERENCE))
        image._restrictSize(178 * mm, 100 * mm)
        story.append(image)
        story.append(Paragraph('Supplied reference: Yenkasa School Setup Dashboard.png', styles['YKSmall']))
    story.extend([
        PageBreak(),
        Paragraph('Outstanding blockers and next step', styles['YKHeading']),
        Paragraph('The actual central synchronization path is implemented but cannot be marked passed until the cloud migration is applied to a configured PostgreSQL/Supabase database and a reconnect sync is executed. The native logo picker is similarly wired and requires an interactive Electron run for OS-dialog evidence.', styles['YKBody']),
        Paragraph('Next implementation slice: Step 2 — Academic Year & Terms. It should follow the same pattern: local schema and migration first, then the setup screen, progress validation, outbox event, permissions, restart persistence and a dedicated PDF report.', styles['YKBody']),
    ])
    doc.build(story)
    print(OUTPUT)


if __name__ == '__main__':
    build_report()
