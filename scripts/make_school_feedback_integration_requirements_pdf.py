"""Create a dependency-free school feedback integration handoff PDF."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPORTS = ROOT / 'Validation Reports'
PDF = REPORTS / 'School_Management_Feedback_Integration_Requirements.pdf'


def esc(value: str) -> str:
    return value.encode('ascii', 'ignore').decode().replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')


def wrap(value: str, width: int = 91) -> list[str]:
    words = value.encode('ascii', 'ignore').decode().split()
    lines: list[str] = []
    line = ''
    for word in words:
        if line and len(line) + len(word) + 1 > width:
            lines.append(line)
            line = word
        else:
            line = word if not line else f'{line} {word}'
    if line:
        lines.append(line)
    return lines


def make_pdf(path: Path, pages: list[list[str]]) -> None:
    objects = [b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    page_refs: list[int] = []
    for page_lines in pages:
        stream = ['BT', '/F1 15 Tf', '36 806 Td', f'({esc(page_lines[0])}) Tj', '/F1 8 Tf', '0 -18 Td']
        for line in page_lines[1:]:
            stream.extend([f'({esc(line)}) Tj', '0 -10 Td'])
        stream.append('ET')
        data = '\n'.join(stream).encode()
        objects.append(f'<< /Length {len(data)} /Resources << /Font << /F1 1 0 R >> >> >>\nstream\n'.encode() + data + b'\nendstream')
        content_ref = len(objects)
        objects.append(b'')
        page_refs.append(len(objects))
        objects[-1] = f'<< /Type /Page /Parent 0 0 R /MediaBox [0 0 595 842] /Contents {content_ref} 0 R >>'.encode()
    pages_ref = len(objects) + 1
    for index in page_refs:
        objects[index - 1] = objects[index - 1].replace(b'/Parent 0 0 R', f'/Parent {pages_ref} 0 R'.encode())
    objects.append(f'<< /Type /Pages /Kids [{" ".join(f"{ref} 0 R" for ref in page_refs)}] /Count {len(page_refs)} >>'.encode())
    objects.append(f'<< /Type /Catalog /Pages {pages_ref} 0 R >>'.encode())
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('wb') as handle:
        handle.write(b'%PDF-1.4\n')
        offsets = [0]
        for number, obj in enumerate(objects, 1):
            offsets.append(handle.tell())
            handle.write(f'{number} 0 obj\n'.encode() + obj + b'\nendobj\n')
        xref = handle.tell()
        handle.write(f'xref\n0 {len(objects) + 1}\n0000000000 65535 f \n'.encode())
        for offset in offsets[1:]:
            handle.write(f'{offset:010d} 00000 n \n'.encode())
        handle.write(f'trailer\n<< /Size {len(objects) + 1} /Root {len(objects)} 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode())


def section(lines: list[str], heading: str, items: list[str]) -> None:
    lines.extend([heading, '-' * min(91, max(20, len(heading)))])
    for item in items:
        lines.extend(wrap(f'* {item}'))
    lines.append('')


page1 = ['YenkasaBusinessSuite - School Management Feedback Integration']
section(page1, 'Scope and non-negotiable boundary', [
    'School Management keeps its own UI and navigation. Do not reuse or import the manufacturing/business FeedbackPage.tsx into the school UI.',
    'Do not edit, move, delete or redesign anything inside SchoolManagementSystem/ for this integration.',
    'Share only YenkasaTelemetrySDK, the central registration/feedback API, secure installation credentials, the durable offline queue and privacy rules.',
])
section(page1, 'Current shared backend behavior', [
    'Company setup calls the shared registration helper after the existing company transaction commits.',
    'School profile completion calls the same helper after the existing school profile transaction commits.',
    'The calls are non-blocking. If the Developer Console is unavailable, school setup still succeeds and telemetry remains queued locally.',
    'School setup does not assume branch creation. Branch is optional for enrollment and remains null until a valid association exists.',
    'Device activation and role authorization remain unchanged; telemetry never bypasses them.',
])
section(page1, 'Data flow', [
    'School setup -> local SQLite company/profile -> stable installation UUID -> SDK -> durable outbox -> central API -> Developer Console.',
    'The Developer Console never connects directly to the school database.',
])
section(page1, 'Central API contract', [
    'POST /v1/enrollment: create/find central company and installation; branch is optional.',
    'POST /v1/telemetry: heartbeat, installation metadata and future registration events.',
    'POST /v1/feedback: submit or read feedback using the installation credential and user-scoped authorization.',
])

page2 = ['School UI handoff and validation requirements']
section(page2, 'School-specific UI requirements', [
    'Use the existing school visual language, layout, navigation and responsive behavior.',
    'Provide the school team own Feedback/Support entry point wherever the school UI places support tools.',
    'Capture category, subject, description, optional screenshot and steps to reproduce.',
    'Show read-only school name, company ID, signed-in user/role, installation UUID, device, operating system and app version.',
    'Provide a school-specific My Feedback/conversation view if that is part of the school design; use the shared SDK/API rather than a second backend.',
    'Never display or transmit internal developer notes, credentials, tokens, payment data, complete databases, raw MAC addresses or local IP addresses.',
])
section(page2, 'Offline and synchronization', [
    'Save reports locally first and assign a permanent report UUID.',
    'Queue reports in the existing SDK outbox; internet access must not be required to finish school work.',
    'Retry with exponential backoff and idempotency. A lost response must not create duplicates.',
    'After reconnection, flush the queue and show the central report reference and synchronization state.',
    'Read responses and status changes only for the authorized reporting user or support account.',
])
section(page2, 'Acceptance checklist', [
    'SCH-01: School UI is separate from BusinessSuite UI; provide screenshot and route/source evidence.',
    'SCH-02: New school/company setup queues central enrollment; show local outbox and central company/installation records.',
    'SCH-03: School setup succeeds while central service is offline; show saved school record and pending queue row.',
    'SCH-04: Reconnection flushes enrollment without duplicates across repeated launches.',
    'SCH-05: Feedback contains correct school, user, device and application metadata snapshot.',
    'SCH-06: Cross-user and cross-company report reads are rejected.',
    'SCH-07: Private attachments enforce image type and size limits.',
    'SCH-08: Queue survives restart and lost responses remain idempotent.',
    'SCH-09: Actual school packaged build is tested on each available OS.',
])
section(page2, 'Current handoff status', [
    'Central registration API is deployed with rate limiting, idempotency checks, private attachment storage and heartbeat metadata updates.',
    'BusinessSuite shared service contains non-blocking company and school-profile enrollment hooks.',
    'School-specific UI remains a separate implementation responsibility.',
    'The BusinessSuite packaged build has an existing SchoolSetupPage import blocker. This document does not authorize changing the school-management folder to hide that blocker.',
])

page3 = ['Shared SDK integration guide for every BusinessSuite module']
section(page3, 'Required coverage across BusinessSuite', [
    'Every BusinessSuite industry/module must provide its own feedback and report/support page using its own UI: School Management, Block Factory Manufacturing, Agriculture and Farming, Welding and Metal Fabrication, and Beverage and Water Manufacturing.',
    'Each page must feed the same Developer Console Feedback & Reports system through YenkasaTelemetrySDK. Do not create one feedback backend per industry.',
    'A module-specific page may use different labels, layout and workflows, but it must send the common category, subject, description, metadata snapshot, attachments and conversation events.',
    'The page must be available to authorized authenticated users of that module without granting access to restricted business operations.',
])
section(page3, 'SDK package and configuration', [
    'Use the versioned YenkasaTelemetrySDK Python package for FastAPI/local-service integrations. Do not copy the SDK into an industry folder.',
    'Configure TelemetryConfig with api_base_url, application_key, application_version, queue_path, enrollment_token for first enrollment, request timeout and telemetry_enabled.',
    'Use a separate durable SQLite queue path per installed application. Never use the business database password or a Supabase service-role key.',
    'Use a stable application_key such as yenkasa-business-suite, plus the current version and the selected business/industry profile in company metadata.',
])
section(page3, 'SDK identity models', [
    'CompanyIdentity: source_company_id, company_name, country, industry and optional authorized contact email.',
    'BranchIdentity: source_branch_id, branch_code, branch_name and location. Branch is optional for school setups that do not use branch creation.',
    'InstallationIdentity: permanent installation_id, platform, OS/version, architecture, hostname, company_id, optional branch_id and activation status.',
    'FeedbackEvent: title, description, category, severity, reporting user ID/name/role, application module, application version, installation ID and sanitized device metadata.',
])
section(page3, 'Integration sequence', [
    'After company or school setup commits locally, call client.enroll(company, branch_or_none, installation) once when no installation credential exists.',
    'After enrollment, call client.send_heartbeat(installation) on startup and at the configured interval. The SDK stores the installation credential securely.',
    'On the module feedback page, call client.submit_feedback(FeedbackEvent(...)); save/queue locally before attempting network delivery.',
    'For an approved screenshot, call client.upload_feedback_attachment(FeedbackAttachment(...)) using PNG, JPEG or WebP and a maximum of 5 MB.',
    'Call client.flush_pending_events() when online and after connectivity returns. It is safe to retry because event IDs are idempotent.',
    'For the My Feedback/conversation view, call client.fetch_feedback(reporting_user_id), client.reply_to_feedback(message) and client.acknowledge_response(message_id, recipient_id).',
])
section(page3, 'Minimal integration example', [
    'client = TelemetryClient(TelemetryConfig(api_base_url=API_URL, application_key=APP_KEY, application_version=VERSION, queue_path=OUTBOX_PATH, enrollment_token=ENROLLMENT_TOKEN))',
    'if not client.installation_key: client.enroll(company_identity, branch_identity_or_none, installation_identity)',
    'event_id = client.submit_feedback(FeedbackEvent(title=subject, description=description, category=category, reporting_user_id=user_id, reporting_user_role=role, installation_id=installation_id, application_module=module, application_version=VERSION, device_metadata=safe_snapshot))',
    'client.flush_pending_events()  # network failure leaves the event in the durable queue',
])
section(page3, 'Security and privacy rules', [
    'The central API derives company, branch and installation scope from the installation credential. Never trust arbitrary company or user IDs from the renderer.',
    'Customer applications must not connect directly to central PostgreSQL/Supabase tables and must never ship service-role credentials.',
    'Never send passwords, database URLs, authentication tokens, payment credentials, complete customer databases, raw MAC addresses, local IP addresses or unredacted sensitive logs.',
    'The Developer Console uses database-side authorization. Customer readback is restricted to the reporting user or explicitly authorized support account.',
])
section(page3, 'Integration completion evidence', [
    'For each module, provide a screenshot of its own feedback page, source/API files, local queue evidence, successful central report evidence, offline/reconnect evidence and duplicate-prevention evidence.',
    'Test at least one report from each BusinessSuite industry and confirm application, company, user, installation and module metadata in the Developer Console.',
    'Record unexecuted Windows/macOS/package/cloud tests as pending. Do not claim synchronization from a UI button or a queued event alone.',
])

make_pdf(PDF, [page1, page2, page3])
print(PDF)
