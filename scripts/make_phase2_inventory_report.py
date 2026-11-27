"""Create Phase 2 inventory validation reports without external report tooling."""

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
    pages = []
    lines = [title, 'YenkasaBusinessSuite | Phase 2 Inventory Restructuring | Validation: 27 November 2026', '']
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
    content = len(objects) + 1
    objects.append(f'<< /Length {len(data)} /Resources << /Font << /F1 1 0 R >> >> >>\nstream\n'.encode() + data + b'\nendstream')
    pages.append(content)
    page_root = len(objects) + len(pages) + 1
    page_refs = []
    for content_ref in pages:
        page_refs.append(len(objects) + 1)
        objects.append(f'<< /Type /Page /Parent {page_root} 0 R /MediaBox [0 0 595 842] /Contents {content_ref} 0 R >>'.encode())
    objects.append(f'<< /Type /Pages /Kids [{" ".join(f"{ref} 0 R" for ref in page_refs)}] /Count {len(page_refs)} >>'.encode())
    objects.append(f'<< /Type /Catalog /Pages {page_root} 0 R >>'.encode())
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


common = [
    'The original YenkasaBuildersStock project was not modified by this Phase 2 work. BusinessSuite remains at /Users/kofibright/Desktop/YenkasaBusinessSuite with its own GitHub remote.',
    'Scope completed: generic inventory classifications, persistent item metadata, product editing/deactivation, explicit unit/category configurations, overview data, stock movements, outbox records and purchasing movement integration.',
    'Inventory classes are RAW_MATERIAL, WORK_IN_PROGRESS and FINISHED_GOOD. Sales and material release queries accept FINISHED_GOOD only; raw materials and WIP are not ordinary sellable stock.',
]

reports = {
    'Phase2_Inventory_Overview_Validation.pdf': ('Phase 2 — Inventory Overview Validation', common + [
        'Overview uses separate raw-material and finished-goods stock values and does not combine incompatible units. It displays low-stock materials, WIP quantities, available finished-goods count, reserved quantity and recent movements.',
        'API endpoint: GET /api/inventory/overview. Company and branch scope is enforced through the authenticated actor.',
        'Status: PASS in backend integration tests; packaged Electron live visual validation remains pending in this managed macOS session because Electron aborted before opening a window.',
    ]),
    'Phase2_Raw_Materials_Validation.pdf': ('Phase 2 — Raw Materials Validation', common + [
        'Raw-material records support material name, SKU, category, unit, quantity, purchase cost, reorder level, supplier and status. Add, edit, view, search, adjust and deactivate actions are wired to the local API.',
        'Purchase receiving updates stock cost and creates a PURCHASE_RECEIVING movement in the same transaction. Negative balances are rejected.',
        'Status: PASS in API tests and desktop build/lint checks. Live packaged UI screenshot evidence is pending.',
    ]),
    'Phase2_Finished_Goods_Validation.pdf': ('Phase 2 — Finished Goods Validation', common + [
        'Finished goods reuse the existing product catalogue and add dimensions, block type, purchase cost, reserved stock, reorder level and opening-stock support without hardcoding block products.',
        'Finished goods remain available to the existing sales workflow. The phase test generated an invoice for a finished-good record successfully.',
        'Status: PASS in API tests. Manufacturing production and approval workflows are intentionally deferred to Phase 3/4.',
    ]),
    'Phase2_Work_In_Progress_Validation.pdf': ('Phase 2 — Work in Progress Validation', common + [
        'WIP records support production batch reference, product, quantity, production date, processing stage, expected completion date, damaged quantity and status fields.',
        'The WIP screen is read-only for ordinary sales and explicitly states that production will populate it in Phase 3. WIP sales attempts are rejected by backend catalogue filtering.',
        'Status: PASS in API tests; curing, inspection and approval workflows are not implemented in this phase.',
    ]),
}
for filename, (title, entries) in reports.items():
    make_pdf(REPORTS / filename, title, [('Implementation and evidence', entries)])

make_pdf(REPORTS / 'Phase2_Inventory_Restructuring_Validation.pdf', 'Phase 2 — Inventory Restructuring Consolidated Validation', [
    ('Scope and architecture', common + [
        'Existing product_catalog_items was extended instead of creating a parallel product system. A generic stock_movements ledger and inventory_configurations table were added for all future industries.',
        'Local SQLite startup migrations are non-destructive. Alembic migration 0006 creates the missing legacy catalogue table when required, adds inventory columns and creates the movement/configuration tables. The earlier SQLite-incompatible logo migration was corrected to batch mode.',
        'Central PostgreSQL migration 0004 adds the same reusable metadata and configuration structures. It was syntax-checked; execution against the customer Supabase project was not claimed.',
    ]),
    ('Backend and permission validation', [
        '30/30 Python local API tests passed. New Phase 2 test covers raw-material, WIP and finished-good creation, class filtering, purchase receiving, movement balances, negative-stock rejection, non-sellable stock rejection and explicit Truckload conversion configuration.',
        'Backend permissions use inventory, stock_adjustments, stock_movements_view, categories_units_manage and existing branch/company actor checks. Direct unauthorized stock mutation remains rejected by the API.',
        'Outbox records are created for product creation/update, inventory configurations, purchase records and stock movements with idempotency keys. Automatic cloud delivery remains intentionally pending.',
    ]),
    ('Desktop validation', [
        'Electron renderer lint passed. Renderer build passed. Renderer test passed: 1 test. The inventory module is wired through a compact secondary-tab layout inside Inventory; the sidebar is not expanded.',
        'A macOS BusinessSuite DMG was built at apps/desktop/release/YenkasaBusinessSuite-0.1.0.dmg. The local FastAPI backend was bundled with PyInstaller into the installer resources.',
        'Electron live smoke was attempted against an isolated temporary data directory, but Electron aborted before rendering in this managed session. No live packaged UI pass is claimed from that attempt.',
    ]),
    ('Outstanding validation and next gate', [
        'Windows packaged installation and Windows inventory validation remain pending and require a Windows machine/CI runner.',
        'Central PostgreSQL migration execution and SQLite-to-PostgreSQL synchronization remain pending; Phase 2 only prepares the outbox boundary and does not claim cloud delivery.',
        'Phase 3 manufacturing production, formulas, curing, quality approval and costing were not started. This report is the Phase 2 stopping checkpoint.',
    ]),
])
print(f'Created {len(reports) + 1} Phase 2 reports in {REPORTS}')
