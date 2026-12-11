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
| T4 | Deterministic frontend build, Python 3.12 native runtime, signed manifests, compatible archives, discovery, installation, activation and service communication | In progress. Baseline builds and offline archive/manifest tests passed. The commit-pinned npm install, packaged service delivery and Suite installer acceptance are being validated. |
| T5 | Real Suite owner and staff login, device gating, role permissions, expiry, revocation, workspace/branch/company isolation, and rejection of unauthorized or malformed requests | In progress. Existing session unit tests and packaged negative authentication checks pass. End-to-end account and scope cases need repeatable coverage. |
| T6 | Workspace switching, failure recovery, process shutdown and restart, backup and restore, preserved configurations, School and Builders Stock regression checks, and platform compatibility | In progress. Existing runtime and workspace tests cover lifecycle ordering and startup failure. Record additional process, persistence, and macOS/Windows evidence here. |

### Baseline workflow evidence

- Beverage `4e9d248` installed dependencies with `npm install` because the lockfile was absent. All three jobs failed on unused imports and the ES2020-incompatible `String.replaceAll`. `935f07f` fixed the compiler errors, and `b638a09` passed on Windows x64, macOS Intel, and macOS Apple Silicon. [Failure logs](https://github.com/FerochiDenarius/BeverageManufacturing/actions/runs/48672537822) · [Passing baseline](https://github.com/FerochiDenarius/BeverageManufacturing/actions/runs/48675732897)
- Suite host and platform CI passed on `afcb678`. [Host validation](https://github.com/FerochiDenarius/YenkasaBusinessSuite/actions/runs/48676116751) · [Suite CI](https://github.com/FerochiDenarius/YenkasaBusinessSuite/actions/runs/48676116648)
- Update Server tests passed on `856c235`. The signed Update Server identifier is `water-drinks-manufacturing`. The archive directory is `drinks-manufacturing`. [Update Server validation](https://github.com/FerochiDenarius/YenkasaUpdateServer/actions/runs/48671962875)

## Phase 2 — Suite services and domain workflows

Acceptance is pending Phase 1. The current Beverage worker has a durable service database and a handler for `infrastructure.probe`. Domain operations, permissions, and stock effects need explicit implementation and functional tests. The setup screens already use parts of the Suite bridge. The remaining business pages use preview data.

Control Center migration `0003_beverage_product.sql` reserves the Beverage product as inactive. The entitlement query on `7e75d8f` requires an active device, an active branch with the same company, a verified company, an active product and plan, and a matching credential hash. It compares the relevant trial, grace, or paid-period expiry against server time. The route expects a separately provisioned device credential. Payment operations require a supported Control Center contract and approved commercial decisions.

## Phase 3 — Packaging and distribution

Acceptance is pending Phase 2. The Suite desktop package currently reports `0.1.15`, and the Beverage package reports `0.1.0`. Resolve the intended independent core `0.1.1` and School `0.1.15` namespaces before changing advertised versions, minimum-core metadata, or updater behavior. Preserve existing update ordering and database/configuration files in upgrade and rollback tests.

## Remaining manual validation

- Install an approved, signed trial package on Windows x64 and both supported macOS architectures with stock operating-system security. Verify desktop startup, switching, restart, and recovery in clean test profiles.
- Run real Developer Console enrollment and Control Center entitlement checks with provisioned staging credentials when the staged service and test feed are available. Keep signing and device credentials in approved stores.
