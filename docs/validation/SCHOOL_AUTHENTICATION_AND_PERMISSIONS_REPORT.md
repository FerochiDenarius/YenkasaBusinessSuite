# School Authentication and Permissions Validation

## Status

**Partially implemented; not ready to claim end-to-end completion.** The desktop production build and automated backend/frontend tests pass. The actual Electron Owner/Staff workflow, cloud synchronization, offline authentication, restart restoration, and teacher class/subject scoping were not validated or completed.

## Root causes addressed

- Owner and staff authentication state had separate lifecycles. A staff/device gate could incorrectly override Owner navigation, and a delayed staff-session restore could replace a newly authenticated Owner. School Management now has one identity provider, validates restored staff sessions before rendering guarded pages, and ignores stale restore responses.
- Staff navigation was not consistently permission-aware. Sidebar entries are now filtered using the active school identity, and routes still use permission guards; hiding navigation is not the backend authorization boundary.
- The permission screen used the generic company roles API and was read-only. It now loads and saves School Management role permissions through `/api/school/roles`.
- Permission helper call sites omitted `company_id`. Calls now use the company-scoped signature. School record create, update, and deactivate endpoints enforce create, edit, and delete permissions respectively; admissions completion checks create permission.
- Existing role records may contain legacy `*_manage` values. School role reads translate those values into supported action permissions for compatibility.

## Files created or modified for this work

- Created `apps/desktop/src/industries/school-management/school-auth.tsx` and `school-auth.css` for shared identity state, session validation, and guards.
- Created `apps/desktop/src/industries/school-management/SchoolLoginPage.tsx` and `SchoolStaffLogin.tsx` for Owner/Staff login selection and staff login.
- Created `apps/desktop/src/industries/school-management/SchoolPermissionsPage.tsx` and `school-permissions.css` for the permission matrix.
- Updated `apps/desktop/src/industries/school-management/SchoolManagementApp.tsx` for shared authentication, navigation filtering, and Owner/staff routing.
- Updated `apps/desktop/src/renderer/api.ts` with school role APIs and account/session integration.
- Updated `services/local-api/app/main.py` with school account/authentication/role APIs, authorization, password hashing, audit events, granular permission enforcement, and legacy role permission normalization.
- Updated `apps/desktop/src/industries/school-management/NewUserPage.tsx` and `UserManagementPage.tsx` to connect user creation and management to school account APIs.
- Updated `tests/python/test_local_api.py` with school account and role permission coverage.

## Database and session notes

- School accounts reuse `UserAccount` with an empty branch ID. Account passwords are stored as hashes using the existing password hashing utility; API responses omit password/hash values.
- Existing user-account metadata columns are added through the current schema migration helper. Role permissions reuse `RoleDefinition`; no separate school auth database was introduced.
- School staff session tokens are currently held in local API process memory. A local API restart invalidates active tokens; the current implementation does not provide durable session restoration.
- Secure cloud synchronization for school accounts and role changes has not been implemented or verified. Do not treat account/permission changes as synchronized.
- Teacher class/subject assignments and corresponding scoped authorization are not implemented.

## Automated validation

- `npm.cmd run build:desktop`: **PASS**.
- `npm.cmd run test:desktop`: **PASS** on isolated rerun, 5 test files / 12 tests. One initial run during concurrent build/test load timed out in the unrelated industry package manager test; the isolated rerun passed.
- `python -m pytest tests\python -q --basetemp <session temp directory>`: **PASS**, 45 tests.
- School role permission API test: **PASS**; verifies protected Owner role, legacy permission translation, authorized role updates, audit record creation, and rejection of privilege escalation.
- `git diff --check`: **NOT CLEAN** because the unrelated `packages/yenkasa-telemetry-sdk/src/yenkasa_telemetry/queue.py` has a trailing blank line. The issue in `services/local-api/app/main.py` was removed. Git also emitted CRLF conversion warnings.
- Actual Electron interaction: **BLOCKED / NOT TESTED**. The already-running window exposed no usable renderer accessibility controls and the Computer Use screenshot request returned no image. No account or permission mutation was performed in the UI.

## Required workflow results

| # | Workflow/test | Result |
|---|---|---|
| 1 | Log in as existing Owner | NOT TESTED in Electron |
| 2 | Navigate all Owner-authorized pages | NOT TESTED in Electron |
| 3 | Open User Management | NOT TESTED in Electron |
| 4 | Create Administrator | Backend account APIs are automated-tested; requested UI workflow NOT TESTED |
| 5 | Log out | NOT TESTED in Electron |
| 6 | Log in as Administrator | Backend staff login/session API is automated-tested; UI workflow NOT TESTED |
| 7 | Create Teacher and Cashier with authorized permissions | Backend account creation is automated-tested; UI workflow NOT TESTED |
| 8 | Configure and save permissions | Backend role API is automated-tested; UI workflow NOT TESTED |
| 9 | Log out | NOT TESTED in Electron |
| 10 | Log in as Teacher | Backend staff login is automated-tested; UI workflow NOT TESTED |
| 11 | Verify Teacher page/operation access | Backend unauthorized record access is tested; full UI workflow and class/subject scoping NOT TESTED |
| 12 | Log out | NOT TESTED in Electron |
| 13 | Log in as Cashier | Backend staff login is automated-tested; UI workflow NOT TESTED |
| 14 | Verify financial permissions | Role defaults and API permission rejection are automated-tested; full workflow NOT TESTED |
| 15 | Verify unauthorized API requests are rejected | PARTIAL PASS: tested school account and school record/role endpoints; not every API route |
| 16 | Restart and validate session handling | NOT TESTED; current in-memory tokens do not survive local API restart |
| 17 | Offline authentication and operations | NOT TESTED |
| 18 | Local/cloud synchronization | BLOCKED: school account/permission sync was not implemented or validated |
| 19 | Preserve activation across restart | Backend activation tests pass for installation-scoped activation; restart workflow NOT TESTED |

## Remaining blockers and discovered limitations

- User/role synchronization needs a secure local/cloud design before account changes can be claimed to sync.
- Staff sessions are process-memory tokens and do not survive local API restart.
- The requested real Electron workflow and screenshots remain unverified.
- Teacher class/subject scoping is missing.
- Permission enforcement has been added to the identified school account, role, record, and admission paths, but a full route-by-route authorization audit was not performed. School setup class/subject/grading operations still use the shared setup permission rather than distinct CRUD permissions.
- Owner/staff account operations and cloud database behavior need validation against a real configured environment.
