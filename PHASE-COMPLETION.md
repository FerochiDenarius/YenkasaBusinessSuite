# Beverage Manufacturing integration

The development branches below are the integration baseline. Run acceptance in phase order. Physical-device checks use clean profiles and approved test credentials.

| Repository | Development branch | Starting revision |
| --- | --- | --- |
| YenkasaBusinessSuite | `dev/microservice-host-v0.1.1` | `afcb67890090378536a3a2668d8f25e2b05315ad` |
| BeverageManufacturing | `dev/backend` | `b638a094fbdaa771414d42f9b8034078da64c51b` |
| YenkasaUpdateServer | `dev/beverage-runtime-manifest` | `856c235510d8f9af8e4969b9159764e7469d8a5b` |
| YenkasaControlCenter | `dev/beverage-licensing` | `7e75d8f047583953bc11bcdebe3975913782a2f2` |

## Phase 1 — Runtime and authentication

| Task | Acceptance | Status |
| --- | --- | --- |
| T4 | Deterministic frontend build, Python 3.12 native runtime, signed manifests, compatible archives, discovery, installation, activation and service communication | Automated acceptance passed on Windows x64, macOS Intel and macOS Apple Silicon. An ephemeral Ed25519 key was used for the isolated feed. The packaged runtime delivered a production outbox event to the inventory worker's inbox. |
| T5 | Real Suite owner and staff login, device gating, role permissions, expiry, revocation, workspace/branch/company isolation, and rejection of unauthorized or malformed requests | Automated acceptance passed locally and on all three native runners. The real Suite authority denied operational login while enrollment was pending, then issued sessions against a provisioned record in the disposable test database. |
| T6 | Workspace switching, failure recovery, process shutdown and restart, backup and restore, preserved configurations, School and Builders Stock regression checks, and platform compatibility | Automated acceptance passed. Workspace fixtures preserved configuration and DB state through switches. The worker recovered from failed replacement startup. A new restore retained its outbox record. Real local APIs persisted a School profile and Builders Stock inventory across independent restarts. |

### Baseline workflow evidence

- Beverage `4e9d248` installed dependencies with `npm install` because the lockfile was absent. All three jobs failed on unused imports and the ES2020-incompatible `String.replaceAll`. `935f07f` fixed the compiler errors, and `b638a09` passed on Windows x64, macOS Intel, and macOS Apple Silicon. [Failure logs](https://github.com/FerochiDenarius/BeverageManufacturing/actions/runs/48672537822) · [Passing baseline](https://github.com/FerochiDenarius/BeverageManufacturing/actions/runs/48675732897)
- Suite host and platform CI passed on `afcb678`. [Host validation](https://github.com/FerochiDenarius/YenkasaBusinessSuite/actions/runs/48676116751) · [Suite CI](https://github.com/FerochiDenarius/YenkasaBusinessSuite/actions/runs/48676116648)
- Update Server tests passed on `856c235`. The signed Update Server identifier is `water-drinks-manufacturing`. The archive directory is `drinks-manufacturing`. [Update Server validation](https://github.com/FerochiDenarius/YenkasaUpdateServer/actions/runs/48671962875)

### Current validation

- Beverage `37860d1d90690926b59375eae6c349f2f3810844` commits the npm lockfile, uses `npm ci`, and verifies packaged outbox delivery on Windows x64, macOS Intel, and macOS Apple Silicon. [Beverage native build](https://github.com/FerochiDenarius/BeverageManufacturing/actions/runs/48743565598)
- Suite `61c71cb627a738193576b2a609b65823dec90508` verifies signed Beverage discovery, archive installation and binary startup in native CI. The archive and runtime digest are generated from the pinned Beverage revision. [Suite host validation](https://github.com/FerochiDenarius/YenkasaBusinessSuite/actions/runs/48743978612)
- The Python 3.12 authentication run passed 14 tests locally, including real Suite and packaged gateway scope checks. The disposable fixture contains no staging or customer data.
- Beverage `35be77f0df21e441e5537b4c56b24e44e6edefd2` keeps a failed worker eligible for bounded recovery and verifies the restored outbox record. All 32 backend tests and the frozen executable smoke test passed locally.
- Suite `458adc53c0a18d21c377180937d03434145f2f58` applies the Beverage permission scope, retains process ownership through a failed startup, and runs real authority acceptance against the packaged gateway on each native platform. The local Suite desktop and API runs passed 115 and 90 tests respectively. Both GitHub workflows passed, including the final signed installation, startup and authority checks for Windows x64, macOS Intel, and macOS Apple Silicon. [Suite host validation and native artifacts](https://github.com/FerochiDenarius/YenkasaBusinessSuite/actions/runs/48745029345) · [Suite CI](https://github.com/FerochiDenarius/YenkasaBusinessSuite/actions/runs/48745029282)
- Beverage `35be77f` passed both backend and native build workflows. [Native matrix](https://github.com/FerochiDenarius/BeverageManufacturing/actions/runs/48744666563) · [Backend foundation](https://github.com/FerochiDenarius/BeverageManufacturing/actions/runs/48744666501)

Phase 1 automated acceptance is complete. Physical installation, live Developer Console enrollment, operating-system signing, and commercial staging verification remain manual checks.

## Phase 2 — Suite services and domain workflows

Implementation is in progress. Beverage setup uses the Suite bridge for organization, owner, branches, roles and device activation. The new subscription check uses an existing authenticated, activated owner session and reads the bound Control Center device entitlement over HTTPS. It handles denial, malformed responses and expired entitlement without marking setup complete. The existing plans route returns the authority's catalog. Payment history, quotations and evidence still need supported endpoints and approval of commercial plans.

Control Center migration `0003_beverage_product.sql` reserves the Beverage product as inactive. The entitlement query requires an active device, an active branch with the same company, a verified company, an active product and plan, and a matching credential hash. It compares trial, grace, and paid-period expiry against server time. Upstream `a303e64c90e6df13a440149f98b342d33842f274` adds issuance through verified Developer Console identity and an approved `verified_installation_bindings` row. The credential exchange must be available in an authorized environment before end-to-end enrollment can be verified.

The Suite authority expects `YENKASA_CONTROL_CENTER_URL` to be the approved HTTPS origin. Supply `YENKASA_BEVERAGE_LICENSE_BINDING` through a secure runtime configuration after an approved exchange. Its fields are `workspaceId`, `installationId`, and `localBranchId` from the Suite workspace, and `deviceId`, `companyId`, `branchId`, and `credential` from the verified Control Center device and approved mapping. The Beverage owner receives status, plan code, expiry and the authorized local branch selector. A signed offline licensing policy is still needed for operational access across disconnected restarts.

The Stock Workspace uses the real catalog paths for products, raw materials, inventory adjustments and movement history. The gateway verifies the Suite account, permission, active device and current Control Center entitlement. Requests are limited to the licensed branch. The Python integration test exercises the packaged gateway and real Suite authority with a controlled entitlement response. Chromium checks verified the renderer's success, error and sign-out paths with scoped fixtures. The stocked item, movement and event are persisted together. The runtime tests verify isolation, duplicate adjustment replay and restart persistence.

Beverage `3c1319fa9738a585c6a143774948e0570646353f` introduced the inventory worker migration and subscription review. `cc576144bb84ca438643bbafa4ea2b36c53704a8` connects the stock workspace to the licensed authority. The locked-runtime workflow on the first revision passed in all three target environments. [Beverage validation](https://github.com/FerochiDenarius/BeverageManufacturing/actions/runs/48747815492)

Control Center's parallel branch update `f771b5020094d1dc616c02380283e163bbb7a4c1` fixes the required `devices.last_seen_at` field and the credential exchange harness. The earlier exchange test failed when legacy Miniflare options were supplied to its current constructor. The worker uses migrated local SQL in the passing run. [Original failure](https://github.com/FerochiDenarius/YenkasaControlCenter/actions/runs/48745814109) · [Passing entitlement validation](https://github.com/FerochiDenarius/YenkasaControlCenter/actions/runs/48747537580)

Production and quality, purchasing, sales and invoices, cashier payments, distribution, customers, suppliers, expenses, reporting, staff management, and cloud synchronization remain open. The stock outbox provides local persistence. Cloud PostgreSQL delivery and reconciliation still need their own acceptance evidence.

## Phase 3 — Packaging and distribution

Acceptance is pending Phase 2. The Suite desktop package currently reports `0.1.15`, and the Beverage package reports `0.1.0`. Resolve the intended independent core `0.1.1` and School `0.1.15` namespaces before changing advertised versions, minimum-core metadata, or updater behavior. Preserve existing update ordering and database/configuration files in upgrade and rollback tests.

## Remaining manual validation

- Install an approved, signed trial package on Windows x64 and both supported macOS architectures with stock operating-system security. Verify desktop startup, switching, restart, and recovery in clean test profiles.
- Run real Developer Console enrollment and Control Center entitlement checks with provisioned staging credentials when the staged service and test feed are available. Keep signing and device credentials in approved stores.

## Reproduce the checks

Use the development branches listed above, or the exact revisions recorded under current validation. Keep the branches' current product versions.

1. Run `npm ci` and `npm run build` in Beverage Manufacturing. In `backend/`, install `requirements.txt` and `pyinstaller==6.11.1` in a Python 3.12 virtual environment. Run `python -m pytest -q` and `python -m PyInstaller --noconfirm runtime_entry.spec`. Run `python tests/packaged_smoke.py dist/runtime`, using `dist/runtime.exe` on Windows.
2. Run `npm ci`, `npm run test:desktop` and `npm run build:desktop` in Business Suite. Run `python -m pip install -r services/local-api/requirements.txt` and `python -m pytest tests/python` from the Suite root. In a separate invocation from `services/local-api/`, run `python -m pytest tests/test_industry_sessions.py tests/test_industry_identity.py tests/test_beverage_authority_integration.py`. Set `BEVERAGE_RUNTIME_PATH` to the absolute path of the built executable to exercise the native gateway as well.
3. Download the three `beverage-package-*` artifacts from the successful Suite host validation run. The archive builder command from the Suite root is `node scripts/build_industry_package.mjs BEVERAGE_WATER_MANUFACTURING <output-dir> <beverage-dist-dir> <runtime-file> <platform> <arch>`. Use `win32 x64`, `darwin x64`, or `darwin arm64` with the matching executable. Run Update Server `npm test` to verify the signed manifest protocol.
4. For a future private distribution test, have the approved signer use the configured Update Server Ed25519 key. Bind the platform and architecture, minimum core, full archive size and SHA-256, and `backendRuntime` descriptor into the canonical manifest. Sign the native executable and complete platform notarization where required before computing its digest and assembling the archive. The CI archive artifacts use an ephemeral signature during testing and require the authorized signing workflow for distribution. Keep the release on an isolated test feed until commercial and release approval.
5. On a physical test device, open a clean Suite profile using `--clean-install-test-dir=<new-empty-directory>`. Run discovery, install, owner and staff sign-in, restart, and a School → Beverage → Builders → School switch. Confirm each workspace retains its original data and config. Verify a restored test snapshot in a new directory and verify the original workspace remains readable. Record the device platform, architecture and test evidence without including private credentials.
