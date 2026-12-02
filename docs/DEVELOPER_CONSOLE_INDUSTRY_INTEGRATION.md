# Yenkasa Developer Console Integration Standard

## 1. Scope

Every industry in YenkasaBusinessSuite must integrate with
Yenkasa Developer Console through the shared telemetry SDK.

This includes current and future industries.

## 2. Architecture

Industry UI
-> Local FastAPI backend
-> Shared Yenkasa Telemetry SDK
-> HTTPS Registration API
-> Developer Console database
-> Developer Console UI

Do not create a separate telemetry SDK for each industry.

## 3. Configuration

Application key:
yenkasa-business-suite

API endpoint:
https://zzbdrzxyrwywrbmqietk.supabase.co/functions/v1/registration-api

Environment variables:
YENKASA_TELEMETRY_API_URL
YENKASA_TELEMETRY_ENROLLMENT_TOKEN

Enrollment tokens must be securely provisioned.
Never hardcode tokens, installation keys or service-role keys.
Never distribute secrets inside the frontend or installer.

## 4. Installation identity

Use a persistent installation identity scoped to the
appropriate company and workspace.

Reuse valid installation credentials across restarts.
Do not generate a new identity on every login.
Do not overwrite existing registered installations.

Credential recovery requires a secure recovery workflow.

## 5. Required feedback metadata

- Application key and version
- Industry identifier
- Actual company ID and name
- Workspace identity
- Installation ID
- Authenticated reporting user ID and name
- Authenticated reporting user role
- Device hostname and operating system
- Application module
- Feedback category
- Severity
- Title and description
- Unique event ID
- Submission timestamp
- Error code when applicable

Metadata must come from trusted application context.
Never fabricate missing values.

Do not include passwords, credentials or sensitive student
records in telemetry payloads.

## 6. Branch handling

Branch information is optional.

Industries without branches must be able to register,
submit feedback and report errors without a branch ID.

Never create a fake branch to satisfy telemetry requirements.

## 7. Offline-first requirements

Save feedback locally before remote transmission.
Maintain a persistent feedback queue.
Retry pending events when connectivity returns.
Preserve pending events across application restarts.
Prevent duplicate reports using stable event identifiers.

Only mark feedback as delivered after remote acceptance.

## 8. Industry onboarding checklist

- Configure the shared SDK.
- Verify application and workspace identity.
- Configure secure enrollment.
- Register the installation.
- Connect the industry feedback page.
- Submit a live test report.
- Confirm the report appears in Developer Console.
- Verify company, user, role and device metadata.
- Test offline submission and later delivery.
- Verify branchless operation where applicable.
- Validate authorization and company isolation.
- Record test results before release.

## 9. Verified integration - 2026-12-02

School Management on Windows:

- Electron startup: PASS
- Local FastAPI startup: PASS
- Admin login: PASS
- Live outbound feedback: PASS
- Previously pending report delivery: PASS
- Developer Console report metadata: PASS
- Branch-independent feedback: PASS

## 10. Outstanding work

- Incoming developer replies
- Remote feedback history retrieval
- Report status synchronization
- Staff-level telemetry authorization
- Secure installation credential recovery
- Comprehensive retry and duplicate prevention tests
- Industry-aware branch display
- Production security review

These items must not be represented as completed.

WebSockets, advanced analytics and real-time notifications
are deferred enhancements.

## 11. Business Suite development rules

Every industry must have:

- Local database
- Cloud database
- Automatic cloud synchronization
- Feedback and Report page
- Shared Developer Console integration
- License Server integration
- Backend-enforced roles and permissions

Do not declare an industry complete without validating
these requirements.
