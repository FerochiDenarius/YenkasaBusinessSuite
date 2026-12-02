# School Device Activation and Feedback Validation Report

Status: **IN PROGRESS — remote registration and feedback are not yet validated.**  
Updated: 2026-12-02

## Current result

The shared source now has a branch-independent, installation-and-school scoped activation boundary. It accepts the existing School Owner session or the existing Copilot-managed staff session without changing login, session, logout, role, or permission architecture. `SchoolStaffLogin` and `SchoolDeviceActivation` are separate components; the former is re-exported from the old module so existing imports remain compatible.

Dashboard access now uses the backend `dashboardAllowed` decision for both status and activation responses. `registered=true` alone is no longer sufficient. Revoked installations return `dashboardAllowed=false`. The React status request is keyed by stable company/token identity, ignores stale responses, and emits the activation callback at most once.

The configured live Edge Function responds at the public URL (invalid empty enrollment correctly returned HTTP 400), but this does **not** prove that migration `0010` or the current function source is deployed. No authorized Supabase deployment credential or license-provisioning service implementation is available in this workspace. Therefore remote installation registration, Console UI visibility, and feedback receipt remain BLOCKED.

## Root causes

1. Activation UI previously checked `registered`, while POST activation returned `dashboardAllowed`; this allowed inconsistent authorization decisions.
2. The effect depended on the complete session object and an inline `onActivated` callback, causing unnecessary requests and possible duplicate callbacks.
3. Activation accepted only `SchoolStaffSession`; the existing owner session could not activate a school installation.
4. Login and activation UI lived in one file, coupling separate responsibilities.
5. Business Suite has a public telemetry URL but no securely provisioned one-time enrollment authorization. A reusable token is intentionally not embedded.
6. The Developer Console source contains migration/function/UI provisioning work, but live deployment cannot be verified or performed without authorized project access.
7. There is no license/provisioning service repository or endpoint contract implemented in the available workspaces. The desktop app currently reads `YENKASA_TELEMETRY_ENROLLMENT_TOKEN`; that is only a development/configuration hook, not an acceptable production distribution mechanism.

## Files created or modified in this pass

Business Suite primary workspace:

- `apps/desktop/src/industries/school-management/SchoolStaffLogin.tsx` (new separation; Copilot-managed login behavior preserved)
- `apps/desktop/src/industries/school-management/SchoolDeviceActivation.tsx`
- `apps/desktop/src/renderer/api.ts` (activation-only owner/staff adapter and authoritative status fields)
- `services/local-api/app/main.py` (activation principal adapter and authorization decision)
- `tests/python/test_local_api.py`
- `docs/DEVELOPER_CONSOLE_APPLICATION_ONBOARDING.md`
- `docs/validation/SCHOOL_DEVICE_ACTIVATION_AND_FEEDBACK_REPORT.md`

Developer Console workspace (implemented locally, not deployed):

- `supabase/migrations/0010_enrollment_token_provisioning.sql`
- `supabase/functions/registration-api/index.ts`
- `src/shared/enrollment.ts`
- `src/main/enrollment.ts`
- `src/renderer/EnrollmentTokensView.tsx`
- related main/preload/navigation/type wiring

Recoverable pre-change backup:

`C:\Windows\System32\workspace-reconciliation-backups\activation-20261202-141005`

## API and behavior changes

- `GET /api/school/device-activation/status`
  - accepts existing owner or school-user session
  - returns `dashboardAllowed`, `revoked`, and `authorizationReason`
  - authorization is scoped to current persistent installation ID and school company ID
- `POST /api/school/device-activation`
  - accepts owner, administrator, teacher, and other authorized school staff
  - branch is omitted/empty for School Management
  - local state is `PENDING` until the Developer Console acknowledges registration
  - revoked devices cannot reactivate themselves
- `GET /api/school/devices` and `PATCH /api/school/devices/{id}/revoke`
  - owner or authorized school administrator only
- Logout removes only the user session. It does not delete installation activation.

## Local automated evidence

- TypeScript/ESLint: 0 errors; 3 unrelated pre-existing warnings.
- Desktop frontend: 12/12 tests passed.
- Backend + telemetry SDK: 55/55 tests passed.
- New activation integration test verifies owner, administrator and teacher activation; same-installation second-user reuse; missing-auth rejection; branchless registration; duplicate local-record prevention; revocation; and logout persistence.
- Packaged production app built before this latest source pass, launched with an isolated profile, stayed responsive, started its packaged API, returned `/health` 200, and rejected an unauthenticated activation-status request with HTTP 403. Per instruction, it has not been rebuilt again while remote integration remains unresolved.
- Windows visual automation helper crashed twice. The application process did not crash. Actual visual workflow tests are not represented as passed.

## Device Activation test matrix

| Test ID | Expected Result | Actual Result | Evidence | Status |
|---|---|---|---|---|
| DA-001 | Valid login on new device opens activation | Backend returns activation required; actual UI login flow not completed | automated backend test | NOT TESTED |
| DA-002 | Invalid credentials cannot open activation | Existing Copilot auth is unchanged; actual Electron flow pending | auth tests/source | NOT TESTED |
| DA-003 | Actual device info detected | SDK detects hostname, OS/version, architecture, MAC, IP and persistent ID; visual page pending | SDK tests | NOT TESTED |
| DA-004 | Activation persists locally | Device row persists in integration DB | activation integration test | PASSED |
| DA-005 | Console receives installation | No securely provisioned token/live deployment authorization | configuration evidence | BLOCKED |
| DA-006 | Installation appears in Console UI | No confirmed remote enrollment | live Console validation required | BLOCKED |
| DA-007 | Restart preserves activation | Database persistence covered; actual Electron restart flow pending | local DB test only | NOT TESTED |
| DA-008 | Second staff account does not duplicate installation | Second user sees existing registered installation; record count unchanged | activation integration test | PASSED |
| DA-009 | Second installation independent | Three installation IDs create three records | activation integration test | PASSED |
| DA-010 | Teacher can activate without owner login | Teacher activation succeeds using staff session | activation integration test | PASSED |
| DA-011 | School works without branch | All remote adapter calls receive `branch=None`; local rows use empty branch | activation integration test | PASSED |
| DA-012 | Previously activated device works offline per policy | Status authorization is local; actual Electron offline workflow pending | source/test | NOT TESTED |
| DA-013 | Revoked device denied | Status returns revoked/denied; activation returns 403 | activation integration test | PASSED |
| DA-014 | Unauthorized users cannot manage devices | Missing authentication rejected; role restrictions retained | activation integration test | PASSED |
| DA-015 | Failures accurate and retryable | Pending remote state is truthful; live retry pending | local behavior only | NOT TESTED |

Additional requested scenarios:

| Scenario | Result | Status |
|---|---|---|
| Owner activates new installation | Owner session accepted and registration attempted | PASSED (local; remote BLOCKED) |
| Administrator activates new installation | Existing staff session accepted | PASSED (local; remote BLOCKED) |
| Teacher activates new installation | Existing staff session accepted | PASSED (local; remote BLOCKED) |
| Second user uses activated installation | No reactivation required | PASSED |
| Duplicate enrollment avoids duplicate installation row | Same school + installation updates one local row; remote idempotency still requires live verification | PASSED locally / BLOCKED remotely |
| Logout preserves installation | Row count unchanged after logout | PASSED |

## Feedback test matrix

| Test ID | Expected Result | Actual Result | Evidence | Status |
|---|---|---|---|---|
| FB-001 | Submit actual School feedback | Locally queued, remote not acknowledged | API returned `PENDING` | FAILED |
| FB-002 | Persist in Console DB | Enrollment credential unavailable | no remote row | BLOCKED |
| FB-003 | Appears in Console UI | No confirmed remote row | Console UI pending | BLOCKED |
| FB-004 | Correct school/installation association | Payload contract exists; live persistence unverified | contract tests | BLOCKED |
| FB-005 | Works without branch | SDK and Edge Function accept null branch; live test blocked | source + local tests | BLOCKED |
| FB-006 | Offline feedback queued | Durable SQLite outbox verified | SDK tests | PASSED |
| FB-007 | Pending feedback survives restart | Queue reopen test passes; actual app restart pending | SDK tests | NOT TESTED |
| FB-008 | Sends after reconnection | No installation credential | configuration evidence | BLOCKED |
| FB-009 | Retry does not duplicate | Stable idempotency key tested locally; live DB unverified | SDK tests | NOT TESTED |
| FB-010 | Failure does not show false success | API/UI preserve `PENDING` rather than `SENT` | local HTTP evidence | PASSED |
| FB-011 | BuildersStock and Block Factory preserved | Not rerun against live service | — | NOT TESTED |

## Exact Developer Console deployment required

Project reference discovered in current configuration: `zzbdrzxyrwywrbmqietk`.

An authorized project administrator must provide a Supabase personal access token with permission to link and deploy this project, or perform these commands from the Developer Console repository:

```powershell
$env:SUPABASE_ACCESS_TOKEN='<authorized Supabase personal access token>'
npx supabase link --project-ref zzbdrzxyrwywrbmqietk
npx supabase db push --include-all
npx supabase functions deploy registration-api --project-ref zzbdrzxyrwywrbmqietk --no-verify-jwt
```

Then verify in SQL before testing applications:

```sql
select to_regprocedure('public.developer_create_enrollment_token(text,timestamptz,integer,text,uuid,text)');
select to_regprocedure('public.consume_enrollment_token(text,uuid,text)');
select column_name from information_schema.columns
where table_schema='public' and table_name='enrollment_tokens'
and column_name in ('label','scope_company_id','scope_source_company_id','last_used_at');
```

The administrator must sign into the Developer Console with an active developer account, generate a short-lived application/company-scoped token, and confirm only its hash is stored. The raw token is shown once.

## Precisely missing license provisioning service

No license-service source or deployed provisioning endpoint was found in the available Business Suite, Developer Console, Desktop or Downloads workspaces. The missing trusted service must:

1. expose an HTTPS endpoint such as `POST /v1/developer-console-provisioning`;
2. authenticate the existing customer license/entitlement (not a developer account);
3. validate application key, school/company identity, license status and requested installation ID;
4. obtain a short-lived, single-/limited-use enrollment authorization scoped to `application_key` and `source_company_id` using server-side authority;
5. return the public registration API URL and one-time enrollment token over TLS;
6. record issuance, expiration, revocation and consumption for audit;
7. rate-limit requests and bind retries to the same license/company/installation tuple;
8. never return a service-role key, developer JWT, master token, database credential or reusable installer secret.

Business Suite still needs a client call to that endpoint after valid operational authentication/license validation and before the first `/v1/enrollment` request. Its response must be held only long enough to enroll; the returned installation credential is then stored using the SDK credential store. This cannot be completed securely until the existing license service repository/deployment target and its authentication contract are supplied.

## Exact actions required from the owner

Provide one of the following:

- authorized Supabase deployment access for project `zzbdrzxyrwywrbmqietk`, or have an authorized administrator run the deployment commands above; and
- the repository/path, deployed base URL, and authentication contract for the existing license server/provisioning service, plus an authorized test school/license and Developer Console developer account for isolated validation.

No master token or production credential should be pasted into source code or committed. Secrets should be supplied through the authorized deployment secret mechanism.

## Commands used

```powershell
npm.cmd run lint
npm.cmd run test:desktop
& 'C:\Windows\System32\YenkasaSchoolBuild\services\local-api\.venv\Scripts\python.exe' -m pytest tests\python packages\yenkasa-telemetry-sdk\tests -q
```

Live endpoint existence probe (invalid empty payload, no credentials/data):

```powershell
Invoke-WebRequest -UseBasicParsing -Method Post -ContentType 'application/json' -Body '{}' `
  -Uri 'https://zzbdrzxyrwywrbmqietk.supabase.co/functions/v1/registration-api/v1/enrollment'
```

Observed: HTTP 400 `{"error":"invalid enrollment payload"}`. This proves reachability only, not deployment version, registration, persistence, or UI visibility.

## Remaining blockers and limitations

- Migration/function deployment version is unverified.
- Secure license-to-enrollment exchange is absent.
- No authorized live test enrollment token, test school/license, or remote DB verification access is available.
- Windows UI automation helper is unavailable; actual Electron visual scenarios require manual validation or a recovered helper.
- macOS runner is unavailable; macOS execution remains BLOCKED.
- No remote registration or feedback test is marked passed.