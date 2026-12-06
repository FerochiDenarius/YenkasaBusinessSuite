# YenkasaBusinessSuite Modular Industry Architecture

Status: industry shell separation, School Profile setup, and the initial School Management Settings modules are implemented. School Management and Block Factory are separate industry experiences selected by a persisted organization profile. Other modules remain gated until their workflows are validated.

## Product model

YenkasaBusinessSuite is a core launcher and shared infrastructure host for independent industry applications. The launcher stores one immutable industry selection per organization and resolves the industry's local source package in development. School Management has its own application shell, login wording, sidebar, setup route and pages. Block Factory continues to use its existing manufacturing application and workflows. Shared authentication, SQLite, sync, licensing and device services do not define either industry's navigation or terminology.

The initial supported profiles are:

1. `BLOCK_FACTORY_MANUFACTURING` — existing manufacturing experience.
2. `SCHOOL_MANAGEMENT` — dedicated shell and School Profile setup are the current implementation focus.
3. `AGRICULTURE_FARMING_STOCK` — Coming Soon.
4. `BEVERAGE_WATER_MANUFACTURING` — Coming Soon.
5. `WELDING_METAL_FABRICATION` — planned.

School Management Settings provide an owner-only receipt template editor, Prospectus Management, Class Book Allocation and Appearance & Themes. Prospectus, allocation and receipt preferences are company-scoped school records stored locally and queued for synchronization; workspace theme preferences use the existing company profile settings.

## Reusable platform modules

- Organization, owner and staff identity with role-based permissions. Campus and branch concepts belong to the industry that needs them.
- Local SQLite operations, central PostgreSQL synchronization and an idempotent outbox.
- Product/catalogue, suppliers, customers, purchasing and branch inventory.
- Quotations, invoices, cashier payments, receipts, delivery notes and release slips.
- Shared owner identity and versioned document templates; industry packages own their document layouts and terminology.
- Audit logs, reports, device activation and offline session policy.

## Reusable manufacturing engine

Manufacturing is driven by configuration records rather than block-specific code:

- `product_families` and `production_units` define finished goods and units.
- `recipes` and `recipe_components` define raw-material formulas, expected yield and tolerances.
- `production_batches` track planned, in-progress, curing/holding, completed, rejected and cancelled stages.
- `production_inputs` record actual consumption and source stock movements.
- `production_outputs` record good output, damaged output, wastage and reserved output.
- `quality_checks` store checks, measurements, operator, result and approval.
- `production_cost_allocations` assign material, labour, overhead and wastage costs.
- Batch/lot records support traceability, expiry dates and recalls where the profile needs them.

The engine exposes profile configuration for formula fields, stages, quality checks, costing rules and output states. Stock, sales and release modules consume its outputs through the same inventory ledger used by purchased goods.

## Industry profiles

### Block Factory Manufacturing — first priority

Raw materials: cement, sand, quarry dust, water and configurable additions. Production profiles define block sizes/types, mix formulas, mould counts, curing stages, rejects, production cost and finished-goods availability. Outputs move through produced, curing, available, reserved, damaged and released states.

### Agriculture and Farming Stock Management — later

The same engine can represent seed/feed/material inputs, crop or livestock batches, harvest/production outputs, loss records, quality checks, storage lots and expiry/season dates.

### Welding and Metal Fabrication — later

The engine can represent steel/material inputs, job or work-order formulas, consumables, labour/overhead allocations, fabricated outputs, scrap, inspection checks and delivery status.

### Beverage and Water Manufacturing — later

The profile must accommodate sachet water, bottled water, fruit juices, soft drinks and other packaged beverages. Its configuration must cover water treatment and filtration records, raw and packaging materials, production planning, batch numbers, expiry dates, quality control, production costing, finished goods, damaged/wasted product, wholesale/retail sales, distribution and delivery, and production/profitability reports.

## Proposed schema additions

Add company-scoped configuration tables for `industry_profiles`, `industry_modules`, `product_families`, `production_units`, `recipes`, `recipe_components`, `production_batches`, `production_inputs`, `production_outputs`, `quality_checks`, `production_wastage`, `production_cost_allocations`, `traceability_lots` and `delivery_orders`. Every record carries `company_id`, and branch-operational records also carry `branch_id`, timestamps, stable IDs, version metadata and outbox status.

Existing sales, payment, inventory and release tables remain authoritative for their workflows. Manufacturing stock movements must use the same atomic inventory ledger and synchronization idempotency keys; no separate per-industry inventory database should be introduced.

## Recommended implementation phases

1. Add company industry profile and module registry, with migration/backfill that preserves current BuildersStock companies.
2. Implement generic manufacturing entities, formula validation, batch state machine and stock ledger integration.
3. Build Block Factory raw materials, recipes, production batches, curing, quality checks and finished-goods inventory.
4. Connect block outputs to existing quotations, invoices, cashier payments, release slips and reports.
5. Validate offline transactions, sync ordering, cost calculations, audit trails and multi-branch isolation.
6. Add the Agriculture, Welding and Beverage/Water profiles using configuration and profile adapters, not copied UI/business logic.

## Risks and decisions

- Production costing needs a documented accounting policy before profit reports are enabled.
- Formula changes require versioned recipes so historical batches remain reproducible.
- Beverage expiry and quality failures require a lot/recall policy before distribution is released.
- Multi-stage curing/holding must not make finished stock saleable before the profile says it is available.
- Cloud synchronization is a separate validation phase; this repository initialization does not claim central sync is configured.
