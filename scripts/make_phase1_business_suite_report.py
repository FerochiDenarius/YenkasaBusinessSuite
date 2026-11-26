from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
REPORTS = ROOT / 'Validation Reports'
PDF = REPORTS / 'Phase1_Business_Configuration_and_Application_Structure.pdf'


def esc(value: str) -> str:
    return value.encode('ascii', 'ignore').decode().replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')


def wrap(value: str, width: int = 94):
    words = value.encode('ascii', 'ignore').decode().split()
    lines, line = [], ''
    for word in words:
        if line and len(line) + len(word) + 1 > width:
            lines.append(line)
            line = word
        else:
            line = word if not line else f'{line} {word}'
    if line:
        lines.append(line)
    return lines


objects = [b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
pages = []


def text_page(title: str, items: list[str]):
    lines = [title, 'YenkasaBusinessSuite | Phase 1 validation | 26 November 2026', '']
    for item in items:
        lines.extend(wrap(item))
        lines.append('')
    stream = ['BT', '/F1 16 Tf', '36 806 Td', f'({esc(lines[0])}) Tj', '/F1 9 Tf', '0 -18 Td']
    for line in lines[1:]:
        stream.extend([f'({esc(line)}) Tj', '0 -13 Td'])
    data = '\n'.join(stream + ['ET']).encode()
    objects.append(f'<< /Length {len(data)} /Resources << /Font << /F1 1 0 R >> >> >>\nstream\n'.encode() + data + b'\nendstream')
    pages.append(len(objects))


def image_page(title: str, filename: str):
    source = REPORTS / filename
    converted = Path('/private/tmp') / f'phase1-{filename.replace(".png", ".jpg")}'
    subprocess.run(['sips', '-s', 'format', 'jpeg', str(source), '--out', str(converted)], check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    meta = subprocess.check_output(['sips', '-g', 'pixelWidth', '-g', 'pixelHeight', str(converted)], text=True)
    width, height = [int(value) for value in re.findall(r'pixel(?:Width|Height): (\d+)', meta)]
    raw = converted.read_bytes()
    image = len(objects) + 1
    objects.append(f'<< /Type /XObject /Subtype /Image /Width {width} /Height {height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length {len(raw)} >>\nstream\n'.encode() + raw + b'\nendstream')
    content = f'BT /F1 12 Tf 36 806 Td ({esc(title)}) Tj ET\nq\n523 0 0 330 36 430 cm\n/Im1 Do\nQ\n'.encode()
    objects.append(f'<< /Length {len(content)} /Resources << /Font << /F1 1 0 R >> /XObject << /Im1 {image} 0 R >> >> >>\nstream\n'.encode() + content + b'endstream')
    pages.append(len(objects))


text_page('Phase 1 — Business Configuration and Application Structure', [
    'Status: PASS for the implemented Phase 1 scope. No production, curing, costing or industry-specific transaction pages were implemented.',
    'Reconciliation baseline: YenkasaBuildersStock was fast-forwarded through Windows-era origin/master commits to c1bca8d. The separate BusinessSuite repository was initialized from reconciled commit 80a49b9 and baseline-pushed as 81d2485.',
    'The original YenkasaBuildersStock repository remains separate and was not rewritten by BusinessSuite work.',
])
text_page('Implemented changes', [
    'Company Setup now persists industryProfile on the company record. Existing SQLite databases receive a non-destructive industry_profile column with BLOCK_FACTORY_MANUFACTURING as the default.',
    'Business Information displays Block Factory Manufacturing as available and Agriculture/Farming, Welding/Metal Fabrication and Beverage/Water Manufacturing as Coming Soon.',
    'The branch role registry now includes Production Manager, Quality Control Officer and Dispatch Officer. Their role defaults and manufacturing permissions are enforced by the local API and exposed in Staff Accounts.',
    'The branch navigation adds the approved Manufacturing section. The current pages deliberately show an explicit coming-soon state until the corresponding production phases are implemented.',
    'Local and central Alembic migrations were added for industry_profile. The reusable manufacturing architecture is documented in docs/architecture/modular-industry-architecture.md.',
])
text_page('Validation results', [
    '29 Python local-API tests passed, including industry-profile persistence, unsupported-profile rejection, production-role creation, independent production-role login and permission assertions.',
    'Electron renderer lint passed. Electron renderer production build passed. Renderer test suite passed: 1 test.',
    'Live Electron smoke test passed against an isolated /private/tmp/yk-business-suite-phase1 data directory: Welcome screen rendered and Database Configuration navigation rendered.',
    'Screenshots in this report are from the isolated live Electron window. No production company records or customer databases were used.',
])
text_page('Explicitly pending', [
    'Windows packaged installer execution was not performed on this macOS host; the reconciled self-hosted Windows workflow must be run on Windows before a Windows release is declared.',
    'Central PostgreSQL synchronization was not claimed as passed in this Phase 1 report. Manufacturing outbox integration remains part of the later manufacturing validation phases.',
    'Production formulas, production batches, material consumption, curing, quality control, costing, finished-goods approval and block delivery are not implemented yet.',
])
image_page('Live evidence — BusinessSuite Welcome', 'Phase1_BusinessSuite_Welcome_Live.png')
image_page('Live evidence — Database Configuration', 'Phase1_BusinessSuite_Database_Live.png')

pages_root = len(objects) + len(pages) + 1
page_refs = []
for content_ref in pages:
    page_refs.append(len(objects) + 1)
    objects.append(f'<< /Type /Page /Parent {pages_root} 0 R /MediaBox [0 0 595 842] /Contents {content_ref} 0 R >>'.encode())
objects.append(f'<< /Type /Pages /Kids [{" ".join(f"{ref} 0 R" for ref in page_refs)}] /Count {len(page_refs)} >>'.encode())
objects.append(f'<< /Type /Catalog /Pages {pages_root} 0 R >>'.encode())

with PDF.open('wb') as handle:
    handle.write(b'%PDF-1.4\n')
    offsets = [0]
    for number, data in enumerate(objects, 1):
        offsets.append(handle.tell())
        handle.write(f'{number} 0 obj\n'.encode() + data + b'\nendobj\n')
    xref = handle.tell()
    handle.write(f'xref\n0 {len(objects) + 1}\n0000000000 65535 f \n'.encode())
    for offset in offsets[1:]:
        handle.write(f'{offset:010d} 00000 n \n'.encode())
    handle.write(f'trailer\n<< /Size {len(objects) + 1} /Root {len(objects)} 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode())

print(PDF)
