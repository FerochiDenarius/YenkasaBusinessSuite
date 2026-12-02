# School New User Form Validation

## Summary

The New User form is connected to the school user APIs. Account creation is no longer a frontend-only success state: the local API validates the role and username, hashes passwords, rejects duplicates, and returns account data without exposing the password hash. Frontend navigation, layout, and complete Electron account-creation behavior were not manually verified.

## Files created or modified

- Created `apps/desktop/src/industries/school-management/NewUserPage.tsx`.
- Updated `apps/desktop/src/industries/school-management/UserManagementPage.tsx` to open the form and use school account APIs.
- Updated `apps/desktop/src/industries/school-management/user-management.css` with responsive form styling.
- Updated `apps/desktop/src/renderer/api.ts` with school user/auth APIs.
- Updated `services/local-api/app/main.py` with branchless school user account endpoints, validation, password hashing, authorization, duplicate protection, and audit events.
- Updated `tests/python/test_local_api.py` with account API coverage.

## Backend integration

**Connected to the existing local authentication backend.** The feature reuses `UserAccount` and the existing password hashing mechanism; it does not create a separate authentication system. School accounts use an empty branch ID and supported school role identifiers. Duplicate usernames are rejected case-insensitively. Passwords are not included in API responses or audit events.

Account and role cloud synchronization has not been implemented or verified. Staff sessions are held in local API process memory and are invalidated when that service restarts.

## Validation results

- Desktop production build: **PASS** (`npm.cmd run build:desktop`).
- Frontend tests: **PASS** on isolated rerun (5 files, 12 tests). The form validator's required-field, role, username, email, password length, and password confirmation cases are included. One earlier parallel run had a timeout in an unrelated industry package test; the isolated rerun passed.
- Python backend suite: **PASS** (45 tests).
- Owner-only/authorized account creation, secure password storage, duplicate username rejection, supported role checks, login, deactivation, password reset, and account listing are covered by backend tests.
- Electron form navigation and rendered layout: **NOT TESTED**. The running Electron window did not expose usable renderer controls through the available UI inspection.

| Test ID | Result | Evidence / limitation |
|---|---|---|
| NU-001 | NOT TESTED | Button-to-form transition not manually exercised in Electron. |
| NU-002 | NOT TESTED | Cancel transition not manually exercised. |
| NU-003 | NOT TESTED | Back-arrow transition not manually exercised. |
| NU-004 | NOT TESTED | Role dropdown not manually exercised. Backend role identifiers are validated. |
| NU-005 | NOT TESTED | Position and department fields not manually exercised. |
| NU-006 | PARTIAL PASS | Validator tests cover full name and role; other form interactions not exhaustively tested. |
| NU-007 | PASS | Frontend test rejects malformed usernames; backend duplicate/case-insensitive protection is tested. |
| NU-008 | NOT TESTED | Password visibility controls not manually exercised. |
| NU-009 | PASS | Password confirmation validator test rejects mismatched values. |
| NU-010 | NOT TESTED | Active/inactive toggle not manually exercised. Backend deactivation behavior is tested. |
| NU-011 | NOT TESTED | Responsive layout not visually inspected at runtime. |
| NU-012 | PARTIAL PASS | Build and test suites pass; complete User Management interaction was not manually exercised. |
| NU-013 | PARTIAL PASS | Backend creation API is tested; form submission was not performed in Electron. |
| NU-014 | PARTIAL PASS | Backend list API returns created accounts in tests; rendered table update was not manually checked. |
| NU-015 | PARTIAL PASS | Backend login succeeds for test-created accounts; authentication using an Electron-created account was not performed. |
| NU-016 | PASS | Unauthorized account creation is rejected by backend tests. |
| NU-017 | PASS | Duplicate usernames are rejected, including case-insensitive duplicates. |

## Remaining limitations

- The complete form workflow still needs manual Electron validation with an authorized school account.
- School account cloud synchronization and offline/restart persistence are not available or verified.
- No UI screenshots were captured.
