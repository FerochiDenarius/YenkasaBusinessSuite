# Password Recovery Implementation Report

## Scope and inspection findings

Implementation is limited to School Management plus reusable Owner recovery. Existing password authentication and PBKDF2-SHA256 hashing (210,000 iterations) were retained. Existing administrator-initiated password resets remain available and continue to invalidate the target staff member's local session.

Before this work, staff had no recovery-request or recovery-code workflow. Owner recovery-code generation in the UI was a temporary `Math.random()` demo and did not persist codes. The local/cloud school synchronization path synchronized school records, not account credentials or recovery state. No Control Center recovery authority was found; the Developer Console remains telemetry-only.

## Implemented

- Staff can request recovery by username or registered email. Responses are generic for eligible and unknown accounts.
- Authorized Owner/admin users with the existing `school_users_manage` permission can list, reject, or approve requests. Approval requires an explicit confirmation that identity was independently checked.
- Approval issues one random, single-use code that expires after 15 minutes. Redemption uses a conditional database update, checks account status and the issuing installation, changes the password hash, revokes sibling codes, and invalidates the account's in-memory sessions.
- Owner setup issues eight cryptographically random recovery codes. Only their SHA-256 hashes are stored; setup returns plaintext once. Authenticated owners can check remaining count, revoke/regenerate, print or save newly generated codes, and review recovery events.
- Recovery attempts are rate-limited per source to 10 attempts per 15 minutes; matching code failures are capped at five.
- Recovery operations and credential version changes are queued through the existing local outbox. Cloud writes preserve consumed/revoked states and use monotonically increasing password and active-account versions. Remote PostgreSQL sync URLs require TLS (`sslmode=require` unless a stronger mode is configured).
- Developer Console telemetry receives no passwords, password hashes, recovery codes, or tokens from the recovery flow.

## Database changes

- Local Alembic migration: [`0012_account_recovery.py`](../../services/local-api/alembic/versions/0012_account_recovery.py) adds credential version columns and recovery request, code, and security-event tables.
- Cloud SQL migration: [`0002_account_recovery.sql`](../../services/cloud-api/industry_migrations/school_management/0002_account_recovery.sql) adds tenant-scoped credential and recovery tables with RLS.
- Existing local and cloud databases were not reset or migrated during validation. No real account credentials were changed.

## Changed files

- `services/local-api/app/main.py`
- `services/local-api/alembic/versions/0012_account_recovery.py`
- `services/cloud-api/industry_migrations/school_management/0002_account_recovery.sql`
- `apps/desktop/src/renderer/api.ts`
- `apps/desktop/src/renderer/OwnerLoginPage.tsx`
- `apps/desktop/src/renderer/OwnerAccountPage.tsx`
- `apps/desktop/src/industries/school-management/SchoolConfigurationStep.tsx`
- `apps/desktop/src/industries/school-management/SchoolStaffLogin.tsx`
- `apps/desktop/src/industries/school-management/UserManagementPage.tsx`
- `tests/python/test_local_api.py`

The desktop build also refreshed the tracked `apps/desktop/out` build output. Pre-existing unrelated uncommitted scripts and worktree changes were preserved.

## Validation results

| Validation | Result |
|---|---|
| Full Python suite (`tests/python`, isolated pytest temp directory) | **52 passed** |
| Focused recovery, rate-limit, expiry, TLS URL, and concurrency cases | **6 passed** |
| Desktop Vitest suite | **12 passed** with `--testTimeout=20000 --hookTimeout=20000` |
| Desktop production build (`electron-vite build`) | **Passed** |
| ESLint on modified desktop TypeScript files | **Passed** |
| `git diff --check` | **Passed** |
| Desktop TypeScript check | **Blocked by four existing errors outside the recovery changes:** `apps/desktop/src/main/index.ts:614` and `apps/desktop/src/renderer/IndustryLauncherPage.tsx:128-129` |

Recovery tests cover generic request responses, authorized approval, unauthorized approval rejection, reset success, invalid/expired/reused codes, session invalidation, old-password rejection, deactivated accounts, rejection, rate limiting, owner recovery, and concurrent one-time redemption. The concurrency test uses an isolated SQLite file. The full Python suite needed an explicit isolated pytest temp directory because the default Windows pytest temp folder returned `PermissionError`.

The initial desktop suite run hit the default timeout in the existing industry-package-manager test; the complete suite passed when rerun with the extended timeout shown above. That test also passed by itself.

## Not validated / remaining limitations

- **Live cloud database migration and synchronization were not run.** The outbox and monotonic SQL paths are implemented, but PostgreSQL schema application, TLS negotiation, RLS behavior, conflict handling against a real cloud database, and end-to-end account sync remain unverified.
- Recovery is bound to the local installation identity and works with its local SQLite database. Cloud state is uploaded when synchronization runs; account/recovery state is not pulled back into another installation. No cross-device single-use or cross-device recovery claim is made. Copying the local database may copy its installation identity.
- Offline behavior follows the local API/SQLite path, but no network-disconnection desktop scenario was executed.
- The Electron window was present, but its content exposed no usable accessibility controls and the Computer Use screenshot could not be captured. The required hands-on workflow (existing Owner login, staff creation/login, role operations, restart, and visual permission checks) was therefore **not completed**. It must be run against a dedicated synthetic test database, not production user records.
- TypeScript checking remains blocked by the listed unrelated errors. Device activation and Developer Console regression coverage in the existing Python suite passed, but those flows were not manually exercised in Electron.
- Owner recovery after losing both password and recovery codes is intentionally not implemented. Future recovery must use an authorized Yenkasa Control Center HTTPS service with independent ownership verification; there is no developer override or universal recovery password.

## Manual application validation

1. Apply the local Alembic migration and the cloud SQL migration in a non-production test environment; configure a PostgreSQL TLS URL.
2. Point the desktop/local API to a disposable test database and create synthetic Owner, Administrator, Teacher, and Cashier accounts.
3. Generate and securely save Owner recovery codes; restart and verify that a saved code works once and invalidates the prior Owner session.
4. As staff, request recovery; verify approval and rejection as an authorized administrator and confirm unauthorized staff cannot review or approve.
5. Redeem an approved code before its 15-minute expiry, then verify the old password and code fail, the new password works, and existing sessions are rejected.
6. Repeat with the network disconnected, reconnect, run synchronization, and verify database state and version/conflict behavior on the cloud database.
7. Verify account deactivation prevents recovery, permissions still govern User Management, and Device Activation remains unchanged.
