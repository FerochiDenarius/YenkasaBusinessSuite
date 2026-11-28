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

make_pdf(PDF, [page1, page2])
print(PDF)
