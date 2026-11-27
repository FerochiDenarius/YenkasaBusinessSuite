"""Create concise Phase 3 validation PDFs from executed test evidence."""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPORTS = ROOT / 'Validation Reports'
REPORTS.mkdir(exist_ok=True)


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


def make_pdf(path: Path, title: str, sections: list[tuple[str, list[str]]]):
    objects = [b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    lines = [title, 'YenkasaBusinessSuite | Phase 3 Shared Manufacturing Engine | Validation: 27 November 2026', '']
    for heading, entries in sections:
        lines.extend([heading, '-' * min(96, max(20, len(heading)))])
        for entry in entries:
            lines.extend(wrap(entry))
        lines.append('')
    stream = ['BT', '/F1 16 Tf', '36 806 Td', f'({esc(lines[0])}) Tj', '/F1 8 Tf', '0 -18 Td']
    for line in lines[1:]:
        stream.extend([f'({esc(line)}) Tj', '0 -11 Td'])
    stream.append('ET')
    data = '\n'.join(stream).encode()
    objects.append(f'<< /Length {len(data)} /Resources << /Font << /F1 1 0 R >> >> >>\nstream\n'.encode() + data + b'\nendstream')
    content_ref = 2
    page_ref = 3
    pages_ref = 4
    objects.append(f'<< /Type /Page /Parent {pages_ref} 0 R /MediaBox [0 0 595 842] /Contents {content_ref} 0 R >>'.encode())
    objects.append(f'<< /Type /Pages /Kids [{page_ref} 0 R] /Count 1 >>'.encode())
    objects.append(f'<< /Type /Catalog /Pages {pages_ref} 0 R >>'.encode())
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
        handle.write(f'trailer\n<< /Size {len(objects) + 1} /Root 4 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode())


common = [
    'Phase 2 was preflighted from accepted commit 8e689eb. The BusinessSuite repository was clean and synchronized before Phase 3 changes; the original YenkasaBuildersStock repository was not modified.',
    'Phase 3 implementation commit: 0672f75. The implementation was pushed to the YenkasaBusinessSuite main branch before this report update.',
    'The engine reuses product_catalog_items, inventory classifications, stock_movements, inventory_configurations and the existing sync_outbox boundary. No parallel catalogue or stock ledger was introduced.',
    'Local SQLite migration 0007 was executed successfully against an isolated database. Cloud migration 0005 was syntax-checked only; execution against Supabase and live cloud delivery remain outstanding.',
]

reports = {
    'Phase3_Production_Formulas_Validation.pdf': ('Phase 3 — Production Formulas Validation', common + [
        'Implemented generic, versioned formulas with active/inactive status, formula references, finished-good output links, raw-material items, units, explicit conversions and unit-cost snapshots.',
        'Create, edit, duplicate and new-version endpoints are permission protected. Referenced historical versions cannot be edited; a new version is required.',
        'Executed evidence: Phase 3 integration test created a formula using two raw materials and rejected unauthorized Sales Officer formula creation. PASS.',
    ]),
    'Phase3_Production_Dashboard_Validation.pdf': ('Phase 3 — Production Dashboard Validation', common + [
        'Replaced the Production placeholder with a compact dashboard showing today output, active/draft/completed batches, rejected output, output by product and recent activity.',
        'Production, Production Formulas and Production History are rendered through one reusable ProductionPage and are filtered by authenticated company, branch and permission context.',
        'Renderer build and lint passed. Live packaged UI screenshot evidence remains pending because this managed session has no reliable visual Electron smoke capture.',
    ]),
    'Phase3_Production_Batch_Validation.pdf': ('Phase 3 — Production Batch Validation', common + [
        'Implemented draft batch creation, explicit IN_PRODUCTION start, atomic confirmation, material usage snapshots, output and wastage records, WIP catalogue records, audit records and outbox events.',
        'Executed fixture: cement 100 to 90 bags, sand 20 to 18 cubic metres, actual output 390, rejected 10, usable WIP 380, sellable finished-good increase zero. Repeated confirmation did not change balances. PASS.',
        'Insufficient stock, invalid quantities, WIP sale attempts, historical formula edits, unauthorized formula creation and reversal were exercised. PASS.',
    ]),
    'Phase3_Production_History_Validation.pdf': ('Phase 3 — Production History and Preview Validation', common + [
        'Implemented searchable batch history with status, output and date filters plus a read-only preview containing formula, planned/actual consumption, cost snapshots, output, wastage, WIP and timestamps.',
        'Authorized reversal restores material balances, compensates WIP movements, preserves the original batch and records reason/audit/outbox metadata. Dependent WIP quantities block unsafe reversal.',
        'The later curing, quality approval and manufacturing-cost modules remain intentionally deferred to Phases 4 and 5.',
    ]),
}
for filename, (title, entries) in reports.items():
    make_pdf(REPORTS / filename, title, [('Implementation and evidence', entries)])

make_pdf(REPORTS / 'Phase3_Manufacturing_Engine_Validation.pdf', 'Phase 3 — Shared Manufacturing Engine Consolidated Validation', [
    ('Validation summary', common + [
        '31/31 Python backend tests passed, including the full 30-test regression suite plus the Phase 3 manufacturing fixture. Renderer build, standalone lint, renderer test and Python compilation passed.',
        'The Phase 3 fixture validates atomic material consumption and WIP output, idempotent confirmation, non-sellable WIP, historical formula protection, reversal and unauthorized access.',
        'No cloud synchronization success is claimed. Outbox records are created with idempotency keys and dependency references for the future synchronization worker.',
    ]),
    ('Files and database changes', [
        'Backend: services/local-api/app/main.py. Frontend: apps/desktop/src/renderer/ProductionPage.tsx, Dashboard.tsx, api.ts and styles.css. Contracts: packages/contracts/src/index.ts.',
        'Migrations: services/local-api/alembic/versions/0007_manufacturing_engine.py and services/cloud-api/alembic/versions/0005_manufacturing_engine.py.',
        'Tables: production_formulas, production_formula_items, production_batches, production_material_usage, production_outputs and production_wastage.',
    ]),
    ('Outstanding items and next gate', [
        'Windows packaged validation, Supabase migration execution, real cloud synchronization and live Electron visual smoke evidence remain outstanding.',
        'Phase 4 curing and quality control, Phase 5 manufacturing costing and Phase 6 distribution are not started.',
        'This is the Phase 3 stopping checkpoint. Do not proceed to Phase 4 until this implementation is reviewed.',
    ]),
])
print(f'Created {len(reports) + 1} Phase 3 reports in {REPORTS}')
