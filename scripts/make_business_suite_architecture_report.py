from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPORTS = ROOT / 'Validation Reports'
PDF = REPORTS / 'YenkasaBusinessSuite_Architecture_Validation.pdf'


def esc(value: str) -> str:
    return value.encode('ascii', 'ignore').decode().replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')


def wrap(value: str, width: int = 96):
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


sections = [
    ('Reconciliation', [
        'Fetched origin/master and reviewed the Windows-era commits from 0b52d54 through 80a49b9.',
        'Fast-forwarded YenkasaBuildersStock from 725d550 to 80a49b9. Preserved device activation enforcement, Windows CI packaging fixes, linked material-release history, pending-release defaults and branch-session/logout corrections.',
        'Corrected two portability defects during reconciliation: removed a malformed duplicate Supabase username from .env.example and replaced a hardcoded developer Python path in the Windows workflow with PATH-based python.',
    ]),
    ('Validation', [
        'YenkasaBuildersStock backend regression suite: 28 passed.',
        'Electron renderer lint: passed.',
        'Electron renderer build: passed on macOS.',
        'Electron renderer test: 1 passed.',
        'Windows packaging was not executed on this macOS host; the reconciled workflow targets a self-hosted Windows X64 runner and must be run there before a Windows release is declared.',
    ]),
    ('BusinessSuite initialization', [
        'Cloned https://github.com/FerochiDenarius/YenkasaBusinessSuite.git; repository was empty and retained its own remote.',
        'Initialized the new repository from the reconciled source archive at 80a49b9, without copying Git metadata, local databases, credentials, customer records or untracked installer scratch files.',
        'Updated application name, package name, Electron appId, product name, artifact name, author metadata, README and source/documentation branding to YenkasaBusinessSuite.',
        'No industry-specific UI or production module was implemented in this phase.',
    ]),
    ('Reusable architecture', [
        'Company industry_profile and module registry select terminology, navigation, dashboards and workflows without forking the platform.',
        'A generic manufacturing engine will use versioned recipes, raw-material components, production batches, inputs, outputs, quality checks, wastage, costing and traceability lots.',
        'Block Factory Manufacturing is the first implementation priority. Agriculture/Farming, Welding/Metal Fabrication and Beverage/Water Manufacturing are supported as later profiles.',
    ]),
    ('Beverage and Water accommodation', [
        'The later Beverage/Water profile explicitly accommodates sachet water, bottled water, fruit juice, soft drinks and other packaged beverages.',
        'Planned profile configuration includes water treatment and filtration, packaging materials, batch/expiry, quality control, production costing, finished goods, wastage, wholesale/retail sales, distribution and profitability reports.',
    ]),
    ('Required schema and next steps', [
        'Add company-scoped industry_profiles, industry_modules, product_families, production_units, recipes, recipe_components, production_batches, production_inputs, production_outputs, quality_checks, production_wastage, production_cost_allocations, traceability_lots and delivery_orders.',
        'Implement the generic manufacturing state machine and inventory-ledger integration before building Block Factory screens.',
        'Approval is required before industry-specific UI work begins. Central PostgreSQL synchronization and Windows packaged validation remain follow-up work.',
    ]),
]

objects = [b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
pages = []
for title, items in sections:
    lines = [title, 'YenkasaBusinessSuite | Reconciliation and architecture report | 26 November 2026', '']
    for item in items:
        lines.extend(wrap(item))
        lines.append('')
    stream = ['BT', '/F1 16 Tf', '36 806 Td', f'({esc(lines[0])}) Tj', '/F1 9 Tf', '0 -18 Td']
    for line in lines[1:]:
        stream.extend([f'({esc(line)}) Tj', '0 -13 Td'])
    data = '\n'.join(stream + ['ET']).encode()
    objects.append(f'<< /Length {len(data)} /Resources << /Font << /F1 1 0 R >> >> >>\nstream\n'.encode() + data + b'\nendstream')
    pages.append(len(objects))

pages_root = len(objects) + 1 + len(pages)
for _ in pages:
    pass
page_refs = []
for content_ref in pages:
    objects.append(f'<< /Type /Page /Parent {pages_root} 0 R /MediaBox [0 0 595 842] /Contents {content_ref} 0 R >>'.encode())
    page_refs.append(len(objects))
objects.append(f'<< /Type /Pages /Kids [{" ".join(f"{ref} 0 R" for ref in page_refs)}] /Count {len(page_refs)} >>'.encode())
objects.append(f'<< /Type /Catalog /Pages {len(objects)} 0 R >>'.encode())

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
