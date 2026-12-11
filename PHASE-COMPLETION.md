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
| T5 | Real Suite owner and staff login, device gating, role permissions, expiry, revocation, workspace/branch/company isolation, and rejection of unauthorized or malformed requests | Local real Suite authority plus packaged Beverage gateway passed. The test first verifies that pending device enrollment rejects operational login, then exercises issued sessions against a provisioned record in the disposable test database. Native results are pending. |
| T6 | Workspace switching, failure recovery, process shutdown and restart, backup and restore, preserved configurations, School and Builders Stock regression checks, and platform compatibility | Runtime recovery and preservation regressions are being validated. The tests operate on isolated fixture data and verify persistence after restart and backup restore. |

### Baseline workflow evidence

- Beverage `4e9d248` installed dependencies with `npm install` because the lockfile was absent. All three jobs failed on unused imports and the ES2020-incompatible `String.replaceAll`. `935f07f` fixed the compiler errors, and `b638a09` passed on Windows x64, macOS Intel, and macOS Apple Silicon. [Failure logs](https://github.com/FerochiDenarius/BeverageManufacturing/actions/runs/48672537822) · [Passing baseline](https://github.com/FerochiDenarius/BeverageManufacturing/actions/runs/48675732897)
- Suite host and platform CI passed on `afcb678`. [Host validation](https://github.com/FerochiDenarius/YenkasaBusinessSuite/actions/runs/48676116751) · [Suite CI](https://github.com/FerochiDenarius/YenkasaBusinessSuite/actions/runs/48676116648)
- Update Server tests passed on `856c235`. The signed Update Server identifier is `water-drinks-manufacturing`. The archive directory is `drinks-manufacturing`. [Update Server validation](https://github.com/FerochiDenarius/YenkasaUpdateServer/actions/runs/48671962875)

### Current validation

- Beverage `37860d1d90690926b59375eae6c349f2f3810844` commits the npm lockfile, uses `npm ci`, and verifies packaged outbox delivery on Windows x64, macOS Intel, and macOS Apple Silicon. [Beverage native build](https://github.com/FerochiDenarius/BeverageManufacturing/actions/runs/48743565598)
- Suite `61c71cb627a738193576b2a609b65823dec90508` verifies signed Beverage discovery, archive installation and binary startup in native CI. The archive and runtime digest are generated from the pinned Beverage revision. [Suite host validation](https://github.com/FerochiDenarius/YenkasaBusinessSuite/actions/runs/48743978612)
- The Python 3.12 authentication run passed 14 tests locally, including real Suite and packaged gateway scope checks. The disposable fixture contains no staging or customer data.
- Beverage `35be77f0df21e441e5537b4c56b24e44e6edefd2` keeps a failed worker eligible for bounded recovery and verifies the restored outbox record. All 32 backend tests and the frozen executable smoke test passed locally.

## Phase 2 — Suite services and domain workflows

Acceptance is pending Phase 1. The current Beverage worker has a durable service database and a handler for `infrastructure.probe`. Domain operations, permissions, and stock effects need explicit implementation and functional tests. The setup screens already use parts of the Suite bridge. The remaining business pages use preview data.

Control Center migration `0003_beverage_product.sql` reserves the Beverage product as inactive. The entitlement query on `7e75d8f` requires an active device, an active branch with the same company, a verified company, an active product and plan, and a matching credential hash. It compares the relevant trial, grace, or paid-period expiry against server time. The route expects a separately provisioned device credential. Payment operations require a supported Control Center contract and approved commercial decisions.

## Phase 3 — Packaging and distribution

Acceptance is pending Phase 2. The Suite desktop package currently reports `0.1.15`, and the Beverage package reports `0.1.0`. Resolve the intended independent core `0.1.1` and School `0.1.15` namespaces before changing advertised versions, minimum-core metadata, or updater behavior. Preserve existing update ordering and database/configuration files in upgrade and rollback tests.

## Remaining manual validation

- Install an approved, signed trial package on Windows x64 and both supported macOS architectures with stock operating-system security. Verify desktop startup, switching, restart, and recovery in clean test profiles.
- Run real Developer Console enrollment and Control Center entitlement checks with provisioned staging credentials when the staged service and test feed are available. Keep signing and device credentials in approved stores.
