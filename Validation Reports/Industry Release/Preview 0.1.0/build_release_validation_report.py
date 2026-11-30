from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import Image, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


ROOT = Path(__file__).resolve().parent
IMAGES = ROOT / "screenshots"
OUTPUT = ROOT / "YenkasaBusinessSuite_Industry_Release_Install_Validation.pdf"

styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name="TitleCenter", parent=styles["Title"], alignment=TA_CENTER, textColor=colors.HexColor("#12315b"), spaceAfter=12))
styles.add(ParagraphStyle(name="Section", parent=styles["Heading2"], textColor=colors.HexColor("#075bea"), spaceBefore=8, spaceAfter=7))
styles.add(ParagraphStyle(name="Small", parent=styles["BodyText"], fontSize=8.5, leading=12))
styles.add(ParagraphStyle(name="Caption", parent=styles["BodyText"], fontSize=8, textColor=colors.HexColor("#53657d"), alignment=TA_CENTER, leading=11))


def footer(canvas, doc):
    canvas.saveState()
    canvas.setStrokeColor(colors.HexColor("#d6e0ec"))
    canvas.line(0.55 * inch, 0.48 * inch, 7.95 * inch, 0.48 * inch)
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(colors.HexColor("#607089"))
    canvas.drawString(0.58 * inch, 0.30 * inch, "YenkasaBusinessSuite · Release preview validation · 30 Nov 2026")
    canvas.drawRightString(7.92 * inch, 0.30 * inch, f"Page {doc.page}")
    canvas.restoreState()


def screenshot(filename, caption):
    image = Image(str(IMAGES / filename), width=7.0 * inch, height=3.94 * inch, kind="proportional")
    return [image, Spacer(1, 5), Paragraph(caption, styles["Caption"])]


story = [
    Paragraph("YenkasaBusinessSuite", styles["TitleCenter"]),
    Paragraph("Signed industry release, desktop installer and production install validation", styles["Heading2"]),
    Spacer(1, 12),
    Paragraph("Release: <link href='https://github.com/FerochiDenarius/YenkasaBusinessSuite/releases/tag/industry-packages-v0.1.0-preview.3' color='#075bea'>industry-packages-v0.1.0-preview.3</link> · Channel: GitHub prerelease", styles["BodyText"]),
    Paragraph("Workflow: <link href='https://github.com/FerochiDenarius/YenkasaBusinessSuite/actions/runs/46420681448' color='#075bea'>run 46420681448</link> · Source commit: 4133294bf85466b8157cb25b3e87611e82d68382", styles["BodyText"]),
    Spacer(1, 10),
    Paragraph("Overall status: RELEASE AND MACOS INTEL INSTALL FLOW PASSED. CLOUD SYNCHRONIZATION AND WINDOWS RUNTIME INSTALLATION REMAIN UNVALIDATED.", styles["Heading3"]),
    Paragraph("The release is a preview build, not a production-readiness declaration. The actual Intel DMG was downloaded, mounted and launched on this Intel Mac. Both industry packages were downloaded by the packaged Electron app, signature/checksum checked and installed into isolated clean-install profiles. The Windows installer and macOS ARM installer were built successfully in GitHub Actions; they were not executed on their target hardware here.", styles["BodyText"]),
    Spacer(1, 8),
    Paragraph("Results", styles["Section"]),
]

rows = [
    ["Stage", "Result", "Evidence"],
    ["GitHub validation, lint, tests and desktop build", "PASS", "Actions job validate-desktop succeeded"],
    ["Independent School and Block Factory package builds", "PASS", "Actions job industry-packages succeeded"],
    ["Windows x64 EXE build and PyInstaller backend bundling", "PASS · CI only", "PyInstaller 6.11.1; installer uploaded"],
    ["macOS Intel x64 DMG build and install launch", "PASS", "Downloaded DMG mounted and app launched locally"],
    ["macOS ARM64 DMG build", "PASS · CI only", "Built on macOS ARM runner; not run on ARM hardware"],
    ["School Management package download and installation", "PASS", "Real packaged app; signed 106 KB archive"],
    ["Block Factory package download and installation", "PASS", "Real packaged app; signed 185 KB archive"],
    ["Packaged FastAPI backend on macOS", "PASS", "Bundled Mach-O service answered /health"],
    ["Supabase connection and cloud sync", "BLOCKED", "Clean profile has no project/pooler credentials"],
    ["Windows installed-app runtime", "NOT TESTED", "No Windows host available in this validation session"],
    ["Offline startup / cloud reconnection sync", "NOT TESTED", "No network-disabled run or cloud credentials"],
]
table = Table([[Paragraph(str(cell), styles["Small"]) for cell in row] for row in rows], colWidths=[2.25 * inch, 1.05 * inch, 3.7 * inch], repeatRows=1)
table.setStyle(TableStyle([
    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#12315b")),
    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
    ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#d9e2ee")),
    ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f4f8fc")]),
    ("LEFTPADDING", (0, 0), (-1, -1), 6), ("RIGHTPADDING", (0, 0), (-1, -1), 6),
    ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
]))
story.extend([table, PageBreak(), Paragraph("Published artifacts and cryptographic checks", styles["Section"])])

artifact_rows = [
    ["Artifact", "Published size", "Release link"],
    ["School Management package · SHA-256 a208b9e9…25230a40", "108,802 B", "school-management-0.1.0-all-all.tar.gz"],
    ["Block Factory package · SHA-256 2c32d29a…fc7f80", "189,780 B", "block-factory-0.1.0-all-all.tar.gz"],
    ["Windows x64 installer", "111,002,979 B", "YenkasaBusinessSuite-0.1.0-x64.exe"],
    ["macOS Intel x64 DMG", "132,386,120 B", "YenkasaBusinessSuite-0.1.0-x64.dmg"],
    ["macOS ARM64 DMG", "127,391,227 B", "YenkasaBusinessSuite-0.1.0-arm64.dmg"],
    ["Signed manifest and SHA256SUMS", "2,650 B / 99,537 B", "industry-registry.json / SHA256SUMS.txt"],
]
artifact_table = Table([[Paragraph(str(cell), styles["Small"]) for cell in row] for row in artifact_rows], colWidths=[3.1 * inch, 1.4 * inch, 2.5 * inch], repeatRows=1)
artifact_table.setStyle(TableStyle([
    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#12315b")), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
    ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#d9e2ee")), ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f4f8fc")]),
    ("LEFTPADDING", (0, 0), (-1, -1), 6), ("RIGHTPADDING", (0, 0), (-1, -1), 6),
    ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
]))
story.extend([
    artifact_table, Spacer(1, 9),
    Paragraph("Both industry manifests verified successfully against the embedded Ed25519 public key `yenkasa-industry-2026-01`. The package byte counts and SHA-256 digests matched the signed manifest and downloaded bytes. The Intel DMG digest matched the published SHA256SUMS entry. The original configured signing key was used; no new key was generated.", styles["BodyText"]),
    Paragraph("GitHub Actions results: desktop validation, package builds, Windows x64 installer, macOS Intel installer, macOS ARM installer and publish-preview all succeeded. The Windows CI log confirms PyInstaller 6.11.1 was installed, the local API executable was built, and electron-builder completed. CI does not prove Windows runtime behavior.", styles["BodyText"]),
    PageBreak(), Paragraph("Production install: School Management", styles["Section"]),
    Paragraph("The packaged Intel DMG was copied to an isolated test application location and launched with a clean-install profile. The welcome screen fetched the published registry. The operator selected School Management, clicked Download & Install, then Next: Install Package. The native Electron main-process service downloaded the release archive; the UI reported its actual 106 KB size and 100% completion. Installation completed checksum, signature, compatibility, archive-path, extraction, entry-point and registration stages.", styles["BodyText"]),
    *screenshot("ybs-production-welcome-registry.png", "Actual packaged Intel DMG: GitHub-published industries recognized as available."),
    PageBreak(), Paragraph("School package transfer and installation", styles["Section"]),
    *screenshot("ybs-production-download-progress.png", "Actual School Management archive transfer completed from GitHub Releases."),
    *screenshot("ybs-production-install-progress.png", "All six native package installation stages completed."),
    PageBreak(), Paragraph("School application and local persistence", styles["Section"]),
    Paragraph("After package installation, the app proceeded to database configuration with SQLite reported ready. Continuing loaded the downloaded School Management entry point and its dedicated sidebar. A synthetic `Release QA School` profile was entered in the isolated SQLite database through the actual UI. The UI advanced to Academic Year & Terms and reported the profile saved. SQLite inspection confirmed the school_profiles row and the expected school name, registration number and school type. The local database contained school and shared application tables. No test records were sent to Supabase.", styles["BodyText"]),
    *screenshot("ybs-production-school-entry.png", "Downloaded School Management app opened the dedicated six-step setup."),
    *screenshot("ybs-production-school-profile-persisted.png", "School Profile remains saved when navigating back from the next setup step."),
    PageBreak(), Paragraph("Production install: Block Factory", styles["Section"]),
    Paragraph("A second isolated copy of the packaged app selected Block Factory Manufacturing. It downloaded the 189,780-byte archive from the same published release and completed the full checksum/signature/archive/install sequence. Continuing loaded the installed Block Factory interface. This confirms the package manager can download and register both supported industry archives. The observed Block Factory page displayed its existing owner login and locked setup state; no credentials were entered.", styles["BodyText"]),
    *screenshot("ybs-production-blockfactory-download-complete.png", "Actual Block Factory package download reached 100%."),
    *screenshot("ybs-production-blockfactory-install.png", "Block Factory package installation completed all verified stages."),
    PageBreak(), Paragraph("Bundled backend, cloud settings and remaining work", styles["Section"]),
    Paragraph("The Intel app bundle contains a standalone x86_64 Mach-O executable at Contents/Resources/local-api/local-api. The packaged app launched it without invoking an external Python interpreter. Its dynamically assigned loopback API returned `{status: ok, service: local-api}`. A clean-install SQLite file was initialized and inspected locally.", styles["BodyText"]),
    Paragraph("Cloud sync remains blocked. The production configuration form is present, but this isolated profile has no `yk_school_management` project and Session Pooler credentials. No connection test, schema migration, local-to-cloud sync, cloud-to-local sync, conflict test or reconnect test was run. Credentials required in the form: project URL, project ref, publishable key, Session Pooler host, port, database name, user and password. Do not send the database password in chat; enter it in the desktop form. The application should not be treated as cloud-sync validated until this is completed.", styles["BodyText"]),
    *screenshot("ybs-production-db-configuration.png", "Actual production database configuration screen after package installation."),
    *screenshot("ybs-production-cloud-config-form.png", "Cloud form shows the project and Session Pooler inputs needed for live synchronization."),
    PageBreak(), Paragraph("Validation limits and reproducibility", styles["Section"]),
    Paragraph("Platform tested directly: macOS 15.6.1 Intel x86_64. Windows installer build and PyInstaller packaging passed on GitHub-hosted Windows; no Windows host was available for install/runtime checks. The macOS ARM64 installer built successfully but was not launched on Apple Silicon. Offline startup after a network disconnect, interrupted transfer/resume, update rollback, and production cloud synchronization were not tested.", styles["BodyText"]),
    Paragraph("The test used a separate clean-install profile under the operating-system temporary directory. The School Profile QA record is synthetic and isolated. Evidence screenshots in the adjacent `screenshots/` folder were captured from the actual downloaded packaged application. Release publication is reproducible through workflow run 46420681448 and source commit 4133294.", styles["BodyText"]),
    Paragraph("Release readiness: usable for supervised installation testing on Intel macOS. Not production-ready for customer rollout until live Supabase setup/sync and target-platform runtime tests are completed.", styles["Heading3"]),
])

doc = SimpleDocTemplate(str(OUTPUT), pagesize=letter, rightMargin=0.55 * inch, leftMargin=0.55 * inch, topMargin=0.55 * inch, bottomMargin=0.65 * inch, title="YenkasaBusinessSuite Industry Release Install Validation", author="YenkasaBusinessSuite")
doc.build(story, onFirstPage=footer, onLaterPages=footer)
print(OUTPUT)
