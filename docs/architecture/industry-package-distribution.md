# Industry packages and distribution

## Runtime model

YenkasaBusinessSuite begins at the industry launcher. In local development, the launcher resolves supported packages from the repository source tree and does not contact GitHub. School Management and Block Factory remain usable through their local source. Future industries remain marked Coming Soon.

The first-run sequence is industry selection, local database readiness and industry setup. SQLite is initialized with the application and continues to work offline. Cloud PostgreSQL configuration is available after selection and is optional for local operation. Existing organizations load their persisted industry and bypass first-run selection.

## Manifest and registry boundary

`packages/industry-registry/src/index.ts` defines the package manifest contract: industry/package IDs, package and core versions, operating systems, release URL, byte size, SHA-256, Ed25519 signature/key ID, dependencies, migration version and frontend/backend entry points. Local source paths are provided only to the development resolver. Missing release URLs, hashes or signatures resolve as `NOT_PUBLISHED`; the production launcher must not run or claim to install an unsigned package.

The cloud API serves published catalog metadata from Supabase. It does not expose database credentials, service-role keys or license secrets to the desktop client. The package registry migration creates metadata, version, organization selection, hashed license and device installation tables with row-level security enabled. Large binaries are not stored in PostgreSQL.

## Current phase boundary

Implemented in this phase: local development package resolution, industry selection, organization/industry persistence in SQLite, school-specific application shell, database setup stage and a Supabase package-registry schema/catalog API scaffold.

Not yet production-ready: GitHub Actions industry-specific release builds, public package asset publication, downloader/resume/install/rollback logic, signature key provisioning and verification in Electron, license activation endpoints, migration execution against the configured Supabase project, and Windows/macOS installer validation. The registry contains no published versions yet; the desktop build therefore reports release packages as not published instead of presenting fake download metadata.

Production release sequence: publish a signed package asset and manifest to GitHub Releases; register the immutable release metadata in Supabase through a protected publication service; the core launcher fetches catalog data over HTTPS; then downloads the selected package, checks compatibility, checksum and signature, installs atomically into the app's local package directory and records the device installation. Installed packages must launch offline and updates must retain a rollback copy until health checks pass.
